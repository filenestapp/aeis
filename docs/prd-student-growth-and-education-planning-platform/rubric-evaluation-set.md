# Rubric provider evaluation set

Status: engineering fixture, not academic approval.

The Go grading boundary owns this frozen set in
`api/internal/httpapi/grading_test.go` (`TestFrozenRubricEvaluationSet`). It
is intentionally small and deterministic so provider changes cannot silently
weaken the safety contract while the academic/content review is still pending.

## Frozen cases

| Case | Input condition | Required boundary |
| --- | --- | --- |
| Bounds score and confidence | Provider returns a score above the item maximum and confidence above the release cap | Criterion scores are bounded, total score is recomputed, confidence is at most `0.79`, and the result remains review-required and mastery-ineligible |
| Numeric score wins over label | Provider labels a half score as `met` | The numeric score determines `partial`; provider labels never override bounded numbers |
| Evidence is mandatory | Provider omits criterion evidence | The proposal is rejected and the deterministic local proposal remains the fallback |

## Release gates

1. `go test ./...` must pass with the fixture on every provider or rubric
   normalizer change.
2. A provider response can only replace the deterministic proposal after it
   passes normalization; failures are recorded as coarse operational status
   and use the local fallback.
3. The provider canary is selected from a stable attempt/rubric key. `0`
   percent disables calls, `100` percent is full rollout, and intermediate
   values keep retries for the same attempt in the same cohort.
4. Human review remains mandatory. This fixture does not approve curriculum
   correctness, marking validity, bias, or production release. Those require
   an explicit academic/content owner sign-off and a documented sample review.
