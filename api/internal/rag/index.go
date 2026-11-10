package rag

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	chunkCharacterLimit  = 2200
	chunkOverlapRunes    = 240
	syllabusChunkLimit   = 900
	syllabusChunkOverlap = 120
)

type IndexOptions struct {
	Limit  int
	DryRun bool
	Domain string
}

type IndexReport struct {
	RunID        string `json:"runId,omitempty"`
	SourceCount  int    `json:"sourceCount"`
	IndexedCount int    `json:"indexedCount"`
	SkippedCount int    `json:"skippedCount"`
}

type InventoryReport struct {
	SourceCount int            `json:"sourceCount"`
	BySource    map[string]int `json:"bySource"`
	ByDomain    map[string]int `json:"byDomain"`
}

type indexCandidate struct {
	SourceType       string
	SourceID         string
	SourceDocumentID *int64
	SourceURL        string
	SourceRetrieved  *time.Time
	SourceLocale     string
	Title            string
	Heading          string
	Content          string
	Context          string
	Metadata         map[string]any
	ChunkIndex       int
	TokenCount       int
	ContentHash      string
}

func (candidate indexCandidate) key() string {
	return candidate.SourceType + "\x00" + candidate.SourceID + "\x00" + fmt.Sprintf("%d", candidate.ChunkIndex)
}

type existingChunk struct {
	ContentHash   string
	EmbeddingHash string
}

// ReindexPublicCorpus incrementally indexes public knowledge and syllabus
// content. It never indexes raw snapshots directly: callers receive parsed,
// source-linked content with a bounded parent context instead.
func (s *Service) ReindexPublicCorpus(ctx context.Context, sourcePool, vectorPool *pgxpool.Pool, options IndexOptions) (report IndexReport, err error) {
	if sourcePool == nil || vectorPool == nil {
		return report, errors.New("source and vector database pools are required")
	}
	if !s.EmbeddingEnabled() {
		return report, errors.New("OpenRouter embedding configuration is unavailable")
	}
	candidates, err := loadIndexCandidates(ctx, sourcePool)
	if err != nil {
		return report, err
	}
	if domain := strings.TrimSpace(options.Domain); domain != "" {
		filtered := candidates[:0]
		for _, candidate := range candidates {
			if candidateDomain(candidate) == domain {
				filtered = append(filtered, candidate)
			}
		}
		candidates = filtered
	}
	if options.Limit > 0 && len(candidates) > options.Limit {
		candidates = candidates[:options.Limit]
	}
	report.SourceCount = len(candidates)
	if options.DryRun || len(candidates) == 0 {
		return report, nil
	}

	runID, err := createIndexRun(ctx, vectorPool, s.EmbeddingModel())
	if err != nil {
		return report, err
	}
	report.RunID = runID
	defer func() {
		status := "succeeded"
		message := ""
		if err != nil {
			status = "failed"
			message = truncateError(err)
		}
		_, _ = vectorPool.Exec(context.Background(), `
			UPDATE rag_index_runs
			SET status = $2, source_count = $3, indexed_count = $4, skipped_count = $5,
			    error_message = NULLIF($6, ''), completed_at = now()
			WHERE id = $1::uuid`, runID, status, report.SourceCount, report.IndexedCount, report.SkippedCount, message)
	}()

	existing, err := loadExistingChunks(ctx, vectorPool, s.EmbeddingModel())
	if err != nil {
		return report, err
	}
	pending := make([]indexCandidate, 0, len(candidates))
	for _, candidate := range candidates {
		current, found := existing[candidate.key()]
		if found && current.ContentHash == candidate.ContentHash && current.EmbeddingHash == candidate.ContentHash {
			report.SkippedCount++
			continue
		}
		pending = append(pending, candidate)
	}
	for start := 0; start < len(pending); start += maxEmbeddingBatch {
		if start > 0 && s.config.EmbeddingMinInterval > 0 {
			timer := time.NewTimer(s.config.EmbeddingMinInterval)
			select {
			case <-ctx.Done():
				timer.Stop()
				return report, ctx.Err()
			case <-timer.C:
			}
		}
		end := min(start+maxEmbeddingBatch, len(pending))
		batch := pending[start:end]
		texts := make([]string, len(batch))
		for index, candidate := range batch {
			texts[index] = candidate.Context
		}
		vectors, embedErr := s.Embed(ctx, texts)
		if embedErr != nil {
			return report, embedErr
		}
		if writeErr := upsertEmbeddedBatch(ctx, vectorPool, s.EmbeddingModel(), batch, vectors); writeErr != nil {
			return report, writeErr
		}
		report.IndexedCount += len(batch)
	}
	return report, nil
}

