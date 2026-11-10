package httpapi

import (
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/example/sg-school-db/api/internal/onemap"
)

func (a *API) mapSearch(w http.ResponseWriter, r *http.Request) {
	searchValue := requiredMapQuery(r, "searchVal", 200)
	if searchValue == "" {
		writeError(w, http.StatusBadRequest, "searchVal is required and must be within the supported length")
		return
	}
	page := boundedInt(r.URL.Query().Get("pageNum"), 1, 1, 20)
	query := url.Values{
		"searchVal":      []string{searchValue},
		"returnGeom":     []string{"Y"},
		"getAddrDetails": []string{"Y"},
		"pageNum":        []string{strconv.Itoa(page)},
	}
	a.proxyMapJSON(w, r, "/api/common/elastic/search", query)
}

func (a *API) mapReverseGeocode(w http.ResponseWriter, r *http.Request) {
	latitude, longitude, ok := mapCoordinates(w, r)
	if !ok {
		return
	}
	buffer := boundedInt(r.URL.Query().Get("buffer"), 40, 0, 500)
	addressType := strings.TrimSpace(r.URL.Query().Get("addressType"))
	if addressType == "" {
		addressType = "All"
	}
	if addressType != "All" && addressType != "HDB" {
		writeError(w, http.StatusBadRequest, "addressType must be All or HDB")
		return
	}
	query := url.Values{
		"location":    []string{formatCoordinates(latitude, longitude)},
		"buffer":      []string{strconv.Itoa(buffer)},
		"addressType": []string{addressType},
	}
	a.proxyMapJSON(w, r, "/api/public/revgeocode", query)
}

func (a *API) mapRoute(w http.ResponseWriter, r *http.Request) {
	start := requiredMapQuery(r, "start", 80)
	end := requiredMapQuery(r, "end", 80)
	if start == "" || end == "" || !validCoordinatePair(start) || !validCoordinatePair(end) {
		writeError(w, http.StatusBadRequest, "start and end must be valid Singapore latitude,longitude pairs")
		return
	}
	routeType := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("routeType")))
	if routeType != "walk" && routeType != "drive" && routeType != "pt" && routeType != "cycle" {
		writeError(w, http.StatusBadRequest, "routeType must be walk, drive, pt, or cycle")
		return
	}
	a.proxyMapJSON(w, r, "/api/public/routingsvc/route", url.Values{
		"start":     []string{start},
		"end":       []string{end},
		"routeType": []string{routeType},
	})
}

func (a *API) mapBarrierFreeRoute(w http.ResponseWriter, r *http.Request) {
	start := requiredMapQuery(r, "start", 80)
	end := requiredMapQuery(r, "end", 80)
	if start == "" || end == "" || !validCoordinatePair(start) || !validCoordinatePair(end) {
		writeError(w, http.StatusBadRequest, "start and end must be valid Singapore latitude,longitude pairs")
		return
	}
	a.proxyMapJSON(w, r, "/api/bfa/routingsvc/route", url.Values{
		"start": []string{start},
		"end":   []string{end},
	})
}

func (a *API) mapNearby(w http.ResponseWriter, r *http.Request) {
	latitude, longitude, ok := mapCoordinates(w, r)
	if !ok {
		return
	}
	kind := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("type")))
	path := ""
	switch kind {
	case "mrt":
		path = "/api/public/nearbysvc/getNearestMrtStops"
	case "bus":
		path = "/api/public/nearbysvc/getNearestBusStops"
	default:
		writeError(w, http.StatusBadRequest, "type must be mrt or bus")
		return
	}
	radius := boundedInt(r.URL.Query().Get("radius_in_meters"), 2000, 1, 5000)
	a.proxyMapJSON(w, r, path, url.Values{
		"latitude":         []string{strconv.FormatFloat(latitude, 'f', 7, 64)},
		"longitude":        []string{strconv.FormatFloat(longitude, 'f', 7, 64)},
		"radius_in_meters": []string{strconv.Itoa(radius)},
	})
}

