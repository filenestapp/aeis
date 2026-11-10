package student

import (
	"encoding/json"
	"testing"
)

func TestValidateFieldPreservesExplicitUnknown(t *testing.T) {
	field, err := validateField(fieldInput{Key: "estimated_psle_score", Status: "unknown"})
	if err != nil {
		t.Fatalf("validate unknown field: %v", err)
	}
	if field.Value != nil {
		t.Fatal("unknown field retained a value")
	}
}

func TestValidateFieldRejectsOutOfRangePSLEScore(t *testing.T) {
	value, _ := json.Marshal(33)
	if _, err := validateField(fieldInput{Key: "estimated_psle_score", Status: "known", Value: value}); err == nil {
		t.Fatal("expected an out-of-range score to be rejected")
	}
}

func TestValidateFieldAcceptsLocationAndTargetSchoolText(t *testing.T) {
	for _, key := range []string{"home_address", "target_school"} {
		value, _ := json.Marshal("Ai Tong School")
		field, err := validateField(fieldInput{Key: key, Status: "known", Value: value})
		if err != nil {
			t.Fatalf("validate %s: %v", key, err)
		}
		if string(field.Value) != `"Ai Tong School"` {
			t.Fatalf("validate %s did not normalize value: %s", key, field.Value)
		}
	}
}

func TestCalculateCompletenessCountsExplicitUnknownGroups(t *testing.T) {
	stage := "p6"
	student := StudentDTO{
		CurrentStage: &stage,
		Fields: map[string]FieldDTO{
			"citizenship":       {Status: "unknown"},
			"student_gender":    {Status: "unknown"},
			"postal_code":       {Status: "unknown"},
			"planning_priority": {Status: "known", Value: "balanced"},
		},
	}
	completeness := calculateCompleteness(student)
	if completeness.CompletedGroups != 5 || completeness.Percent != 100 {
		t.Fatalf("unexpected completeness: %#v", completeness)
	}
}

func TestPlanningEvidenceFieldValidation(t *testing.T) {
	for _, test := range []struct {
		key, value string
		valid      bool
	}{
		{"target_school_slug", `"hwa-chong-institution"`, true},
		{"target_school_slug", `"../school"`, false},
		{"subject_als", `{"english":2,"mathematics":2,"science":2,"mother_tongue":1}`, true},
		{"subject_als", `{"english":9}`, false},
		{"subject_als", `{"english":1.5}`, false},
		{"subject_als", `{"geography":2}`, false},
		{"subject_als", `null`, false},
		{"weekly_study_minutes", `30`, true},
		{"weekly_study_minutes", `601`, false},
		{"citizenship", `"permanent_resident"`, true},
		{"citizenship", `"international_student"`, true},
		{"student_gender", `"male"`, true},
		{"student_gender", `"female"`, true},
		{"student_gender", `"unknown"`, false},
	} {
		_, err := validateField(fieldInput{Key: test.key, Status: "known", Value: json.RawMessage(test.value)})
		if (err == nil) != test.valid {
			t.Fatalf("%s %s: %v", test.key, test.value, err)
		}
	}
}
