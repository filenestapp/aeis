package httpapi

import (
	"net/http"
	"strings"

	"github.com/example/sg-school-db/api/internal/rag"
)

type publicAnswerRequest struct {
	Query  string `json:"query"`
	Locale string `json:"locale"`
}

func (a *API) answerPublicQuestion(w http.ResponseWriter, r *http.Request) {
	var request publicAnswerRequest
	if err := jsonDecoder(w, r).Decode(&request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid public AI question")
		return
	}
	request.Locale = ragLocale(request.Locale, r.Header.Get("Accept-Language"))
	if a.ragDB == nil {
		writeJSON(w, http.StatusOK, map[string]any{"data": rag.AnswerResponse{Evidence: []rag.Evidence{}, FallbackCode: "RETRIEVAL_UNAVAILABLE"}})
		return
	}
	response, err := a.rag.AnswerPublicQuestion(r.Context(), a.ragDB, rag.AnswerRequest{
		Query: request.Query, Locale: request.Locale,
	})
	if err != nil {
		if strings.Contains(err.Error(), "query must") {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeError(w, http.StatusInternalServerError, "retrieve public AI evidence")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": response})
}

func ragLocale(requested, accepted string) string {
	if strings.EqualFold(strings.TrimSpace(requested), "en-SG") {
		return "en-SG"
	}
	for _, value := range strings.Split(accepted, ",") {
		if strings.HasPrefix(strings.ToLower(strings.TrimSpace(value)), "en") {
			return "en-SG"
		}
	}
	return "zh-SG"
}