func (a *API) mapCoordinates(w http.ResponseWriter, r *http.Request) {
	from := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("from")))
	allowed := map[string]string{
		"4326to3857": "/api/common/convert/4326to3857",
		"4326to3414": "/api/common/convert/4326to3414",
		"3414to3857": "/api/common/convert/3414to3857",
		"3414to4326": "/api/common/convert/3414to4326",
		"3857to3414": "/api/common/convert/3857to3414",
		"3857to4326": "/api/common/convert/3857to4326",
	}
	path, ok := allowed[from]
	if !ok {
		writeError(w, http.StatusBadRequest, "from must be one of the supported OneMap coordinate conversions")
		return
	}
	query := url.Values{}
	if strings.HasPrefix(from, "4326") {
		latitude := requiredMapQuery(r, "latitude", 40)
		longitude := requiredMapQuery(r, "longitude", 40)
		if latitude == "" || longitude == "" || !validCoordinatePair(latitude+","+longitude) {
			writeError(w, http.StatusBadRequest, "latitude and longitude must be valid Singapore coordinates")
			return
		}
		query.Set("latitude", latitude)
		query.Set("longitude", longitude)
	} else {
		x := requiredMapQuery(r, "X", 40)
		y := requiredMapQuery(r, "Y", 40)
		if _, err := strconv.ParseFloat(x, 64); err != nil {
			writeError(w, http.StatusBadRequest, "X must be a number")
			return
		}
		if _, err := strconv.ParseFloat(y, 64); err != nil {
			writeError(w, http.StatusBadRequest, "Y must be a number")
			return
		}
		query.Set("X", x)
		query.Set("Y", y)
	}
	a.proxyMapJSON(w, r, path, query)
}

func (a *API) mapThemes(w http.ResponseWriter, r *http.Request) {
	operation := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("operation")))
	path := ""
	query := url.Values{}
	switch operation {
	case "all":
		path = "/api/public/themesvc/getAllThemesInfo"
		query.Set("moreInfo", boundedChoice(r.URL.Query().Get("moreInfo"), "N", "Y", "N"))
	case "info":
		path = "/api/public/themesvc/getThemeInfo"
		queryName := requiredMapQuery(r, "queryName", 120)
		if queryName == "" {
			writeError(w, http.StatusBadRequest, "queryName is required and must be within the supported length")
			return
		}
		query.Set("queryName", queryName)
	case "retrieve":
		path = "/api/public/themesvc/retrieveTheme"
		queryName := requiredMapQuery(r, "queryName", 120)
		if queryName == "" {
			writeError(w, http.StatusBadRequest, "queryName is required and must be within the supported length")
			return
		}
		query.Set("queryName", queryName)
		if extents := strings.TrimSpace(r.URL.Query().Get("extents")); extents != "" {
			if len(extents) > 120 || !validExtent(extents) {
				writeError(w, http.StatusBadRequest, "extents must be a valid latitude,longitude bounding box")
				return
			}
			query.Set("extents", extents)
		}
	case "status":
		path = "/api/public/themesvc/checkThemeStatus"
		queryName := requiredMapQuery(r, "queryName", 120)
		dateTime := requiredMapQuery(r, "dateTime", 40)
		if queryName == "" || dateTime == "" {
			writeError(w, http.StatusBadRequest, "queryName and dateTime are required")
			return
		}
		query.Set("queryName", queryName)
		query.Set("dateTime", dateTime)
	default:
		writeError(w, http.StatusBadRequest, "operation must be all, info, retrieve, or status")
		return
	}
	a.proxyMapJSON(w, r, path, query)
}

func (a *API) mapPlanningAreas(w http.ResponseWriter, r *http.Request) {
	query := url.Values{}
	if year := strings.TrimSpace(r.URL.Query().Get("year")); year != "" {
		parsed, err := strconv.Atoi(year)
		if err != nil || parsed < 1998 || parsed > 2100 {
			writeError(w, http.StatusBadRequest, "year must be a valid planning area year")
			return
		}
		query.Set("year", year)
	}
	a.proxyMapJSON(w, r, "/api/public/popapi/getPlanningareaNames", query)
}

