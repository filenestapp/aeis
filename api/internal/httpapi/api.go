package httpapi

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/example/sg-school-db/api/internal/auth"
	"github.com/example/sg-school-db/api/internal/family"
	"github.com/example/sg-school-db/api/internal/onemap"
	"github.com/example/sg-school-db/api/internal/rag"
	"github.com/example/sg-school-db/api/internal/student"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type API struct {
	db                    *pgxpool.Pool
	ragDB                 *pgxpool.Pool
	family                *family.Service
	oneMap                *onemap.Client
	rubricEvaluator       rubricEvaluator
	rag                   *rag.Service
	questionBankAssetRoot string
}

type School struct {
	ID                  int64          `json:"id"`
	Slug                string         `json:"slug"`
	Name                string         `json:"name"`
	Level               string         `json:"level"`
	MOECode             *string        `json:"moeSchoolCode,omitempty"`
	PlanningArea        *string        `json:"planningArea,omitempty"`
	Zone                *string        `json:"zone,omitempty"`
	OwnershipType       *string        `json:"ownershipType,omitempty"`
	Gender              *string        `json:"gender,omitempty"`
	Address             *string        `json:"address,omitempty"`
	PostalCode          *string        `json:"postalCode,omitempty"`
	Website             *string        `json:"website,omitempty"`
	Phone               *string        `json:"phone,omitempty"`
	Email               *string        `json:"email,omitempty"`
	Session             *string        `json:"session,omitempty"`
	SAP                 *bool          `json:"sap,omitempty"`
	Autonomous          *bool          `json:"autonomous,omitempty"`
	Gifted              *bool          `json:"gifted,omitempty"`
	IntegratedProgramme *bool          `json:"integratedProgramme,omitempty"`
	Latitude            *float64       `json:"latitude,omitempty"`
	Longitude           *float64       `json:"longitude,omitempty"`
	DistanceMeters      *float64       `json:"distanceMeters,omitempty"`
	Extra               any            `json:"extra,omitempty"`
	CutoffSummary       *CutoffSummary `json:"cutoffSummary,omitempty"`
}

func profileAliasID(extra any) int64 {
	var value any = extra
	if raw, ok := extra.([]byte); ok {
		var decoded map[string]any
		if json.Unmarshal(raw, &decoded) == nil {
			value = decoded
		}
	}
	object, ok := value.(map[string]any)
	if !ok {
		return 0
	}
	alias, ok := object["profileAliasOf"]
	if !ok {
		return 0
	}
	switch number := alias.(type) {
	case float64:
		return int64(number)
	case int64:
		return number
	case int:
		return int64(number)
	case json.Number:
		value, err := number.Int64()
		if err == nil {
			return value
		}
	}
	return 0
}

type Cutoff struct {
	AcademicYear string   `json:"academicYear"`
	Stage        string   `json:"stage"`
	Programme    string   `json:"programme"`
	Stream       string   `json:"stream"`
	Affiliation  string   `json:"affiliation"`
	ScoreSystem  string   `json:"scoreSystem"`
	ScoreLow     *float64 `json:"scoreLow,omitempty"`
	ScoreHigh    *float64 `json:"scoreHigh,omitempty"`
	GradeProfile *string  `json:"gradeProfile,omitempty"`
	GPA          *float64 `json:"gpa,omitempty"`
	Intake       *int     `json:"intake,omitempty"`
	RawValue     *string  `json:"rawValue,omitempty"`
}

type P1Record struct {
	Year         int     `json:"year"`
	Phase        string  `json:"phase"`
	Vacancy      *int    `json:"vacancy,omitempty"`
	Applicants   *int    `json:"applicants,omitempty"`
	TakenUp      *int    `json:"takenUp,omitempty"`
	TotalVacancy *int    `json:"totalVacancy,omitempty"`
	BallotDetail *string `json:"ballotDetail,omitempty"`
}

type P1SchoolRecord struct {
	SchoolID     int64   `json:"schoolId"`
	SchoolSlug   string  `json:"schoolSlug"`
	SchoolName   string  `json:"schoolName"`
	PlanningArea *string `json:"planningArea,omitempty"`
	Year         int     `json:"year"`
	Phase        string  `json:"phase"`
	Vacancy      *int    `json:"vacancy,omitempty"`
	Applicants   *int    `json:"applicants,omitempty"`
	TakenUp      *int    `json:"takenUp,omitempty"`
	TotalVacancy *int    `json:"totalVacancy,omitempty"`
	BallotDetail *string `json:"ballotDetail,omitempty"`
}

type P1ParentVolunteer struct {
	SchoolID     int64  `json:"schoolId"`
	SchoolSlug   string `json:"schoolSlug"`
	SchoolName   string `json:"schoolName"`
	Area         string `json:"area"`
	Details      string `json:"details"`
	ServiceHours *int   `json:"serviceHours,omitempty"`
}

type PSLECutoffRecord struct {
	SchoolID     int64    `json:"schoolId"`
	SchoolSlug   string   `json:"schoolSlug"`
	SchoolName   string   `json:"schoolName"`
	PlanningArea *string  `json:"planningArea,omitempty"`
	Year         string   `json:"year"`
	Stream       string   `json:"stream"`
	Affiliation  string   `json:"affiliation"`
	ScoreSystem  string   `json:"scoreSystem"`
	ScoreLow     *float64 `json:"scoreLow,omitempty"`
	ScoreHigh    *float64 `json:"scoreHigh,omitempty"`
	RawValue     *string  `json:"rawValue,omitempty"`
}

type InstitutionStatistic struct {
	AcademicYear int    `json:"academicYear"`
	Metric       string `json:"metric"`
	Sex          string `json:"sex"`
	Value        *int   `json:"value,omitempty"`
}

