package httpapi

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
)

type QuestionBankOption struct {
	Key  string `json:"key"`
	Text string `json:"text"`
}

type QuestionBankSourceLocation struct {
	Page int       `json:"page"`
	BBox []float64 `json:"bbox,omitempty"`
}

type QuestionBankAsset struct {
	Type string    `json:"type"`
	URL  string    `json:"url"`
	Page int       `json:"page"`
	BBox []float64 `json:"bbox,omitempty"`
}

type QuestionBankItem struct {
	ID               string                       `json:"id"`
	Grade            int                          `json:"grade"`
	Subject          string                       `json:"subject"`
	Year             int                          `json:"year,omitempty"`
	PaperTitle       string                       `json:"paperTitle"`
	SourceSchool     *string                      `json:"sourceSchool,omitempty"`
	AssessmentType   *string                      `json:"assessmentType,omitempty"`
	QuestionNumber   string                       `json:"questionNumber"`
	QuestionType     string                       `json:"questionType"`
	Stem             string                       `json:"stem"`
	Options          []QuestionBankOption         `json:"options"`
	Answer           map[string]any               `json:"answer,omitempty"`
	AnswerText       *string                      `json:"answerText,omitempty"`
	SourcePages      string                       `json:"sourcePages,omitempty"`
	SourceLocations  []QuestionBankSourceLocation `json:"sourceLocations,omitempty"`
	Assets           []QuestionBankAsset          `json:"assets,omitempty"`
	ExtractionMethod string                       `json:"extractionMethod"`
}

func (a *API) listQuestionBank(w http.ResponseWriter, r *http.Request) {
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	subject := strings.TrimSpace(r.URL.Query().Get("subject"))
	grade := boundedInt(r.URL.Query().Get("grade"), 0, 0, 6)
	year := boundedInt(r.URL.Query().Get("year"), 0, 2000, 2100)
	limit := boundedInt(r.URL.Query().Get("limit"), 20, 1, 50)
	offset := boundedInt(r.URL.Query().Get("offset"), 0, 0, 100000)

	filterArgs := []any{grade, subject, year, query}
	// This endpoint is mounted behind RequireSession. Imported items can remain
	// in rights review while still being available to signed-in users; they are
	// never exposed through the public API or public page.
	filter := `
		WHERE q.quality_status = 'accepted'
		  AND (q.extraction_method = 'ocr' OR (q.extraction_method = 'manual'
		       AND q.review_provenance IN ('human', 'source_verified_assistant')))
		  AND q.parse_status IN ('parsed', 'needs_review')
		  AND p.title !~* '(answer|solution|marking|suggested)'
		  AND ($1 = 0 OR p.primary_level = $1)
		  AND ($2 = '' OR p.subject = $2)
		  AND ($3 = 0 OR p.paper_year = $3)
		  AND ($4 = '' OR q.stem ILIKE '%' || $4 || '%' OR p.title ILIKE '%' || $4 || '%')`

	var total, answerCount int
	if err := a.db.QueryRow(r.Context(), `
		SELECT count(*), count(*) FILTER (WHERE q.answer_status = 'extracted')
		FROM question_bank_items q
		JOIN practice_papers p ON p.id = q.practice_paper_id
	`+filter, filterArgs...).Scan(&total, &answerCount); err != nil {
		writeError(w, http.StatusInternalServerError, "count question bank items")
		return
	}

	var pendingReview int
	if err := a.db.QueryRow(r.Context(), `
		SELECT count(*)
		FROM question_bank_items q
		JOIN practice_papers p ON p.id = q.practice_paper_id
		WHERE NOT (q.publish_state = 'published' AND q.rights_status = 'approved')
		  AND q.quality_status = 'accepted'
		  AND (q.extraction_method = 'ocr' OR (q.extraction_method = 'manual'
		       AND q.review_provenance IN ('human', 'source_verified_assistant')))
		  AND q.parse_status IN ('parsed', 'needs_review')
		  AND p.title !~* '(answer|solution|marking|suggested)'
		  AND ($1 = 0 OR p.primary_level = $1)
		  AND ($2 = '' OR p.subject = $2)
		  AND ($3 = 0 OR p.paper_year = $3)
		  AND ($4 = '' OR q.stem ILIKE '%' || $4 || '%' OR p.title ILIKE '%' || $4 || '%')`, filterArgs...).Scan(&pendingReview); err != nil {
		writeError(w, http.StatusInternalServerError, "count question bank review items")
		return
	}

	rows, err := a.db.Query(r.Context(), `
		SELECT q.id, p.primary_level, p.subject, COALESCE(p.paper_year, 0),
		       p.title, NULLIF(BTRIM(p.provider), ''), NULLIF(BTRIM(p.assessment_type), ''),
		       q.question_number, q.question_type, q.stem,
		       q.options_json, CASE WHEN q.answer_status='extracted' THEN q.answer_json ELSE '{}'::jsonb END, CASE WHEN q.answer_status='extracted' THEN q.answer_text END,
		       q.page_start, q.page_end, q.extraction_method,
		       q.source_location_json, q.assets_json
		FROM question_bank_items q
		JOIN practice_papers p ON p.id = q.practice_paper_id
	`+filter+`
		ORDER BY p.paper_year DESC NULLS LAST, p.primary_level, p.subject, p.title,
		         NULLIF(substring(q.question_number FROM '^[0-9]+'),'')::numeric NULLS LAST,
		         CASE WHEN q.question_number LIKE '%-%' THEN q.question_number ELSE '' END
		LIMIT $5 OFFSET $6`, append(filterArgs, limit, offset)...)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query question bank items")
		return
	}
	defer rows.Close()

	items := make([]QuestionBankItem, 0, limit)
	for rows.Next() {
		var item QuestionBankItem
		var optionsRaw, answerRaw, sourceLocationsRaw, assetsRaw []byte
		var pageStart, pageEnd *int
		if err := rows.Scan(
			&item.ID, &item.Grade, &item.Subject, &item.Year, &item.PaperTitle,
			&item.SourceSchool, &item.AssessmentType,
			&item.QuestionNumber, &item.QuestionType, &item.Stem, &optionsRaw,
			&answerRaw, &item.AnswerText, &pageStart, &pageEnd, &item.ExtractionMethod,
			&sourceLocationsRaw, &assetsRaw,
		); err != nil {
			writeError(w, http.StatusInternalServerError, "scan question bank item")
			return
		}
		item.Options = make([]QuestionBankOption, 0)
		if len(optionsRaw) > 0 {
			_ = json.Unmarshal(optionsRaw, &item.Options)
		}
		if len(answerRaw) > 0 && string(answerRaw) != "{}" {
			_ = json.Unmarshal(answerRaw, &item.Answer)
		}
		if len(sourceLocationsRaw) > 0 {
			_ = json.Unmarshal(sourceLocationsRaw, &item.SourceLocations)
		}
		item.Assets = questionBankAssets(item.ID, assetsRaw)
		if pageStart != nil {
			item.SourcePages = strconv.Itoa(*pageStart)
			if pageEnd != nil && *pageEnd != *pageStart {
				item.SourcePages += "-" + strconv.Itoa(*pageEnd)
			}
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		writeError(w, http.StatusInternalServerError, "iterate question bank items")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"data": items,
		"meta": map[string]any{
			"limit": limit, "offset": offset, "count": len(items), "total": total,
			"answerCount": answerCount, "pendingReview": pendingReview,
		},
	})
}