func (a *API) mapStatic(w http.ResponseWriter, r *http.Request) {
	layer := boundedChoice(r.URL.Query().Get("layerchosen"), "default", "default", "original", "grey", "night", "landlot")
	zoom := boundedInt(r.URL.Query().Get("zoom"), 14, 11, 19)
	width := boundedInt(r.URL.Query().Get("width"), 512, 128, 512)
	height := boundedInt(r.URL.Query().Get("height"), 512, 128, 512)
	query := url.Values{
		"layerchosen": []string{layer},
		"zoom":        []string{strconv.Itoa(zoom)},
		"width":       []string{strconv.Itoa(width)},
		"height":      []string{strconv.Itoa(height)},
	}
	for _, key := range []string{"latitude", "longitude", "postal", "points", "lines", "polygons", "color", "weight", "fillColor", "fillOpacity"} {
		if value := strings.TrimSpace(r.URL.Query().Get(key)); value != "" && len(value) <= 20000 {
			query.Set(key, value)
		}
	}
	if query.Get("postal") == "" && (query.Get("latitude") == "" || query.Get("longitude") == "") {
		writeError(w, http.StatusBadRequest, "static map requires postal or latitude and longitude")
		return
	}
	if query.Get("latitude") != "" && query.Get("longitude") != "" && !validCoordinatePair(query.Get("latitude")+","+query.Get("longitude")) {
		writeError(w, http.StatusBadRequest, "latitude and longitude must be valid Singapore coordinates")
		return
	}
	response, err := a.oneMap.Image(r.Context(), "/api/staticmap/getStaticImage", query)
	if err != nil {
		writeMapError(w, r, err)
		return
	}
	defer response.Body.Close()
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Cache-Control", "public, max-age=3600, stale-while-revalidate=86400")
	_, _ = io.Copy(w, response.Body)
}

func (a *API) proxyMapJSON(w http.ResponseWriter, r *http.Request, path string, query url.Values) {
	if a.oneMap == nil {
		writeError(w, http.StatusServiceUnavailable, "OneMap is not configured")
		return
	}
	payload, err := a.oneMap.JSON(r.Context(), path, query)
	if err != nil {
		writeMapError(w, r, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, payload)
}

func writeMapError(w http.ResponseWriter, r *http.Request, err error) {
	status := onemap.ErrorStatus(err)
	if status < 400 || status > 599 {
		status = http.StatusBadGateway
	}
	httpError := "The OneMap service could not complete the request"
	if message := onemap.ErrorMessage(err); message != "" {
		httpError = message
	}
	writeError(w, status, httpError)
}

func requiredMapQuery(r *http.Request, name string, maxLength int) string {
	value := strings.TrimSpace(r.URL.Query().Get(name))
	if value == "" || len(value) > maxLength {
		return ""
	}
	return value
}

func mapCoordinates(w http.ResponseWriter, r *http.Request) (float64, float64, bool) {
	latitude, err := strconv.ParseFloat(strings.TrimSpace(r.URL.Query().Get("latitude")), 64)
	if err != nil || latitude < 1.1 || latitude > 1.5 {
		writeError(w, http.StatusBadRequest, "latitude must be a valid Singapore coordinate")
		return 0, 0, false
	}
	longitude, err := strconv.ParseFloat(strings.TrimSpace(r.URL.Query().Get("longitude")), 64)
	if err != nil || longitude < 103.5 || longitude > 104.2 {
		writeError(w, http.StatusBadRequest, "longitude must be a valid Singapore coordinate")
		return 0, 0, false
	}
	return latitude, longitude, true
}

func formatCoordinates(latitude, longitude float64) string {
	return strconv.FormatFloat(latitude, 'f', 7, 64) + "," + strconv.FormatFloat(longitude, 'f', 7, 64)
}

func validCoordinatePair(value string) bool {
	parts := strings.Split(value, ",")
	if len(parts) != 2 {
		return false
	}
	latitude, latitudeErr := strconv.ParseFloat(strings.TrimSpace(parts[0]), 64)
	longitude, longitudeErr := strconv.ParseFloat(strings.TrimSpace(parts[1]), 64)
	return latitudeErr == nil && longitudeErr == nil && latitude >= 1.1 && latitude <= 1.5 && longitude >= 103.5 && longitude <= 104.2
}

func validExtent(value string) bool {
	parts := strings.Split(value, ",")
	if len(parts) != 4 {
		return false
	}
	for index, part := range parts {
		coordinate, err := strconv.ParseFloat(strings.TrimSpace(part), 64)
		if err != nil || (index%2 == 0 && (coordinate < 1.1 || coordinate > 1.5)) || (index%2 == 1 && (coordinate < 103.5 || coordinate > 104.2)) {
			return false
		}
	}
	return true
}

func boundedChoice(value, fallback string, allowed ...string) string {
	value = strings.TrimSpace(value)
	if value == "" {
		return fallback
	}
	for _, candidate := range allowed {
		if value == candidate {
			return value
		}
	}
	return fallback
}