// InventoryPublicCorpus reports what the next indexing run would embed without
// requiring a pgvector database or making provider calls.
func (s *Service) InventoryPublicCorpus(ctx context.Context, sourcePool *pgxpool.Pool, domain string) (InventoryReport, error) {
	if sourcePool == nil {
		return InventoryReport{}, errors.New("source database pool is required")
	}
	candidates, err := loadIndexCandidates(ctx, sourcePool)
	if err != nil {
		return InventoryReport{}, err
	}
	if domain = strings.TrimSpace(domain); domain != "" {
		filtered := candidates[:0]
		for _, candidate := range candidates {
			if candidateDomain(candidate) == domain {
				filtered = append(filtered, candidate)
			}
		}
		candidates = filtered
	}
	report := InventoryReport{SourceCount: len(candidates), BySource: map[string]int{}, ByDomain: map[string]int{}}
	for _, candidate := range candidates {
		report.BySource[candidate.SourceType]++
		factDomain := candidateDomain(candidate)
		if factDomain == "" {
			factDomain = candidate.SourceType
		}
		report.ByDomain[factDomain]++
	}
	return report, nil
}

func candidateDomain(candidate indexCandidate) string {
	if candidate.Metadata != nil {
		if domain, ok := candidate.Metadata["domain"].(string); ok && strings.TrimSpace(domain) != "" {
			return strings.TrimSpace(domain)
		}
	}
	return candidate.SourceType
}

func createIndexRun(ctx context.Context, pool *pgxpool.Pool, model string) (string, error) {
	var runID string
	err := pool.QueryRow(ctx, `
		INSERT INTO rag_index_runs(embedding_model, status)
		VALUES ($1, 'running')
		RETURNING id::text`, model).Scan(&runID)
	if err != nil {
		return "", fmt.Errorf("create RAG index run: %w", err)
	}
	return runID, nil
}

func loadExistingChunks(ctx context.Context, pool *pgxpool.Pool, model string) (map[string]existingChunk, error) {
	rows, err := pool.Query(ctx, `
		SELECT c.source_type, c.source_id, c.chunk_index, c.content_hash,
		       COALESCE(e.content_hash, '')
		FROM rag_chunks c
		LEFT JOIN rag_chunk_embeddings e ON e.rag_chunk_id = c.id AND e.model = $1`, model)
	if err != nil {
		return nil, fmt.Errorf("load RAG index state: %w", err)
	}
	defer rows.Close()
	result := make(map[string]existingChunk)
	for rows.Next() {
		var sourceType, sourceID string
		var chunkIndex int
		var current existingChunk
		if err := rows.Scan(&sourceType, &sourceID, &chunkIndex, &current.ContentHash, &current.EmbeddingHash); err != nil {
			return nil, fmt.Errorf("scan RAG index state: %w", err)
		}
		key := sourceType + "\x00" + sourceID + "\x00" + fmt.Sprintf("%d", chunkIndex)
		result[key] = current
	}
	return result, rows.Err()
}

