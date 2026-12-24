package student

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/example/sg-school-db/api/internal/family"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Service struct {
	db     *pgxpool.Pool
	family *family.Service
	now    func() time.Time
	// policyVersion is the privacy policy version a new consent must name.
	policyVersion string
}

type FieldDTO struct {
	Key         string     `json:"key"`
	Status      string     `json:"status"`
	Value       any        `json:"value,omitempty"`
	Source      string     `json:"source"`
	Visibility  string     `json:"visibility"`
	Confidence  string     `json:"confidence"`
	ConfirmedAt *time.Time `json:"confirmedAt,omitempty"`
	Version     int        `json:"version"`
	RecordedAt  time.Time  `json:"recordedAt"`
}

type CompletenessDTO struct {
	CompletedGroups int `json:"completedGroups"`
	TotalGroups     int `json:"totalGroups"`
	Percent         int `json:"percent"`
}

type StudentDTO struct {
	ID               string              `json:"id"`
	FamilyID         string              `json:"familyId"`
	DisplayName      string              `json:"displayName"`
	CurrentStage     *string             `json:"currentStage,omitempty"`
	Status           string              `json:"status"`
	OnboardingStatus string              `json:"onboardingStatus"`
	OnboardingStep   int                 `json:"onboardingStep"`
	ProfileVersion   int                 `json:"profileVersion"`
	Completeness     CompletenessDTO     `json:"completeness"`
	Fields           map[string]FieldDTO `json:"fields"`
	CreatedAt        time.Time           `json:"createdAt"`
	UpdatedAt        time.Time           `json:"updatedAt"`
}

type ListDTO struct {
	Students                  []StudentDTO `json:"students"`
	CurrentStudentID          *string      `json:"currentStudentId"`
	OnboardingResumeStudentID *string      `json:"onboardingResumeStudentId"`
}

func NewService(db *pgxpool.Pool, familyService *family.Service) *Service {
	return &Service{db: db, family: familyService, now: time.Now, policyVersion: unpublishedPolicyVersion}
}

// ConfigurePolicyVersion sets the published privacy policy version. It must
// match the version the web service shows; an empty value means not published.
func (s *Service) ConfigurePolicyVersion(value string) error {
	version, err := normalizePolicyVersion(value)
	if err != nil {
		return err
	}
	s.policyVersion = version
	return nil
}

func (s *Service) currentFamily(ctx context.Context, userID string) (family.FamilyDTO, error) {
	return s.family.Current(ctx, userID)
}

func (s *Service) list(ctx context.Context, userID string) (ListDTO, error) {
	currentFamily, err := s.currentFamily(ctx, userID)
	if err != nil {
		return ListDTO{}, err
	}
	rows, err := s.db.Query(ctx, `
		SELECT s.id::text
		FROM students s
		JOIN family_memberships fm ON fm.family_id = s.family_id AND fm.user_id = $2::uuid AND fm.status = 'active'
		WHERE s.family_id = $1::uuid AND s.status <> 'deleted'
		  AND (fm.role = 'family_owner' OR s.id::text IN (SELECT jsonb_array_elements_text(COALESCE(fm.scope_json->'studentIds', '[]'::jsonb))))
		ORDER BY s.created_at`, currentFamily.ID, userID)
	if err != nil {
		return ListDTO{}, err
	}
	defer rows.Close()

	result := ListDTO{Students: []StudentDTO{}}
	var studentIDs []string
	for rows.Next() {
		var studentID string
		if err := rows.Scan(&studentID); err != nil {
			return ListDTO{}, err
		}
		studentIDs = append(studentIDs, studentID)
	}
	if err := rows.Err(); err != nil {
		return ListDTO{}, err
	}
	for _, studentID := range studentIDs {
		student, err := readStudent(ctx, s.db, currentFamily.ID, studentID)
		if err != nil {
			return ListDTO{}, err
		}
		result.Students = append(result.Students, student)
	}
	err = s.db.QueryRow(ctx, `
		SELECT current_student_id::text, onboarding_resume_student_id::text
		FROM user_family_preferences
		WHERE user_id = $1::uuid AND family_id = $2::uuid`, userID, currentFamily.ID,
	).Scan(&result.CurrentStudentID, &result.OnboardingResumeStudentID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return ListDTO{}, err
	}
	return result, nil
}

