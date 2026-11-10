package httpapi

// A profile-confirmation task is not a subject diagnostic. Only explicitly
// supported subject tasks may be fulfilled by the learning runtime.
func learningTaskSpec(kind, code string) (subject, sessionType string, ok bool) {
	switch code {
	case "growth.diagnostic.math":
		subject, sessionType = "mathematics", "diagnostic"
	case "growth.diagnostic.english":
		subject, sessionType = "english", "diagnostic"
	case "growth.practice.math":
		subject, sessionType = "mathematics", "practice"
	case "growth.reassessment.math":
		subject, sessionType = "mathematics", "reassessment"
	default:
		return "", "", false
	}
	return subject, sessionType, kind == sessionType
}