type CCAOutcome struct {
	Year     int    `json:"year"`
	Category string `json:"category"`
	Activity string `json:"activity"`
	Award    string `json:"award"`
	Gender   string `json:"gender"`
	Region   string `json:"region"`
	Division string `json:"division"`
}

type CCARanking struct {
	RankingYear     int     `json:"rankingYear"`
	Level           string  `json:"level"`
	Category        string  `json:"category"`
	Rank            int     `json:"rank"`
	MethodologyNote *string `json:"methodologyNote,omitempty"`
}

type CurrentCCA struct {
	DataYear       int    `json:"dataYear"`
	SchoolSection  string `json:"schoolSection"`
	Grouping       string `json:"grouping"`
	GenericName    string `json:"genericName"`
	CustomizedName string `json:"customizedName"`
}

type SchoolProgramme struct {
	DataYear int    `json:"dataYear"`
	Category string `json:"category"`
	Domain   string `json:"domain"`
	Title    string `json:"title"`
}

// PerformanceInsight is an aggregated school-level PSLE indicator. It never
// contains an individual student's result or a parent-submitted review.
type PerformanceInsight struct {
	PerformanceYear int      `json:"performanceYear"`
	ScoreMin        *float64 `json:"scoreMin,omitempty"`
	ScoreMax        *float64 `json:"scoreMax,omitempty"`
	StudentsInRange *int     `json:"studentsInRange,omitempty"`
	CohortSize      *int     `json:"cohortSize,omitempty"`
	Percentage      *float64 `json:"percentage,omitempty"`
	Top10AvgAL      *float64 `json:"top10AvgAl,omitempty"`
}

// NSGEvent is an event where the school was identified in an official NSG
// attachment. It deliberately does not imply a medal, placing, or ranking.
type NSGEvent struct {
	Title            string `json:"title"`
	Sport            string `json:"sport"`
	EventYear        *int   `json:"eventYear,omitempty"`
	EventDate        string `json:"eventDate"`
	Council          string `json:"council"`
	RelatedDocuments int    `json:"relatedDocuments"`
}

type ContentDocument struct {
	ID                int64     `json:"id"`
	Kind              string    `json:"kind"`
	Title             string    `json:"title"`
	Summary           *string   `json:"summary,omitempty"`
	Body              string    `json:"body"`
	PublishedAt       time.Time `json:"publishedAt"`
	Topics            []string  `json:"topics"`
	Locale            string    `json:"locale"`
	TranslationStatus string    `json:"translationStatus"`
}

type CalendarEvent struct {
	ID              int64    `json:"id"`
	Title           string   `json:"title"`
	Description     *string  `json:"description,omitempty"`
	EventStart      string   `json:"eventStart"`
	EventEnd        *string  `json:"eventEnd,omitempty"`
	Category        *string  `json:"category,omitempty"`
	Tags            []string `json:"tags"`
	EducationLevels []string `json:"educationLevels"`
}

func New(db *pgxpool.Pool) http.Handler {
	return NewWithOptions(db, Options{})
}

type Options struct {
	Auth                  *auth.Service
	Family                *family.Service
	Student               *student.Service
	OneMap                *onemap.Client
	QuestionBankAssetRoot string
	RAG                   *rag.Service
	RAGDB                 *pgxpool.Pool
	// AllowedOrigins lists browser origins that may send state-changing
	// requests directly to the API. Any other Origin is rejected.
	AllowedOrigins []string
	// PublicAIRateLimit and PublicPlanRateLimit limit the anonymous AI
	// endpoints; zero fields fall back to the defaults.
	PublicAIRateLimit   RateLimitConfig
	PublicPlanRateLimit RateLimitConfig
}

func NewWithOptions(db *pgxpool.Pool, options Options) http.Handler {
	assetRoot := strings.TrimSpace(options.QuestionBankAssetRoot)
	if assetRoot == "" {
		assetRoot = strings.TrimSpace(os.Getenv("QUESTION_BANK_ASSET_ROOT"))
	}
	if assetRoot == "" {
		assetRoot = "data/derived/question-bank/assets"
	}
	ragService := options.RAG
	if ragService == nil {
		ragService = rag.NewService(rag.ConfigFromEnvironment())
	}
	api := &API{db: db, ragDB: options.RAGDB, family: options.Family, oneMap: options.OneMap, rubricEvaluator: newConfiguredRubricEvaluator(), rag: ragService, questionBankAssetRoot: assetRoot}
	aiLimiter := newPublicRateLimiter(options.PublicAIRateLimit.normalized(DefaultPublicAIRateLimit()))
	planLimiter := newPublicRateLimiter(options.PublicPlanRateLimit.normalized(DefaultPublicPlanRateLimit()))
	router := chi.NewRouter()
	router.Use(middleware.RequestID, middleware.RealIP, middleware.Recoverer, apiHeaders, rejectCrossSiteWrites(options.AllowedOrigins))
	router.With(privateNoStore).Get("/healthz", api.health)
	router.Route("/api/v1", func(r chi.Router) {
		r.Group(func(r chi.Router) {
			r.Use(publicCache)
			r.Get("/schools", api.listSchools)
			r.Get("/schools/{slug}", api.getSchool)
			r.Get("/p1-registration", api.listP1Registration)
			r.Get("/p1-registration-windows", api.getP1RegistrationWindows)
			r.Get("/p1-parent-volunteers", api.listP1ParentVolunteers)
			r.Get("/psle-cutoffs", api.listPSLECutoffs)
			r.Get("/content", api.listContent)
			r.Get("/content/{id}", api.getContent)
			r.Get("/syllabuses", api.listSyllabuses)
			r.Get("/syllabuses/{id}", api.getSyllabus)
			r.Get("/calendar", api.listCalendar)
			r.Get("/stats", api.stats)
		})
		r.With(privateNoStore, aiLimiter.middleware).Post("/ai/answers", api.answerPublicQuestion)
		r.Group(func(r chi.Router) {
			r.Use(privateNoStore)
			if options.Auth != nil {
				r.With(options.Auth.RequireSession).Get("/question-bank", api.listQuestionBank)
				r.With(options.Auth.RequireSession).Get("/question-bank/items/{itemId}/assets/{assetIndex}", api.serveQuestionBankAsset)
			}
			r.Get("/schools/nearby", api.listNearbySchools)
			r.Get("/maps/search", api.mapSearch)
			r.Get("/maps/reverse-geocode", api.mapReverseGeocode)
			r.Get("/maps/route", api.mapRoute)
			r.Get("/maps/barrier-free-route", api.mapBarrierFreeRoute)
			r.Get("/maps/nearby", api.mapNearby)
			r.Get("/maps/coordinates", api.mapCoordinates)
			r.Get("/maps/themes", api.mapThemes)
			r.Get("/maps/planning-areas", api.mapPlanningAreas)
			r.Get("/maps/static", api.mapStatic)
			r.With(planLimiter.middleware).Post("/ai/psle-plan", api.createPSLEPlan)
			if options.Auth != nil {
				options.Auth.RegisterRoutes(r)
				if options.Family != nil {
					options.Family.RegisterRoutes(r, options.Auth)
				}
				if options.Student != nil {
					options.Student.RegisterRoutes(r, options.Auth)
				}
				if options.Family != nil {
					api.registerPlanningRoutes(r, options.Auth)
					api.registerComparisonRoutes(r, options.Auth)
					api.registerSchoolFollowRoutes(r, options.Auth)
					api.registerGrowthRoutes(r, options.Auth)
					api.registerLearningRoutes(r, options.Auth)
					registerWrongAnswerRoutes(r, api, options.Auth)
					api.registerGradingRoutes(r, options.Auth)
				}
			}
		})
	})
	return router
}

func apiHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		if requestID := middleware.GetReqID(r.Context()); requestID != "" {
			w.Header().Set("X-Request-ID", requestID)
		}
		next.ServeHTTP(w, r)
	})
}

func publicCache(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "public, max-age=60, stale-while-revalidate=300")
		next.ServeHTTP(w, r)
	})
}

func privateNoStore(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		w.Header().Set("Pragma", "no-cache")
		next.ServeHTTP(w, r)
	})
}

func (a *API) health(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	if err := a.db.Ping(ctx); err != nil {
		writeError(w, http.StatusServiceUnavailable, "database unavailable")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"status": "ok", "time": time.Now().UTC()})
}

// directoryFilter keeps the public directory to one row per real school:
// profile aliases and "↳ Affiliated" rows already roll their records into the
// main school, and school-level rows without an MOE profile or any admission
// history are leftovers from other sources (competition teams, merged-school
// labels). With no stage or search, private and training centres are left out
// so the default list is MOE schools; picking "private" or searching by name
// still finds them. A search also matches the planning area, source aliases and hidden alias
// rows ("ACS (BR)"), returning the main school. $1 is the level, $2 the
// search text.
const directoryFilter = `NOT COALESCE(p.extra_json ? 'profileAliasOf', false)
		  AND i.canonical_name NOT LIKE '%↳%'
		  AND (i.level NOT IN ('primary', 'secondary', 'jc', 'mixed')
		       OR p.ownership_type IS NOT NULL
		       OR EXISTS (SELECT 1 FROM admission_cutoffs c WHERE c.institution_id = i.id)
		       OR EXISTS (SELECT 1 FROM p1_registration r WHERE r.institution_id = i.id))
		  AND (i.level = $1 OR ($1 = '' AND ($2 <> '' OR i.level <> 'private')))
		  AND ($2 = '' OR i.canonical_name ILIKE '%' || $2 || '%' OR similarity(i.canonical_name, $2) > 0.25
		       OR p.planning_area ILIKE '%' || $2 || '%'
		       OR EXISTS (SELECT 1 FROM institution_aliases a
		                  WHERE a.institution_id = i.id AND a.alias ILIKE '%' || $2 || '%')
		       OR EXISTS (SELECT 1 FROM institutions ai
		                  JOIN institution_profiles ap ON ap.institution_id = ai.id
		                  WHERE ap.extra_json->>'profileAliasOf' = i.id::text
		                    AND ai.canonical_name ILIKE '%' || $2 || '%'))`

