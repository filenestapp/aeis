package student

import (
	"bytes"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"time"
)

// unpublishedPolicyVersion is recorded for consent given before the privacy
// policy and terms are published.
const unpublishedPolicyVersion = "2026-08-16"

var postalCodePattern = regexp.MustCompile(`^[0-9]{6}$`)

type fieldInput struct {
	Key    string          `json:"key"`
	Status string          `json:"status"`
	Value  json.RawMessage `json:"value,omitempty"`
}

// normalizePolicyVersion returns the version consent must name. An empty value
// means the documents are not published.
func normalizePolicyVersion(value string) (string, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return unpublishedPolicyVersion, nil
	}
	if _, err := time.Parse(time.DateOnly, value); err != nil {
		return "", errors.New("policy version must be a date in YYYY-MM-DD form")
	}
	return value, nil
}

func normalizeDisplayName(value string) (string, error) {
	value = strings.TrimSpace(value)
	if len([]rune(value)) < 1 || len([]rune(value)) > 80 {
		return "", errors.New("display name must contain between 1 and 80 characters")
	}
	return value, nil
}

func validateField(input fieldInput) (fieldInput, error) {
	input.Key = strings.TrimSpace(input.Key)
	input.Status = strings.TrimSpace(input.Status)
	if input.Status != "known" && input.Status != "unknown" && input.Status != "not_applicable" {
		return fieldInput{}, errors.New("field status is invalid")
	}
	if input.Status != "known" {
		if len(input.Value) > 0 && !bytes.Equal(bytes.TrimSpace(input.Value), []byte("null")) {
			return fieldInput{}, errors.New("unknown fields cannot include a value")
		}
		input.Value = nil
		return validateFieldKey(input)
	}
	if len(input.Value) == 0 || bytes.Equal(bytes.TrimSpace(input.Value), []byte("null")) {
		return fieldInput{}, errors.New("known fields require a value")
	}
	return validateFieldKey(input)
}

func validateFieldKey(input fieldInput) (fieldInput, error) {
	switch input.Key {
	case "stage":
		if input.Status != "known" {
			return input, nil
		}
		return input, validateStringChoice(input.Value, "p5", "p6", "secondary_1_2", "other")
	case "citizenship":
		if input.Status != "known" {
			return input, nil
		}
		return input, validateStringChoice(input.Value, "singapore_citizen", "permanent_resident", "international_student", "other")
	case "student_gender":
		if input.Status != "known" {
			return input, nil
		}
		return input, validateStringChoice(input.Value, "male", "female", "other")
	case "postal_code":
		if input.Status != "known" {
			return input, nil
		}
		var value string
		if json.Unmarshal(input.Value, &value) != nil || !postalCodePattern.MatchString(value) {
			return fieldInput{}, errors.New("postal code must contain six digits")
		}
		return input, nil
	case "current_school":
		if input.Status != "known" {
			return input, nil
		}
		var value string
		if json.Unmarshal(input.Value, &value) != nil || len([]rune(strings.TrimSpace(value))) < 1 || len([]rune(strings.TrimSpace(value))) > 160 {
			return fieldInput{}, errors.New("current school is invalid")
		}
		encoded, _ := json.Marshal(strings.TrimSpace(value))
		input.Value = encoded
		return input, nil
	case "home_address", "target_school":
		if input.Status != "known" {
			return input, nil
		}
		var value string
		if json.Unmarshal(input.Value, &value) != nil || len([]rune(strings.TrimSpace(value))) < 1 || len([]rune(strings.TrimSpace(value))) > 200 {
			return fieldInput{}, errors.New("profile text field is invalid")
		}
		encoded, _ := json.Marshal(strings.TrimSpace(value))
		input.Value = encoded
		return input, nil
	case "estimated_psle_score":
		if input.Status != "known" {
			return input, nil
		}
		var value int
		if json.Unmarshal(input.Value, &value) != nil || value < 4 || value > 32 {
			return fieldInput{}, errors.New("estimated PSLE score must be between 4 and 32")
		}
		return input, nil
	case "target_school_slug":
		if input.Status != "known" {
			return input, nil
		}
		var value string
		if json.Unmarshal(input.Value, &value) != nil || !regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,199}$`).MatchString(value) {
			return fieldInput{}, errors.New("target school slug is invalid")
		}
		return input, nil
	case "subject_als":
		if input.Status != "known" {
			return input, nil
		}
		var values map[string]int
		if json.Unmarshal(input.Value, &values) != nil || len(values) == 0 || len(values) > 4 {
			return fieldInput{}, errors.New("subject ALs must contain one to four standard subjects")
		}
		for key, value := range values {
			if (key != "english" && key != "mathematics" && key != "science" && key != "mother_tongue") || value < 1 || value > 8 {
				return fieldInput{}, errors.New("standard subject AL must be between 1 and 8")
			}
		}
		return input, nil
	case "weekly_study_minutes":
		if input.Status != "known" {
			return input, nil
		}
		var value int
		if json.Unmarshal(input.Value, &value) != nil || value < 30 || value > 600 {
			return fieldInput{}, errors.New("weekly study budget must be between 30 and 600 minutes")
		}
		return input, nil
	case "planning_priority":
		if input.Status != "known" {
			return input, nil
		}
		return input, validateStringChoice(input.Value, "safer", "balanced", "more_reach", "explore")
	default:
		return fieldInput{}, errors.New("field key is not supported")
	}
}

func validateStringChoice(value json.RawMessage, allowed ...string) error {
	var decoded string
	if json.Unmarshal(value, &decoded) != nil {
		return errors.New("field value must be a string")
	}
	for _, candidate := range allowed {
		if decoded == candidate {
			return nil
		}
	}
	return errors.New("field value is not supported")
}