func upsertEmbeddedBatch(ctx context.Context, pool *pgxpool.Pool, model string, candidates []indexCandidate, vectors [][]float32) error {
	if len(candidates) != len(vectors) {
		return errors.New("RAG candidate and embedding counts differ")
	}
	tx, err := pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return fmt.Errorf("start RAG index transaction: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	for index, candidate := range candidates {
		metadata, err := json.Marshal(candidate.Metadata)
		if err != nil {
			return fmt.Errorf("encode RAG metadata: %w", err)
		}
		var chunkID string
		err = tx.QueryRow(ctx, `
			INSERT INTO rag_chunks(
				source_type, source_id, source_document_id, source_url, source_retrieved_at,
				source_locale, title, heading, content_text, contextual_text, metadata_json,
				chunk_index, token_count, content_hash, is_active, indexed_at, updated_at
			) VALUES (
				$1, $2, $3, NULLIF($4, ''), $5, $6, $7, $8, $9, $10, $11::jsonb,
				$12, $13, $14, true, now(), now()
			)
			ON CONFLICT (source_type, source_id, chunk_index) DO UPDATE SET
				source_document_id = EXCLUDED.source_document_id,
				source_url = EXCLUDED.source_url,
				source_retrieved_at = EXCLUDED.source_retrieved_at,
				source_locale = EXCLUDED.source_locale,
				title = EXCLUDED.title,
				heading = EXCLUDED.heading,
				content_text = EXCLUDED.content_text,
				contextual_text = EXCLUDED.contextual_text,
				metadata_json = EXCLUDED.metadata_json,
				token_count = EXCLUDED.token_count,
				content_hash = EXCLUDED.content_hash,
				is_active = true,
				indexed_at = now(),
				updated_at = now()
			RETURNING id::text`,
			candidate.SourceType, candidate.SourceID, candidate.SourceDocumentID, candidate.SourceURL,
			candidate.SourceRetrieved, candidate.SourceLocale, candidate.Title, candidate.Heading,
			candidate.Content, candidate.Context, string(metadata), candidate.ChunkIndex,
			candidate.TokenCount, candidate.ContentHash,
		).Scan(&chunkID)
		if err != nil {
			return fmt.Errorf("upsert RAG chunk: %w", err)
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO rag_chunk_embeddings(rag_chunk_id, model, dimensions, embedding, content_hash, created_at, updated_at)
			VALUES ($1::uuid, $2, $3, $4::vector, $5, now(), now())
			ON CONFLICT (rag_chunk_id, model) DO UPDATE SET
				dimensions = EXCLUDED.dimensions,
				embedding = EXCLUDED.embedding,
				content_hash = EXCLUDED.content_hash,
				updated_at = now()`,
			chunkID, model, len(vectors[index]), vectorLiteral(vectors[index]), candidate.ContentHash,
		); err != nil {
			return fmt.Errorf("upsert RAG embedding: %w", err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit RAG index transaction: %w", err)
	}
	return nil
}

func loadIndexCandidates(ctx context.Context, pool *pgxpool.Pool) ([]indexCandidate, error) {
	knowledge, err := loadKnowledgeCandidates(ctx, pool)
	if err != nil {
		return nil, err
	}
	schools, err := loadSchoolCandidates(ctx, pool)
	if err != nil {
		return nil, err
	}
	syllabuses, err := loadSyllabusCandidates(ctx, pool)
	if err != nil {
		return nil, err
	}
	structured, err := loadStructuredFactCandidates(ctx, pool)
	if err != nil {
		return nil, err
	}
	all := append(knowledge, schools...)
	all = append(all, syllabuses...)
	all = append(all, structured...)
	sort.Slice(all, func(left, right int) bool {
		if all[left].SourceType == all[right].SourceType {
			if all[left].SourceID == all[right].SourceID {
				return all[left].ChunkIndex < all[right].ChunkIndex
			}
			return all[left].SourceID < all[right].SourceID
		}
		return all[left].SourceType < all[right].SourceType
	})
	return all, nil
}

// loadStructuredFactCandidates materialises a searchable fact card for the
// high-value public tables. The cards improve natural-language recall, while
// the source tables remain the authority for exact numeric answers.
func loadStructuredFactCandidates(ctx context.Context, pool *pgxpool.Pool) ([]indexCandidate, error) {
	rows, err := pool.Query(ctx, `
		SELECT source_type, source_id, source_document_id, url, retrieved_at,
		       title, heading, content_text, metadata_json
		FROM (
			SELECT 'structured_fact'::text AS source_type,
			       'p1_registration:' || p.id::text AS source_id,
			       p.source_document_id, r.url, r.retrieved_at,
			       i.canonical_name || ' P1 Registration ' || p.year::text AS title,
			       'P1 Registration · ' || p.phase AS heading,
			       concat_ws(E'\\n',
			         'School: ' || i.canonical_name,
			         'Year: ' || p.year::text,
			         'Phase: ' || p.phase,
			         'Vacancy: ' || COALESCE(p.vacancy::text, 'not available'),
			         'Applicants: ' || COALESCE(p.applicants::text, 'not available'),
			         'Taken up: ' || COALESCE(p.taken_up::text, 'not available'),
			         'Total vacancy: ' || COALESCE(p.total_vacancy::text, 'not available'),
			         'Ballot detail: ' || COALESCE(NULLIF(p.ballot_detail, ''), 'not available')) AS content_text,
			       jsonb_build_object('domain','p1_registration','schoolSlug',i.slug,'schoolId',i.id,'academicYear',p.year,'phase',p.phase) AS metadata_json
			FROM p1_registration p JOIN institutions i ON i.id=p.institution_id JOIN raw_documents r ON r.id=p.source_document_id
			WHERE i.status='active'
			UNION ALL
			SELECT 'structured_fact', 'admission_cutoff:' || a.id::text, a.source_document_id, r.url, r.retrieved_at,
			       i.canonical_name || ' ' || a.stage || ' cutoff ' || a.academic_year,
			       'Admission cutoff · ' || a.programme,
			       concat_ws(E'\\n','Institution: ' || i.canonical_name,'Academic year: ' || a.academic_year,'Stage: ' || a.stage,'Programme: ' || a.programme,'Stream: ' || NULLIF(a.stream,''),'Affiliation: ' || NULLIF(a.affiliation,''),'Score system: ' || a.score_system,'Score low: ' || COALESCE(a.score_low::text,'not available'),'Score high: ' || COALESCE(a.score_high::text,'not available'),'Grade profile: ' || NULLIF(a.grade_profile,''),'GPA: ' || COALESCE(a.gpa::text,'not available'),'Intake: ' || COALESCE(a.intake::text,'not available')),
			       jsonb_build_object('domain','admission_cutoff','schoolSlug',i.slug,'schoolId',i.id,'academicYear',a.academic_year,'stage',a.stage,'programme',a.programme,'scoreSystem',a.score_system) 
			FROM admission_cutoffs a JOIN institutions i ON i.id=a.institution_id JOIN raw_documents r ON r.id=a.source_document_id
			WHERE i.status='active'
			  AND (a.stage <> 'secondary' OR a.score_system <> 'PSLE_AL'
			       OR ((a.score_low IS NULL OR a.score_low BETWEEN 4 AND 32)
			           AND (a.score_high IS NULL OR a.score_high BETWEEN 4 AND 32)))
			UNION ALL
			SELECT 'structured_fact', 'cca_outcome:' || c.id::text, c.source_document_id, r.url, r.retrieved_at,
			       i.canonical_name || ' CCA result ' || c.year::text,
			       'CCA outcome · ' || c.category,
			       concat_ws(E'\\n','School: ' || i.canonical_name,'Year: ' || c.year::text,'Category: ' || c.category,'Activity: ' || c.activity,'Award: ' || NULLIF(c.award,''),'Gender: ' || NULLIF(c.gender,''),'Region: ' || NULLIF(c.region,''),'Division: ' || NULLIF(c.division,'')),
			       jsonb_build_object('domain','cca_outcome','schoolSlug',i.slug,'schoolId',i.id,'academicYear',c.year,'category',c.category,'activity',c.activity)
			FROM cca_outcomes c JOIN institutions i ON i.id=c.institution_id JOIN raw_documents r ON r.id=c.source_document_id
			WHERE i.status='active'
			UNION ALL
			SELECT 'structured_fact', 'cca_ranking:' || c.id::text, c.source_document_id, r.url, r.retrieved_at,
			       i.canonical_name || ' CCA ranking ' || c.ranking_year::text,
			       'CCA ranking · ' || c.category,
			       concat_ws(E'\\n','School: ' || i.canonical_name,'Year: ' || c.ranking_year::text,'Level: ' || c.level,'Category: ' || c.category,'Rank: ' || c.rank::text,'Methodology: ' || NULLIF(c.methodology_note,'')),
			       jsonb_build_object('domain','cca_ranking','schoolSlug',i.slug,'schoolId',i.id,'academicYear',c.ranking_year,'category',c.category,'rank',c.rank)
			FROM cca_rankings c JOIN institutions i ON i.id=c.institution_id JOIN raw_documents r ON r.id=c.source_document_id
			WHERE i.status='active'
			UNION ALL
			SELECT 'structured_fact', 'school_insight:' || s.id::text, s.source_document_id, r.url, r.retrieved_at,
			       i.canonical_name || ' performance insight ' || s.performance_year::text,
			       'School performance insight',
			       concat_ws(E'\\n','School: ' || i.canonical_name,'Year: ' || s.performance_year::text,'Score min: ' || COALESCE(s.score_min::text,'not available'),'Score max: ' || COALESCE(s.score_max::text,'not available'),'Students in range: ' || COALESCE(s.students_in_range::text,'not available'),'Cohort size: ' || COALESCE(s.cohort_size::text,'not available'),'Percentage: ' || COALESCE(s.percentage::text,'not available'),'Top 10 average AL: ' || COALESCE(s.top10_avg_al::text,'not available')),
			       jsonb_build_object('domain','school_performance','schoolSlug',i.slug,'schoolId',i.id,'academicYear',s.performance_year)
			FROM school_performance_insights s JOIN institutions i ON i.id=s.institution_id JOIN raw_documents r ON r.id=s.source_document_id
			WHERE i.status='active'
			UNION ALL
			SELECT 'structured_fact', 'academic_calendar:' || c.id::text, c.source_document_id, r.url, r.retrieved_at,
			       c.title,
			       'Academic calendar · ' || COALESCE(c.category,''),
			       concat_ws(E'\\n','Event: ' || c.title,'Start: ' || c.event_start::text,'End: ' || COALESCE(c.event_end::text,'not available'),'Category: ' || COALESCE(c.category,''),'Education levels: ' || array_to_string(c.education_levels, ', '),'Description: ' || COALESCE(c.description,'')),
			       jsonb_build_object('domain','academic_calendar','eventKey',c.event_key,'eventStart',c.event_start,'category',c.category)
			FROM academic_calendar_events c JOIN raw_documents r ON r.id=c.source_document_id
			UNION ALL
			SELECT 'structured_fact', 'institution_ranking:' || x.id::text, x.source_document_id, r.url, r.retrieved_at,
			       i.canonical_name || ' ranking ' || COALESCE(x.ranking_year::text,''),
			       'Institution ranking · ' || x.ranking_category,
			       concat_ws(E'\\n','Institution: ' || i.canonical_name,'Year: ' || COALESCE(x.ranking_year::text,'not available'),'Category: ' || x.ranking_category,'Rank: ' || COALESCE(x.rank::text,'not available'),'Metric: ' || x.metric,'Metric value: ' || COALESCE(x.metric_value::text,x.metric_text),'Scope: ' || x.scope),
			       jsonb_build_object('domain','institution_ranking','schoolSlug',i.slug,'schoolId',i.id,'academicYear',x.ranking_year,'category',x.ranking_category)
			FROM institution_rankings x JOIN institutions i ON i.id=x.institution_id JOIN raw_documents r ON r.id=x.source_document_id
			WHERE i.status='active'
			UNION ALL
			SELECT 'structured_fact', 'education_stat:' || e.id::text, e.source_document_id, r.url, r.retrieved_at,
			       e.statistic_slug || ' education statistic ' || COALESCE(e.statistic_year::text,''),
			       'Education statistic · ' || e.category,
			       concat_ws(E'\\n','Statistic: ' || e.statistic_slug,'Year: ' || COALESCE(e.statistic_year::text,'not available'),'Category: ' || e.category,'Metric: ' || e.metric,'Value: ' || COALESCE(e.value_numeric::text,e.value_text),'Unit: ' || e.unit,'Scope: ' || e.scope),
			       jsonb_build_object('domain','education_statistic','statisticSlug',e.statistic_slug,'academicYear',e.statistic_year,'category',e.category,'metric',e.metric)
			FROM education_statistics e JOIN raw_documents r ON r.id=e.source_document_id
			UNION ALL
			SELECT 'structured_fact', 'course_stat:' || e.id::text, e.source_document_id, r.url, r.retrieved_at,
			       e.education_level || ' course ' || e.course || ' ' || e.academic_year::text,
			       'Course statistic · ' || e.education_level,
			       concat_ws(E'\\n','Education level: ' || e.education_level,'Academic year: ' || e.academic_year::text,'Course: ' || e.course,'Intake: ' || COALESCE(e.intake::text,'not available'),'Enrolment: ' || COALESCE(e.enrolment::text,'not available'),'Graduates: ' || COALESCE(e.graduates::text,'not available'),'Sex: ' || e.sex),
			       jsonb_build_object('domain','course_statistic','educationLevel',e.education_level,'academicYear',e.academic_year,'course',e.course)
			FROM education_course_statistics e JOIN raw_documents r ON r.id=e.source_document_id
		) facts
		ORDER BY source_type, source_id`)
	if err != nil {
		return nil, fmt.Errorf("query structured facts for RAG: %w", err)
	}
	defer rows.Close()
	items := []indexCandidate{}
	for rows.Next() {
		var sourceType, sourceID, sourceURL, title, heading, content string
		var sourceDocumentID int64
		var retrievedAt time.Time
		var metadataRaw []byte
		if err := rows.Scan(&sourceType, &sourceID, &sourceDocumentID, &sourceURL, &retrievedAt, &title, &heading, &content, &metadataRaw); err != nil {
			return nil, fmt.Errorf("scan structured RAG fact: %w", err)
		}
		metadata := map[string]any{}
		if err := json.Unmarshal(metadataRaw, &metadata); err != nil {
			return nil, fmt.Errorf("decode structured RAG fact metadata: %w", err)
		}
		items = append(items, newIndexCandidate(sourceType, sourceID, &sourceDocumentID, sourceURL, &retrievedAt, title, heading, content, metadata, 0))
	}
	return items, rows.Err()
}

// loadSchoolCandidates indexes only the public profile fields that are backed
// by a collected raw document. It provides concise factual retrieval while
// leaving live comparisons and filtering to their structured public APIs.
func loadSchoolCandidates(ctx context.Context, pool *pgxpool.Pool) ([]indexCandidate, error) {
	rows, err := pool.Query(ctx, `
		SELECT i.id::text, i.slug, i.canonical_name, i.level,
		       p.address, p.planning_area, p.zone, p.ownership_type, p.gender,
		       p.session, p.website, p.sap, p.autonomous, p.gifted, p.integrated_programme,
		       r.id, r.url, r.retrieved_at
		FROM institutions i
		JOIN institution_profiles p ON p.institution_id = i.id
		JOIN raw_documents r ON r.id = p.source_document_id
		WHERE i.status = 'active'
		ORDER BY i.id`)
	if err != nil {
		return nil, fmt.Errorf("query school profiles for RAG: %w", err)
	}
	defer rows.Close()
	items := []indexCandidate{}
	for rows.Next() {
		var sourceID, slug, name, level string
		var address, planningArea, zone, ownershipType, gender, session, website *string
		var sap, autonomous, gifted, integratedProgramme *bool
		var sourceDocumentID int64
		var sourceURL string
		var retrievedAt time.Time
		if err := rows.Scan(
			&sourceID, &slug, &name, &level, &address, &planningArea, &zone, &ownershipType, &gender,
			&session, &website, &sap, &autonomous, &gifted, &integratedProgramme,
			&sourceDocumentID, &sourceURL, &retrievedAt,
		); err != nil {
			return nil, fmt.Errorf("scan school profile for RAG: %w", err)
		}
		lines := []string{"School level: " + level}
		appendField := func(label string, value *string) {
			if value != nil && strings.TrimSpace(*value) != "" {
				lines = append(lines, label+": "+strings.TrimSpace(*value))
			}
		}
		appendField("Address", address)
		appendField("Planning area", planningArea)
		appendField("Zone", zone)
		appendField("Ownership", ownershipType)
		appendField("Gender", gender)
		appendField("Session", session)
		appendField("Website", website)
		appendFlag := func(label string, value *bool) {
			if value != nil {
				lines = append(lines, fmt.Sprintf("%s: %t", label, *value))
			}
		}
		appendFlag("SAP", sap)
		appendFlag("Autonomous", autonomous)
		appendFlag("Gifted education", gifted)
		appendFlag("Integrated programme", integratedProgramme)
		metadata := map[string]any{"domain": "school_profile", "schoolSlug": slug, "level": level, "schoolURL": "/schools/" + slug}
		items = append(items, newIndexCandidate(
			"school_profile", sourceID, &sourceDocumentID, sourceURL, &retrievedAt,
			name, "School profile", strings.Join(lines, "\n"), metadata, 0,
		))
	}
	return items, rows.Err()
}

func loadKnowledgeCandidates(ctx context.Context, pool *pgxpool.Pool) ([]indexCandidate, error) {
	rows, err := pool.Query(ctx, `
		SELECT k.id::text, k.source_document_id, k.url, d.retrieved_at,
		       k.title, k.body_text, k.kind,
		       COALESCE((SELECT array_agg(t.topic ORDER BY t.topic)
		                 FROM knowledge_document_topics t WHERE t.document_id = k.id), '{}')
		FROM knowledge_documents k
		JOIN raw_documents d ON d.id = k.source_document_id
		ORDER BY k.id`)
	if err != nil {
		return nil, fmt.Errorf("query knowledge documents for RAG: %w", err)
	}
	defer rows.Close()
	items := []indexCandidate{}
	for rows.Next() {
		var sourceID, sourceURL, title, body, kind string
		var sourceDocumentID int64
		var retrievedAt time.Time
		var topics []string
		if err := rows.Scan(&sourceID, &sourceDocumentID, &sourceURL, &retrievedAt, &title, &body, &kind, &topics); err != nil {
			return nil, fmt.Errorf("scan knowledge document for RAG: %w", err)
		}
		for index, content := range chunkText(body) {
			metadata := map[string]any{"domain": "knowledge_document", "kind": kind, "topics": topics}
			items = append(items, newIndexCandidate(
				"knowledge_document", sourceID, &sourceDocumentID, sourceURL, &retrievedAt,
				title, "", content, metadata, index,
			))
		}
	}
	return items, rows.Err()
}

func loadSyllabusCandidates(ctx context.Context, pool *pgxpool.Pool) ([]indexCandidate, error) {
	rows, err := pool.Query(ctx, `
		SELECT c.id::text, d.source_document_id, d.document_url, r.retrieved_at,
		       d.title, c.heading, c.content_text, c.chunk_index, c.token_count,
		       d.subject, d.education_level, d.version_year
		FROM syllabus_chunks c
		JOIN syllabus_documents d ON d.id = c.syllabus_document_id
		JOIN raw_documents r ON r.id = d.source_document_id
		ORDER BY d.id, c.chunk_index`)
	if err != nil {
		return nil, fmt.Errorf("query syllabus chunks for RAG: %w", err)
	}
	defer rows.Close()
	items := []indexCandidate{}
	for rows.Next() {
		var sourceID, sourceURL, title, heading, content, subject, educationLevel string
		var sourceDocumentID int64
		var retrievedAt time.Time
		var chunkIndex, tokenCount int
		var versionYear *int
		if err := rows.Scan(&sourceID, &sourceDocumentID, &sourceURL, &retrievedAt, &title, &heading,
			&content, &chunkIndex, &tokenCount, &subject, &educationLevel, &versionYear); err != nil {
			return nil, fmt.Errorf("scan syllabus chunk for RAG: %w", err)
		}
		for partIndex, part := range chunkTextForEmbedding(content) {
			metadata := map[string]any{
				"domain": "syllabus_chunk", "subject": subject, "educationLevel": educationLevel,
				"sourceChunkIndex": chunkIndex, "sourceTokenCount": tokenCount,
			}
			if versionYear != nil {
				metadata["versionYear"] = *versionYear
			}
			candidate := newIndexCandidate(
				"syllabus_chunk", sourceID, &sourceDocumentID, sourceURL, &retrievedAt,
				title, heading, part, metadata, partIndex,
			)
			items = append(items, candidate)
		}
	}
	return items, rows.Err()
}

func newIndexCandidate(sourceType, sourceID string, sourceDocumentID *int64, sourceURL string, retrievedAt *time.Time, title, heading, content string, metadata map[string]any, chunkIndex int) indexCandidate {
	content = strings.TrimSpace(content)
	context := strings.TrimSpace(strings.Join([]string{title, heading, content}, "\n\n"))
	candidate := indexCandidate{
		SourceType: sourceType, SourceID: sourceID, SourceDocumentID: sourceDocumentID,
		SourceURL: sourceURL, SourceRetrieved: retrievedAt, SourceLocale: detectLocale(context),
		Title: strings.TrimSpace(title), Heading: strings.TrimSpace(heading), Content: content,
		Context: context, Metadata: metadata, ChunkIndex: chunkIndex,
		TokenCount: estimateTokens(context),
	}
	metadataJSON, _ := json.Marshal(metadata)
	candidate.ContentHash = sha256Text(strings.Join([]string{
		candidate.SourceType, candidate.SourceID, fmt.Sprintf("%d", candidate.ChunkIndex),
		candidate.Title, candidate.Heading, candidate.Content, candidate.Context,
		string(metadataJSON),
	}, "\x00"))
	return candidate
}

func chunkText(text string) []string {
	return chunkTextWithLimits(text, chunkCharacterLimit, chunkOverlapRunes)
}

func chunkTextForEmbedding(text string) []string {
	return chunkTextWithLimits(text, syllabusChunkLimit, syllabusChunkOverlap)
}

func chunkTextWithLimits(text string, limit, overlap int) []string {
	text = strings.TrimSpace(text)
	if text == "" || limit <= 0 || overlap < 0 || overlap >= limit {
		return nil
	}
	paragraphs := strings.FieldsFunc(text, func(value rune) bool { return value == '\n' || value == '\r' })
	chunks := make([]string, 0, len(paragraphs)/2+1)
	var current []rune
	flush := func() {
		if trimmed := strings.TrimSpace(string(current)); trimmed != "" {
			chunks = append(chunks, trimmed)
		}
		current = nil
	}
	for _, paragraph := range paragraphs {
		value := []rune(strings.TrimSpace(paragraph))
		if len(value) == 0 {
			continue
		}
		if len(value) > limit {
			flush()
			for start := 0; start < len(value); {
				end := min(start+limit, len(value))
				chunks = append(chunks, strings.TrimSpace(string(value[start:end])))
				if end == len(value) {
					break
				}
				start = end - overlap
			}
			continue
		}
		additional := len(value)
		if len(current) > 0 {
			additional++
		}
		if len(current)+additional > limit {
			flush()
		}
		if len(current) > 0 {
			current = append(current, '\n')
		}
		current = append(current, value...)
	}
	flush()
	return chunks
}

func detectLocale(text string) string {
	var cjk, latin int
	for _, value := range text {
		switch {
		case value >= 0x3400 && value <= 0x9FFF:
			cjk++
		case unicode.IsLetter(value):
			latin++
		}
	}
	if cjk > latin/3 && cjk > 4 {
		return "zh-SG"
	}
	return "en-SG"
}

func estimateTokens(text string) int {
	runes := len([]rune(strings.TrimSpace(text)))
	if runes == 0 {
		return 0
	}
	return max(1, (runes+3)/4)
}

func sha256Text(text string) string {
	digest := sha256.Sum256([]byte(text))
	return hex.EncodeToString(digest[:])
}

func truncateError(err error) string {
	if err == nil {
		return ""
	}
	message := err.Error()
	if len(message) <= 1000 {
		return message
	}
	return message[:1000]
}