func (a *API) listSchools(w http.ResponseWriter, r *http.Request) {
	limit := boundedInt(r.URL.Query().Get("limit"), 24, 1, 100)
	offset := boundedInt(r.URL.Query().Get("offset"), 0, 0, 100000)
	level := strings.TrimSpace(r.URL.Query().Get("level"))
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	var total int
	err := a.db.QueryRow(r.Context(), `
		SELECT count(*) FROM institutions i
		LEFT JOIN institution_profiles p ON p.institution_id = i.id
		WHERE `+directoryFilter, level, query).Scan(&total)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "count schools")
		return
	}

	rows, err := a.db.Query(r.Context(), `
		SELECT i.id, i.slug, i.canonical_name, i.level, i.moe_school_code,
		       p.planning_area, p.zone, p.ownership_type, p.gender, p.address,
		       p.postal_code, p.website, p.latitude, p.longitude,
		       COALESCE((p.extra_json->>'profileAliasOf')::bigint, 0)
		FROM institutions i
		LEFT JOIN institution_profiles p ON p.institution_id = i.id
		WHERE `+directoryFilter+`
		ORDER BY CASE WHEN $2 = '' THEN 0 ELSE similarity(i.canonical_name, $2) END DESC,
		         i.canonical_name
		LIMIT $3 OFFSET $4`, level, query, limit, offset)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query schools")
		return
	}
	defer rows.Close()

	schools := make([]School, 0, limit)
	aliases := make([]int64, 0, limit)
	for rows.Next() {
		var school School
		var aliasID int64
		if err := rows.Scan(&school.ID, &school.Slug, &school.Name, &school.Level, &school.MOECode,
			&school.PlanningArea, &school.Zone, &school.OwnershipType, &school.Gender,
			&school.Address, &school.PostalCode, &school.Website, &school.Latitude, &school.Longitude,
			&aliasID); err != nil {
			writeError(w, http.StatusInternalServerError, "scan schools")
			return
		}
		schools = append(schools, school)
		aliases = append(aliases, aliasID)
	}
	if err := rows.Err(); err != nil {
		writeError(w, http.StatusInternalServerError, "read schools")
		return
	}
	summaries, err := a.cutoffSummaries(r.Context(), schools, aliases)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query cutoff summaries")
		return
	}
	for index := range schools {
		schools[index].CutoffSummary = summaries[schools[index].ID]
	}
	// Last successful run of a school-data collector (exam papers and
	// syllabus collectors refresh learning content, not school records).
	var dataUpdatedAt *string
	if err := a.db.QueryRow(r.Context(), `
		SELECT to_char(max(finished_at) AT TIME ZONE 'Asia/Singapore', 'YYYY-MM-DD')
		FROM crawl_runs
		WHERE status = 'succeeded' AND collector NOT LIKE 'sgexam%' AND collector NOT LIKE '%syllabus%'`).Scan(&dataUpdatedAt); err != nil {
		writeError(w, http.StatusInternalServerError, "query data freshness")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"data": schools,
		"meta": map[string]any{"limit": limit, "offset": offset, "count": len(schools), "total": total, "dataUpdatedAt": dataUpdatedAt},
	})
}

func (a *API) getSchool(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	var school School
	err := a.db.QueryRow(r.Context(), `
		SELECT i.id, i.slug, i.canonical_name, i.level, i.moe_school_code,
		       p.planning_area, p.zone, p.ownership_type, p.gender, p.address,
		       p.postal_code, p.website, p.phone, p.email, p.session, p.sap,
		       p.autonomous, p.gifted, p.integrated_programme, p.latitude, p.longitude,
		       p.extra_json
		FROM institutions i
		LEFT JOIN institution_profiles p ON p.institution_id = i.id
		WHERE i.slug = $1`, slug).Scan(
		&school.ID, &school.Slug, &school.Name, &school.Level, &school.MOECode,
		&school.PlanningArea, &school.Zone, &school.OwnershipType, &school.Gender,
		&school.Address, &school.PostalCode, &school.Website, &school.Phone, &school.Email,
		&school.Session, &school.SAP, &school.Autonomous, &school.Gifted, &school.IntegratedProgramme,
		&school.Latitude, &school.Longitude, &school.Extra,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "school not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query school")
		return
	}
	profileAliasOf := profileAliasID(school.Extra)

	cutoffs, err := a.schoolCutoffs(r, school.ID, profileAliasOf)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query cutoffs")
		return
	}
	school.CutoffSummary = summarizeCutoffs(school.Level, cutoffs)
	p1, err := a.schoolP1(r, school.ID, profileAliasOf)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query P1 records")
		return
	}
	ccaOutcomes, err := a.schoolCCAOutcomes(r, school.ID, profileAliasOf)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query CCA outcomes")
		return
	}
	ccaRankings, err := a.schoolCCARankings(r, school.ID, profileAliasOf)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query CCA rankings")
		return
	}
	subjects, err := a.schoolSubjects(r, school.ID, profileAliasOf)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query subjects")
		return
	}
	currentCCAs, err := a.schoolCurrentCCAs(r, school.ID, profileAliasOf)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query current CCAs")
		return
	}
	programmes, err := a.schoolProgrammes(r, school.ID, profileAliasOf)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query programmes")
		return
	}
	nsgEvents, err := a.schoolNSGEvents(r, school.ID, profileAliasOf)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query NSG events")
		return
	}
	performanceInsights, err := a.schoolPerformanceInsights(r, school.ID, profileAliasOf)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query performance insights")
		return
	}
	institutionStatistics, err := a.schoolInstitutionStatistics(r, school.ID, profileAliasOf)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query institution statistics")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"data": school, "cutoffs": cutoffs, "p1Registration": p1,
		"ccaOutcomes": ccaOutcomes, "ccaRankings": ccaRankings,
		"subjects": subjects, "currentCCAs": currentCCAs, "programmes": programmes,
		"nsgEvents": nsgEvents, "performanceInsights": performanceInsights,
		"institutionStatistics": institutionStatistics,
	})
}

