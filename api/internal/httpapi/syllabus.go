package httpapi

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

// SyllabusDocument is the public metadata needed to browse the curriculum topic.
// The original PDF remains in the raw evidence store and is not exposed as a
// filesystem path through this endpoint.
type SyllabusDocument struct {
	ID             string    `json:"id"`
	Title          string    `json:"title"`
	Subject        string    `json:"subject"`
	EducationLevel string    `json:"educationLevel"`
	VersionYear    *int      `json:"versionYear,omitempty"`
	PageCount      int       `json:"pageCount"`
	ChunkCount     int       `json:"chunkCount"`
	Grades         []int16   `json:"grades"`
	Programmes     []string  `json:"programmes"`
	IsCurrent      bool      `json:"isCurrent"`
	CollectedAt    time.Time `json:"collectedAt"`
}

type SyllabusChunk struct {
	ID         string  `json:"id"`
	ChunkIndex int     `json:"chunkIndex"`
	Heading    string  `json:"heading"`
	PageStart  int     `json:"pageStart"`
	PageEnd    int     `json:"pageEnd"`
	Content    string  `json:"content"`
	TokenCount int     `json:"tokenCount"`
	Grades     []int16 `json:"grades"`
}

func (a *API) listSyllabuses(w http.ResponseWriter, r *http.Request) {
	subject := strings.TrimSpace(r.URL.Query().Get("subject"))
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	grade := boundedInt(r.URL.Query().Get("grade"), 0, 0, 6)
	currentOnly := r.URL.Query().Get("current") != "false"
	limit := boundedInt(r.URL.Query().Get("limit"), 50, 1, 100)
	offset := boundedInt(r.URL.Query().Get("offset"), 0, 0, 100000)

	const filter = `WHERE ($1 = '' OR d.subject = $1)
                   AND ($2 = '' OR d.title ILIKE '%' || $2 || '%'
                        OR d.body_text ILIKE '%' || $2 || '%')
                   AND ($3 = 0 OR EXISTS (
                        SELECT 1 FROM syllabus_document_grades filter_grade
                        WHERE filter_grade.syllabus_document_id = d.id AND filter_grade.grade = $3))
                   AND (NOT $4 OR d.is_current)`
	var total int
	if err := a.db.QueryRow(r.Context(), `SELECT count(*) FROM syllabus_documents d `+filter, subject, query, grade, currentOnly).Scan(&total); err != nil {
		writeError(w, http.StatusInternalServerError, "count syllabuses")
		return
	}
	rows, err := a.db.Query(r.Context(), `
		SELECT d.id::text, d.title, d.subject, d.education_level, d.version_year,
		       d.page_count, count(DISTINCT c.id)::int,
		       COALESCE(array_agg(DISTINCT g.grade ORDER BY g.grade) FILTER (WHERE g.grade IS NOT NULL AND ($3 = 0 OR g.grade = $3)), '{}'::smallint[]),
		       COALESCE(array_agg(DISTINCT g.programme ORDER BY g.programme) FILTER (WHERE g.programme IS NOT NULL AND ($3 = 0 OR g.grade = $3)), '{}'::text[]),
		       d.is_current, d.collected_at
		FROM syllabus_documents d
		LEFT JOIN syllabus_chunks c ON c.syllabus_document_id = d.id
		LEFT JOIN syllabus_document_grades g ON g.syllabus_document_id = d.id
		`+filter+`
		GROUP BY d.id
		ORDER BY d.version_year DESC NULLS LAST, d.subject, d.title
		LIMIT $5 OFFSET $6`, subject, query, grade, currentOnly, limit, offset)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query syllabuses")
		return
	}
	defer rows.Close()
	items := []SyllabusDocument{}
	for rows.Next() {
		var item SyllabusDocument
		if err := rows.Scan(&item.ID, &item.Title, &item.Subject, &item.EducationLevel,
			&item.VersionYear, &item.PageCount, &item.ChunkCount, &item.Grades, &item.Programmes,
			&item.IsCurrent, &item.CollectedAt); err != nil {
			writeError(w, http.StatusInternalServerError, "scan syllabuses")
			return
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		writeError(w, http.StatusInternalServerError, "iterate syllabuses")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"data": items,
		"meta": map[string]int{"limit": limit, "offset": offset, "count": len(items), "total": total},
	})
}