type rowQueryer interface {
	QueryRow(context.Context, string, ...any) pgx.Row
	Query(context.Context, string, ...any) (pgx.Rows, error)
}

func readStudent(ctx context.Context, queryer rowQueryer, familyID, studentID string) (StudentDTO, error) {
	var student StudentDTO
	err := queryer.QueryRow(ctx, `
		SELECT id::text, family_id::text, display_name, current_stage, status,
		       onboarding_status, onboarding_step, profile_version, created_at, updated_at
		FROM students
		WHERE id = $1::uuid AND family_id = $2::uuid AND status <> 'deleted'`, studentID, familyID,
	).Scan(&student.ID, &student.FamilyID, &student.DisplayName, &student.CurrentStage, &student.Status,
		&student.OnboardingStatus, &student.OnboardingStep, &student.ProfileVersion, &student.CreatedAt, &student.UpdatedAt)
	if err != nil {
		return StudentDTO{}, err
	}
	student.Fields = map[string]FieldDTO{}
	rows, err := queryer.Query(ctx, `
		SELECT DISTINCT ON (field_key)
		       field_key, field_version, value_json, value_status, source_type, visibility,
		       confidence_status, confirmed_at, recorded_at
		FROM student_profile_fields
		WHERE student_id = $1::uuid
		ORDER BY field_key, field_version DESC`, studentID)
	if err != nil {
		return StudentDTO{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var field FieldDTO
		var valueJSON []byte
		if err := rows.Scan(&field.Key, &field.Version, &valueJSON, &field.Status, &field.Source,
			&field.Visibility, &field.Confidence, &field.ConfirmedAt, &field.RecordedAt); err != nil {
			return StudentDTO{}, err
		}
		if len(valueJSON) > 0 {
			if err := json.Unmarshal(valueJSON, &field.Value); err != nil {
				return StudentDTO{}, err
			}
		}
		student.Fields[field.Key] = field
	}
	if err := rows.Err(); err != nil {
		return StudentDTO{}, err
	}
	student.Completeness = calculateCompleteness(student)
	return student, nil
}

func calculateCompleteness(student StudentDTO) CompletenessDTO {
	completed := 0
	if student.CurrentStage != nil {
		completed++
	}
	if _, exists := student.Fields["citizenship"]; exists {
		completed++
	}
	if _, exists := student.Fields["student_gender"]; exists {
		completed++
	}
	_, hasPostalCode := student.Fields["postal_code"]
	_, hasCurrentSchool := student.Fields["current_school"]
	if hasPostalCode || hasCurrentSchool {
		completed++
	}
	if _, exists := student.Fields["planning_priority"]; exists {
		completed++
	}
	return CompletenessDTO{CompletedGroups: completed, TotalGroups: 5, Percent: completed * 20}
}

func canComplete(student StudentDTO) bool {
	return calculateCompleteness(student).CompletedGroups == 5
}

func (s *Service) get(ctx context.Context, userID, studentID string) (StudentDTO, error) {
	currentFamily, err := s.currentFamily(ctx, userID)
	if err != nil {
		return StudentDTO{}, err
	}
	var role string
	var scopeJSON []byte
	if err := s.db.QueryRow(ctx, `SELECT role, scope_json FROM family_memberships WHERE family_id = $1::uuid AND user_id = $2::uuid AND status = 'active'`, currentFamily.ID, userID).Scan(&role, &scopeJSON); err != nil {
		return StudentDTO{}, err
	}
	if !family.ScopeAllowsStudent(role, scopeJSON, studentID) {
		return StudentDTO{}, pgx.ErrNoRows
	}
	return readStudent(ctx, s.db, currentFamily.ID, studentID)
}

func isNotFound(err error) bool {
	return errors.Is(err, pgx.ErrNoRows)
}