func (a *API) schoolInstitutionStatistics(r *http.Request, institutionID, profileAliasOf int64) ([]InstitutionStatistic, error) {
	rows, err := a.db.Query(r.Context(), `
		SELECT DISTINCT academic_year, metric, sex, value
		FROM institution_statistics
		WHERE institution_id = $1 OR ($2 <> 0 AND institution_id = $2)
		ORDER BY academic_year DESC, metric, sex`, institutionID, profileAliasOf)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []InstitutionStatistic{}
	for rows.Next() {
		var item InstitutionStatistic
		if err := rows.Scan(&item.AcademicYear, &item.Metric, &item.Sex, &item.Value); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (a *API) schoolPerformanceInsights(r *http.Request, institutionID, profileAliasOf int64) ([]PerformanceInsight, error) {
	rows, err := a.db.Query(r.Context(), `
		SELECT DISTINCT ON (performance_year)
		       performance_year, score_min, score_max, students_in_range, cohort_size, percentage, top10_avg_al
		FROM school_performance_insights
		WHERE institution_id = $1 OR ($2 <> 0 AND institution_id = $2)
		ORDER BY performance_year DESC, id DESC`, institutionID, profileAliasOf)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []PerformanceInsight{}
	for rows.Next() {
		var item PerformanceInsight
		if err := rows.Scan(&item.PerformanceYear, &item.ScoreMin, &item.ScoreMax, &item.StudentsInRange,
			&item.CohortSize, &item.Percentage, &item.Top10AvgAL); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (a *API) schoolCutoffs(r *http.Request, institutionID, profileAliasOf int64) ([]Cutoff, error) {
	rows, err := a.db.Query(r.Context(), `
		SELECT DISTINCT c.academic_year, c.stage, c.programme, c.stream, c.affiliation, c.score_system,
		       c.score_low, c.score_high, c.grade_profile, c.gpa, c.intake, c.raw_value
		FROM admission_cutoffs c
		WHERE c.institution_id = $1 OR ($2 <> 0 AND c.institution_id = $2)
		ORDER BY c.academic_year DESC, c.programme, c.stream`, institutionID, profileAliasOf)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []Cutoff{}
	for rows.Next() {
		var item Cutoff
		if err := rows.Scan(&item.AcademicYear, &item.Stage, &item.Programme, &item.Stream,
			&item.Affiliation, &item.ScoreSystem, &item.ScoreLow, &item.ScoreHigh,
			&item.GradeProfile, &item.GPA, &item.Intake, &item.RawValue); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (a *API) schoolP1(r *http.Request, institutionID, profileAliasOf int64) ([]P1Record, error) {
	rows, err := a.db.Query(r.Context(), `
		WITH latest AS (
			SELECT DISTINCT ON (p.year, p.phase)
			       p.institution_id, p.year, p.phase, p.vacancy, p.applicants,
			       p.taken_up, p.total_vacancy, p.ballot_detail
			FROM p1_registration p
			JOIN raw_documents d ON d.id = p.source_document_id
			JOIN crawl_runs cr ON cr.id = d.run_id
			JOIN sources src ON src.id = cr.source_id
			WHERE (p.institution_id = $1 OR ($2 <> 0 AND p.institution_id = $2))
			  AND src.slug = 'sgschooling'
			ORDER BY p.year, p.phase,
			         CASE WHEN p.institution_id = $1 THEN 0 ELSE 1 END,
			         d.retrieved_at DESC, p.id DESC
		)
		SELECT year, phase, vacancy, applicants, taken_up, total_vacancy, ballot_detail
		FROM latest
		ORDER BY year DESC, phase`, institutionID, profileAliasOf)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []P1Record{}
	for rows.Next() {
		var item P1Record
		if err := rows.Scan(&item.Year, &item.Phase, &item.Vacancy, &item.Applicants,
			&item.TakenUp, &item.TotalVacancy, &item.BallotDetail); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (a *API) listP1Registration(w http.ResponseWriter, r *http.Request) {
	currentYear := time.Now().Year()
	fromYear := boundedInt(r.URL.Query().Get("fromYear"), currentYear-2, 2000, 2100)
	toYear := boundedInt(r.URL.Query().Get("toYear"), currentYear, 2000, 2100)
	if fromYear > toYear {
		fromYear, toYear = toYear, fromYear
	}
	phase := strings.TrimSpace(r.URL.Query().Get("phase"))
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	limit := boundedInt(r.URL.Query().Get("limit"), 500, 1, 5000)
	offset := boundedInt(r.URL.Query().Get("offset"), 0, 0, 100000)

	const latestCTE = `
		WITH latest AS (
			SELECT DISTINCT ON (p.institution_id, p.year, p.phase)
			       p.institution_id, p.year, p.phase, p.vacancy, p.applicants,
			       p.taken_up, p.total_vacancy, p.ballot_detail
			FROM p1_registration p
			JOIN raw_documents d ON d.id = p.source_document_id
			JOIN crawl_runs cr ON cr.id = d.run_id
			JOIN sources src ON src.id = cr.source_id
			WHERE src.slug = 'sgschooling'
			  AND p.year BETWEEN $1 AND $2
			ORDER BY p.institution_id, p.year, p.phase, d.retrieved_at DESC, p.id DESC
		)
	`
	var total int
	if err := a.db.QueryRow(r.Context(), latestCTE+`
		SELECT count(*)
		FROM latest p
		JOIN institutions i ON i.id = p.institution_id
		WHERE i.level = 'primary'
		  AND ($3 = '' OR p.phase = $3)
		  AND ($4 = '' OR i.canonical_name ILIKE '%' || $4 || '%' OR similarity(i.canonical_name, $4) > 0.25)`, fromYear, toYear, phase, query).Scan(&total); err != nil {
		writeError(w, http.StatusInternalServerError, "count P1 registration")
		return
	}

	rows, err := a.db.Query(r.Context(), latestCTE+`
		SELECT i.id, i.slug, i.canonical_name, profile.planning_area,
		       p.year, p.phase, p.vacancy, p.applicants, p.taken_up,
		       p.total_vacancy, p.ballot_detail
		FROM latest p
		JOIN institutions i ON i.id = p.institution_id
		LEFT JOIN institution_profiles profile ON profile.institution_id = i.id
		WHERE i.level = 'primary'
		  AND ($3 = '' OR p.phase = $3)
		  AND ($4 = '' OR i.canonical_name ILIKE '%' || $4 || '%' OR similarity(i.canonical_name, $4) > 0.25)
		ORDER BY p.year DESC, i.canonical_name, CASE p.phase
			WHEN '1' THEN 1 WHEN '2A' THEN 2 WHEN '2A(1)' THEN 2 WHEN '2A(2)' THEN 2
			WHEN '2B' THEN 3 WHEN '2C' THEN 4 WHEN '2C(S)' THEN 5 WHEN '3' THEN 6 ELSE 7 END
		LIMIT $5 OFFSET $6`, fromYear, toYear, phase, query, limit, offset)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query P1 registration")
		return
	}
	defer rows.Close()

	items := make([]P1SchoolRecord, 0, limit)
	for rows.Next() {
		var item P1SchoolRecord
		if err := rows.Scan(&item.SchoolID, &item.SchoolSlug, &item.SchoolName, &item.PlanningArea,
			&item.Year, &item.Phase, &item.Vacancy, &item.Applicants, &item.TakenUp,
			&item.TotalVacancy, &item.BallotDetail); err != nil {
			writeError(w, http.StatusInternalServerError, "scan P1 registration")
			return
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		writeError(w, http.StatusInternalServerError, "iterate P1 registration")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"data": items,
		"meta": map[string]any{"fromYear": fromYear, "toYear": toYear, "phase": phase, "limit": limit, "offset": offset, "count": len(items), "total": total},
	})
}

func (a *API) listP1ParentVolunteers(w http.ResponseWriter, r *http.Request) {
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	area := strings.TrimSpace(r.URL.Query().Get("area"))
	limit := boundedInt(r.URL.Query().Get("limit"), 100, 1, 500)
	offset := boundedInt(r.URL.Query().Get("offset"), 0, 0, 100000)

	const latestCTE = `
		WITH latest AS (
			SELECT DISTINCT ON (pv.institution_id)
			       pv.institution_id, pv.area, pv.details, pv.service_hours
			FROM p1_parent_volunteers pv
			JOIN raw_documents d ON d.id = pv.source_document_id
			JOIN crawl_runs cr ON cr.id = d.run_id
			JOIN sources src ON src.id = cr.source_id
			WHERE src.slug = 'sgschooling'
			ORDER BY pv.institution_id, d.retrieved_at DESC, pv.id DESC
		)
	`

	var total int
	if err := a.db.QueryRow(r.Context(), latestCTE+`
		SELECT count(*)
		FROM latest pv
		JOIN institutions i ON i.id = pv.institution_id
		WHERE i.level = 'primary'
		  AND ($1 = '' OR i.canonical_name ILIKE '%' || $1 || '%' OR pv.area ILIKE '%' || $1 || '%')
		  AND ($2 = '' OR pv.area = $2)`, query, area).Scan(&total); err != nil {
		writeError(w, http.StatusInternalServerError, "count P1 parent volunteers")
		return
	}

	rows, err := a.db.Query(r.Context(), latestCTE+`
		SELECT i.id, i.slug, i.canonical_name, pv.area, pv.details, pv.service_hours
		FROM latest pv
		JOIN institutions i ON i.id = pv.institution_id
		WHERE i.level = 'primary'
		  AND ($1 = '' OR i.canonical_name ILIKE '%' || $1 || '%' OR pv.area ILIKE '%' || $1 || '%')
		  AND ($2 = '' OR pv.area = $2)
		ORDER BY pv.area, i.canonical_name
		LIMIT $3 OFFSET $4`, query, area, limit, offset)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query P1 parent volunteers")
		return
	}
	defer rows.Close()

	items := make([]P1ParentVolunteer, 0, limit)
	for rows.Next() {
		var item P1ParentVolunteer
		if err := rows.Scan(&item.SchoolID, &item.SchoolSlug, &item.SchoolName, &item.Area, &item.Details, &item.ServiceHours); err != nil {
			writeError(w, http.StatusInternalServerError, "scan P1 parent volunteers")
			return
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		writeError(w, http.StatusInternalServerError, "iterate P1 parent volunteers")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"data": items,
		"meta": map[string]any{"limit": limit, "offset": offset, "count": len(items), "total": total},
	})
}

func (a *API) listPSLECutoffs(w http.ResponseWriter, r *http.Request) {
	currentYear := time.Now().Year()
	fromYear := boundedInt(r.URL.Query().Get("fromYear"), currentYear-5, 2000, 2100)
	toYear := boundedInt(r.URL.Query().Get("toYear"), currentYear, 2000, 2100)
	if fromYear > toYear {
		fromYear, toYear = toYear, fromYear
	}
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	limit := boundedInt(r.URL.Query().Get("limit"), 500, 1, 5000)
	offset := boundedInt(r.URL.Query().Get("offset"), 0, 0, 100000)

	const latestCTE = `
		WITH latest AS (
			SELECT DISTINCT ON (c.institution_id, c.academic_year, c.stage, c.programme,
			                   c.stream, c.affiliation, c.score_system)
			       c.institution_id, c.academic_year, c.stream, c.affiliation,
			       c.score_system, c.score_low, c.score_high, c.raw_value
			FROM admission_cutoffs c
			JOIN raw_documents d ON d.id = c.source_document_id
			JOIN crawl_runs cr ON cr.id = d.run_id
			JOIN sources src ON src.id = cr.source_id
			WHERE c.stage = 'secondary'
			  AND c.score_system LIKE 'PSLE_AL%'
			  AND c.academic_year ~ '^[0-9]{4}$'
			  AND c.academic_year::int BETWEEN $1 AND $2
			ORDER BY c.institution_id, c.academic_year, c.stage, c.programme,
			         c.stream, c.affiliation, c.score_system,
			         CASE src.slug WHEN 'sgschooling' THEN 1 WHEN 'schoolmatters' THEN 2
			                         WHEN 'sgschoolkaki' THEN 3 ELSE 9 END,
			         d.retrieved_at DESC, c.id DESC
		)
	`

	var total int
	if err := a.db.QueryRow(r.Context(), latestCTE+`
		SELECT count(*)
		FROM latest c
		JOIN institutions i ON i.id = c.institution_id
		WHERE ($3 = '' OR i.canonical_name ILIKE '%' || $3 || '%' OR similarity(i.canonical_name, $3) > 0.25)`, fromYear, toYear, query).Scan(&total); err != nil {
		writeError(w, http.StatusInternalServerError, "count PSLE cutoffs")
		return
	}

	rows, err := a.db.Query(r.Context(), latestCTE+`
		SELECT i.id, i.slug, i.canonical_name, profile.planning_area,
		       c.academic_year, c.stream, c.affiliation, c.score_system,
		       c.score_low, c.score_high, c.raw_value
		FROM latest c
		JOIN institutions i ON i.id = c.institution_id
		LEFT JOIN institution_profiles profile ON profile.institution_id = i.id
		WHERE ($3 = '' OR i.canonical_name ILIKE '%' || $3 || '%' OR similarity(i.canonical_name, $3) > 0.25)
		ORDER BY c.academic_year DESC, i.canonical_name, c.stream, c.affiliation
		LIMIT $4 OFFSET $5`, fromYear, toYear, query, limit, offset)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query PSLE cutoffs")
		return
	}
	defer rows.Close()

	items := make([]PSLECutoffRecord, 0, limit)
	for rows.Next() {
		var item PSLECutoffRecord
		if err := rows.Scan(&item.SchoolID, &item.SchoolSlug, &item.SchoolName, &item.PlanningArea,
			&item.Year, &item.Stream, &item.Affiliation, &item.ScoreSystem,
			&item.ScoreLow, &item.ScoreHigh, &item.RawValue); err != nil {
			writeError(w, http.StatusInternalServerError, "scan PSLE cutoffs")
			return
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		writeError(w, http.StatusInternalServerError, "iterate PSLE cutoffs")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"data": items,
		"meta": map[string]any{"fromYear": fromYear, "toYear": toYear, "limit": limit, "offset": offset, "count": len(items), "total": total},
	})
}

func (a *API) schoolCCAOutcomes(r *http.Request, institutionID, profileAliasOf int64) ([]CCAOutcome, error) {
	rows, err := a.db.Query(r.Context(), `
		SELECT DISTINCT c.year, c.category, c.activity, c.award, c.gender, c.region, c.division
		FROM cca_outcomes c
		WHERE c.institution_id = $1 OR ($2 <> 0 AND c.institution_id = $2)
		ORDER BY c.year DESC, c.category, c.activity, c.award`, institutionID, profileAliasOf)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []CCAOutcome{}
	for rows.Next() {
		var item CCAOutcome
		if err := rows.Scan(&item.Year, &item.Category, &item.Activity, &item.Award, &item.Gender, &item.Region, &item.Division); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (a *API) schoolCCARankings(r *http.Request, institutionID, profileAliasOf int64) ([]CCARanking, error) {
	rows, err := a.db.Query(r.Context(), `
		SELECT DISTINCT c.ranking_year, c.level, c.category, c.rank, c.methodology_note
		FROM cca_rankings c
		WHERE c.institution_id = $1 OR ($2 <> 0 AND c.institution_id = $2)
		ORDER BY c.ranking_year DESC, c.category`, institutionID, profileAliasOf)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []CCARanking{}
	for rows.Next() {
		var item CCARanking
		if err := rows.Scan(&item.RankingYear, &item.Level, &item.Category, &item.Rank, &item.MethodologyNote); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (a *API) schoolSubjects(r *http.Request, institutionID, profileAliasOf int64) ([]string, error) {
	rows, err := a.db.Query(r.Context(), `
		SELECT DISTINCT subject FROM school_subjects
		WHERE institution_id = $1 OR ($2 <> 0 AND institution_id = $2)
		ORDER BY subject`, institutionID, profileAliasOf)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []string{}
	for rows.Next() {
		var item string
		if err := rows.Scan(&item); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (a *API) schoolCurrentCCAs(r *http.Request, institutionID, profileAliasOf int64) ([]CurrentCCA, error) {
	rows, err := a.db.Query(r.Context(), `
		SELECT DISTINCT data_year, school_section, grouping, generic_name, customized_name
		FROM school_current_ccas
		WHERE institution_id = $1 OR ($2 <> 0 AND institution_id = $2)
		ORDER BY school_section, generic_name, grouping, customized_name`, institutionID, profileAliasOf)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []CurrentCCA{}
	for rows.Next() {
		var item CurrentCCA
		if err := rows.Scan(&item.DataYear, &item.SchoolSection, &item.Grouping, &item.GenericName, &item.CustomizedName); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (a *API) schoolProgrammes(r *http.Request, institutionID, profileAliasOf int64) ([]SchoolProgramme, error) {
	rows, err := a.db.Query(r.Context(), `
		SELECT DISTINCT data_year, category, domain, title
		FROM school_programmes
		WHERE institution_id = $1 OR ($2 <> 0 AND institution_id = $2)
		ORDER BY category, title`, institutionID, profileAliasOf)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []SchoolProgramme{}
	for rows.Next() {
		var item SchoolProgramme
		if err := rows.Scan(&item.DataYear, &item.Category, &item.Domain, &item.Title); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (a *API) schoolNSGEvents(r *http.Request, institutionID, profileAliasOf int64) ([]NSGEvent, error) {
	rows, err := a.db.Query(r.Context(), `
		SELECT e.title, COALESCE(e.sport, ''), e.event_year, COALESCE(e.event_date, ''),
		       e.council, count(DISTINCT m.attachment_id)
		FROM nsg_school_mentions m
		JOIN nsg_events e ON e.id = m.event_id
		WHERE m.institution_id = $1 OR ($2 <> 0 AND m.institution_id = $2)
		GROUP BY e.id, e.title, e.sport, e.event_year, e.event_date, e.council
		ORDER BY e.event_year DESC NULLS LAST, e.title`, institutionID, profileAliasOf)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []NSGEvent{}
	for rows.Next() {
		var item NSGEvent
		if err := rows.Scan(&item.Title, &item.Sport, &item.EventYear, &item.EventDate,
			&item.Council, &item.RelatedDocuments); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (a *API) listContent(w http.ResponseWriter, r *http.Request) {
	kind := strings.TrimSpace(r.URL.Query().Get("kind"))
	if kind != "admission" && kind != "news" {
		writeError(w, http.StatusBadRequest, "kind must be admission or news")
		return
	}
	limit := boundedInt(r.URL.Query().Get("limit"), 24, 1, 100)
	offset := boundedInt(r.URL.Query().Get("offset"), 0, 0, 100000)
	locale := ragLocale(r.URL.Query().Get("locale"), r.Header.Get("Accept-Language"))
	var total int
	if err := a.db.QueryRow(r.Context(), `SELECT count(*) FROM knowledge_documents WHERE kind = $1`, kind).Scan(&total); err != nil {
		writeError(w, http.StatusInternalServerError, "count content")
		return
	}
	rows, err := a.db.Query(r.Context(), `
		SELECT k.id, k.kind, COALESCE(t.title, k.title), COALESCE(t.summary, k.summary), COALESCE(t.body_text, k.body_text),
		       COALESCE(k.sitemap_last_modified, k.collected_at),
		       COALESCE((SELECT array_agg(topic.topic ORDER BY topic.topic) FROM knowledge_document_topics topic WHERE topic.document_id = k.id), '{}'),
		       $2, COALESCE(t.status, 'source')
		FROM knowledge_documents k
		LEFT JOIN content_translations t
		  ON t.knowledge_document_id = k.id
		 AND t.locale = $2
		 AND t.source_hash = encode(digest(k.title || E'\n' || COALESCE(k.summary, '') || E'\n' || k.body_text, 'sha256'), 'hex')
		WHERE k.kind = $1
		ORDER BY COALESCE(k.sitemap_last_modified, k.collected_at) DESC, k.id DESC
		LIMIT $3 OFFSET $4`, kind, locale, limit, offset)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query content")
		return
	}
	defer rows.Close()
	items := []ContentDocument{}
	for rows.Next() {
		var item ContentDocument
		if err := rows.Scan(&item.ID, &item.Kind, &item.Title, &item.Summary, &item.Body, &item.PublishedAt, &item.Topics, &item.Locale, &item.TranslationStatus); err != nil {
			writeError(w, http.StatusInternalServerError, "scan content")
			return
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		writeError(w, http.StatusInternalServerError, "iterate content")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"data": items,
		"meta": map[string]int{"limit": limit, "offset": offset, "count": len(items), "total": total},
	})
}

func (a *API) getContent(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id < 1 {
		writeError(w, http.StatusNotFound, "content not found")
		return
	}
	locale := ragLocale(r.URL.Query().Get("locale"), r.Header.Get("Accept-Language"))
	var item ContentDocument
	err = a.db.QueryRow(r.Context(), `
		SELECT k.id, k.kind, COALESCE(t.title, k.title), COALESCE(t.summary, k.summary), COALESCE(t.body_text, k.body_text),
		       COALESCE(k.sitemap_last_modified, k.collected_at),
		       COALESCE((SELECT array_agg(topic.topic ORDER BY topic.topic) FROM knowledge_document_topics topic WHERE topic.document_id = k.id), '{}'),
		       $2, COALESCE(t.status, 'source')
		FROM knowledge_documents k
		LEFT JOIN content_translations t
		  ON t.knowledge_document_id = k.id
		 AND t.locale = $2
		 AND t.source_hash = encode(digest(k.title || E'\n' || COALESCE(k.summary, '') || E'\n' || k.body_text, 'sha256'), 'hex')
		WHERE k.id = $1`, id, locale,
	).Scan(&item.ID, &item.Kind, &item.Title, &item.Summary, &item.Body, &item.PublishedAt, &item.Topics, &item.Locale, &item.TranslationStatus)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "content not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query content")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": item})
}

func (a *API) listCalendar(w http.ResponseWriter, r *http.Request) {
	year := boundedInt(r.URL.Query().Get("year"), time.Now().Year(), 2020, 2030)
	rows, err := a.db.Query(r.Context(), `
		SELECT id, title, description, event_start::text, event_end::text, category, tags, education_levels
		FROM academic_calendar_events
		WHERE EXTRACT(YEAR FROM event_start) = $1
		ORDER BY event_start, title`, year)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query calendar")
		return
	}
	defer rows.Close()
	items := []CalendarEvent{}
	for rows.Next() {
		var item CalendarEvent
		if err := rows.Scan(&item.ID, &item.Title, &item.Description, &item.EventStart, &item.EventEnd,
			&item.Category, &item.Tags, &item.EducationLevels); err != nil {
			writeError(w, http.StatusInternalServerError, "scan calendar")
			return
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		writeError(w, http.StatusInternalServerError, "iterate calendar")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": items, "meta": map[string]int{"year": year, "count": len(items)}})
}

func (a *API) stats(w http.ResponseWriter, r *http.Request) {
	rows, err := a.db.Query(r.Context(), `SELECT level, count(*) FROM institutions GROUP BY level ORDER BY level`)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "query statistics")
		return
	}
	defer rows.Close()
	counts := map[string]int64{}
	for rows.Next() {
		var level string
		var count int64
		if err := rows.Scan(&level, &count); err != nil {
			writeError(w, http.StatusInternalServerError, "scan statistics")
			return
		}
		counts[level] = count
	}
	writeJSON(w, http.StatusOK, map[string]any{"data": counts})
}

func boundedInt(raw string, fallback, min, max int) int {
	if raw == "" {
		return fallback
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < min {
		return fallback
	}
	if value > max {
		return max
	}
	return value
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		fmt.Fprintln(w, `{"error":"encode response"}`)
	}
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