func (a *API) getSyllabus(w http.ResponseWriter, r *http.Request) {
	documentID := strings.TrimSpace(chi.URLParam(r, "id"))
	if documentID == "" {
		writeError(w, http.StatusNotFound, "syllabus not found")
		return
	}
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	grade := boundedInt(r.URL.Query().Get("grade"), 0, 0, 6)
	var item SyllabusDocument
	err := a.db.QueryRow(r.Context(), `
			SELECT d.id::text, d.title, d.subject, d.education_level, d.version_year,
			       d.page_count, count(DISTINCT c.id)::int,
			       COALESCE(array_agg(DISTINCT g.grade ORDER BY g.grade) FILTER (WHERE g.grade IS NOT NULL AND ($2 = 0 OR g.grade = $2)), '{}'::smallint[]),
			       COALESCE(array_agg(DISTINCT g.programme ORDER BY g.programme) FILTER (WHERE g.programme IS NOT NULL AND ($2 = 0 OR g.grade = $2)), '{}'::text[]),
			       d.is_current, d.collected_at
			FROM syllabus_documents d
			LEFT JOIN syllabus_chunks c ON c.syllabus_document_id = d.id
			LEFT JOIN syllabus_document_grades g ON g.syllabus_document_id = d.id
			WHERE d.id::text = $1
			GROUP BY d.id`, documentID, grade).Scan(
		&item.ID, &item.Title, &item.Subject, &item.EducationLevel, &item.VersionYear,
		&item.PageCount, &item.ChunkCount, &item.Grades, &item.Programmes, &item.IsCurrent,
		&item.CollectedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "syllabus not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query syllabus")
		return
	}

	rows, err := a.db.Query(r.Context(), `
		SELECT c.id::text, c.chunk_index, c.heading, c.page_start, c.page_end,
		       c.content_text, c.token_count,
		       COALESCE(array_agg(DISTINCT cg.grade ORDER BY cg.grade) FILTER (WHERE cg.grade IS NOT NULL), '{}'::smallint[])
		FROM syllabus_chunks c
		LEFT JOIN syllabus_chunk_grades cg ON cg.syllabus_chunk_id = c.id
		WHERE c.syllabus_document_id::text = $1
		  AND ($2 = '' OR c.search_vector @@ plainto_tsquery('simple', $2)
		       OR c.content_text ILIKE '%' || $2 || '%')
		  AND ($3 = 0 OR EXISTS (
		       SELECT 1 FROM syllabus_chunk_grades filter_grade
		       WHERE filter_grade.syllabus_chunk_id = c.id AND filter_grade.grade = $3))
		GROUP BY c.id
		ORDER BY c.chunk_index`, documentID, query, grade)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query syllabus chunks")
		return
	}
	defer rows.Close()
	chunks := []SyllabusChunk{}
	for rows.Next() {
		var chunk SyllabusChunk
		if err := rows.Scan(&chunk.ID, &chunk.ChunkIndex, &chunk.Heading, &chunk.PageStart,
			&chunk.PageEnd, &chunk.Content, &chunk.TokenCount, &chunk.Grades); err != nil {
			writeError(w, http.StatusInternalServerError, "scan syllabus chunks")
			return
		}
		chunks = append(chunks, chunk)
	}
	if err := rows.Err(); err != nil {
		writeError(w, http.StatusInternalServerError, "iterate syllabus chunks")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": item, "chunks": chunks, "meta": map[string]int{"count": len(chunks)}})
}