type storedQuestionBankAsset struct {
	Type string    `json:"type"`
	Path string    `json:"path"`
	Page int       `json:"page"`
	BBox []float64 `json:"bbox"`
}

func questionBankAssets(itemID string, raw []byte) []QuestionBankAsset {
	var stored []storedQuestionBankAsset
	if len(raw) == 0 || string(raw) == "[]" || json.Unmarshal(raw, &stored) != nil {
		return []QuestionBankAsset{}
	}
	assets := make([]QuestionBankAsset, 0, len(stored))
	for index, asset := range stored {
		if strings.TrimSpace(asset.Path) == "" {
			continue
		}
		assets = append(assets, QuestionBankAsset{
			Type: asset.Type,
			URL:  "/api/v1/question-bank/items/" + itemID + "/assets/" + strconv.Itoa(index),
			Page: asset.Page,
			BBox: asset.BBox,
		})
	}
	return assets
}

func (a *API) serveQuestionBankAsset(w http.ResponseWriter, r *http.Request) {
	itemID := chi.URLParam(r, "itemId")
	assetIndex, err := strconv.Atoi(chi.URLParam(r, "assetIndex"))
	if itemID == "" || err != nil || assetIndex < 0 {
		http.NotFound(w, r)
		return
	}
	var raw []byte
	if err := a.db.QueryRow(r.Context(), `
		SELECT assets_json
		FROM question_bank_items
		WHERE id = $1 AND quality_status IN ('accepted', 'review')`, itemID).Scan(&raw); err != nil {
		http.NotFound(w, r)
		return
	}
	var stored []storedQuestionBankAsset
	if json.Unmarshal(raw, &stored) != nil || assetIndex >= len(stored) {
		http.NotFound(w, r)
		return
	}
	relativePath := filepath.Clean(strings.TrimSpace(stored[assetIndex].Path))
	if relativePath == "." || filepath.IsAbs(relativePath) || relativePath == ".." || strings.HasPrefix(relativePath, ".."+string(filepath.Separator)) {
		http.NotFound(w, r)
		return
	}
	root, err := filepath.Abs(a.questionBankAssetRoot)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	assetPath, err := filepath.Abs(filepath.Join(root, relativePath))
	if err != nil || (assetPath != root && !strings.HasPrefix(assetPath, root+string(filepath.Separator))) {
		http.NotFound(w, r)
		return
	}
	if _, err := os.Stat(assetPath); err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Content-Disposition", "inline")
	http.ServeFile(w, r, assetPath)
}
