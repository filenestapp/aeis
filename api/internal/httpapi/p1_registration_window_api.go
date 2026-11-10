package httpapi

import (
	"net/http"
	"strings"
	"time"
)

type P1RegistrationWindow struct {
	Year      int    `json:"year"`
	Phase     string `json:"phase"`
	OpensAt   string `json:"opensAt"`
	ClosesAt  string `json:"closesAt"`
	ResultsOn string `json:"resultsOn,omitempty"`
}

type P1RegistrationLiveSnapshot struct {
	Year         int    `json:"year"`
	LivePhase    string `json:"livePhase"`
	OpensAt      string `json:"opensAt,omitempty"`
	ClosesAt     string `json:"closesAt,omitempty"`
	TotalDays    *int   `json:"totalDays,omitempty"`
	NextPhase    string `json:"nextPhase,omitempty"`
	NextEligible string `json:"nextEligible,omitempty"`
	RetrievedAt  string `json:"retrievedAt"`
}

func (a *API) getP1RegistrationWindows(w http.ResponseWriter, r *http.Request) {
	currentYear := time.Now().Year()
	year := boundedInt(r.URL.Query().Get("year"), currentYear, 2000, 2100)

	rows, err := a.db.Query(r.Context(), `
		WITH latest AS (
			SELECT DISTINCT ON (w.year, w.phase)
			       w.year, w.phase, w.opens_at::text AS opens_at, w.closes_at::text AS closes_at,
			       COALESCE(w.results_on::text, '') AS results_on
			FROM p1_registration_windows w
			JOIN raw_documents d ON d.id = w.source_document_id
			WHERE w.year = $1
			ORDER BY w.year, w.phase, d.retrieved_at DESC, w.id DESC
		)
		SELECT year, phase, opens_at, closes_at, results_on
		FROM latest
		ORDER BY opens_at, phase`, year)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query P1 registration windows")
		return
	}
	defer rows.Close()

	windows := make([]P1RegistrationWindow, 0)
	for rows.Next() {
		var item P1RegistrationWindow
		if err := rows.Scan(&item.Year, &item.Phase, &item.OpensAt, &item.ClosesAt, &item.ResultsOn); err != nil {
			writeError(w, http.StatusInternalServerError, "scan P1 registration window")
			return
		}
		windows = append(windows, item)
	}
	if err := rows.Err(); err != nil {
		writeError(w, http.StatusInternalServerError, "iterate P1 registration windows")
		return
	}

	var live P1RegistrationLiveSnapshot
	err = a.db.QueryRow(r.Context(), `
		SELECT year, live_phase, COALESCE(opens_at::text, ''), COALESCE(closes_at::text, ''),
		       total_days, next_phase, next_eligible, retrieved_at::text
		FROM p1_registration_live_snapshots
		WHERE year = $1
		ORDER BY retrieved_at DESC, id DESC
		LIMIT 1`, year).Scan(
		&live.Year, &live.LivePhase, &live.OpensAt, &live.ClosesAt, &live.TotalDays,
		&live.NextPhase, &live.NextEligible, &live.RetrievedAt,
	)
	if err != nil {
		live = P1RegistrationLiveSnapshot{Year: year}
	}

	// This endpoint is polled by the live page. It must not be held in a browser
	// or intermediary cache while the collector is syncing a new snapshot.
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, map[string]any{
		"data": windows,
		"live": live,
		"meta": map[string]any{
			"year":  year,
			"count": len(windows),
			"live":  strings.TrimSpace(live.LivePhase) != "",
		},
	})
}
