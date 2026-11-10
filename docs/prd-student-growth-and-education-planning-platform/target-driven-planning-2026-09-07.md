# Target-driven PSLE planning

## Scope and product contract

Private P5/P6 planning now connects a stable target-school identity, historical reference, buffered academic target, self-reported subject evidence, and a two-week evidence-building cycle. The model is deterministic. It does not estimate admission probability or claim that the student can achieve an AL change within two weeks.

## Identity and admission context

- Persist the autocomplete selection as `target_school_slug`, alongside the display name.
- For legacy free text, accept an exact normalized name or a unique whole-word name prefix. An ambiguous prefix prompts selection; it does not silently choose the first school.
- Distinguish unresolved identity, ambiguous identity, and identified school without an applicable cutoff.
- Target assessment is independent of alternative-school filters.
- Allow citizenship to be edited as Singapore citizen, permanent resident, international student, other, or explicitly unknown.
- Collect student gender during profile creation (boy, girl, other, or explicitly not confirmed). The profile is the source of truth for planning; the planning form shows it read-only. A legacy profile without this field may fill it once in the planning view so older families are not blocked.
- Filter secondary-school alternatives by gender when confirmed: boys' schools for boys, girls' schools for girls, and mixed schools for both. A target with an incompatible school-gender profile remains visible as a historical reference but is marked `gender_incompatible` and never presented as a feasible route. Unknown gender keeps all references visible with an explicit warning.
- S1 same-score competition uses citizenship, choice order, and computerised balloting. Citizenship priority is SC, then PR, then international students. This does not mean citizenship overrides a better PSLE score. Applicable SAP / Higher Chinese, programme and other eligibility conditions require separate checks.
- International students must confirm their eligibility for the PSLE / S1 posting route. AEIS and other admissions routes must not inherit this cutoff model.

The rule interpretation was checked against [MOE's S1 posting FAQ](https://www.moe.gov.sg/-/media/files/news/press/2021/annex-d-psle-2021.pdf). These references remain in internal documentation, not the product's source-provenance UI.

## Academic target and evidence

`planningTarget = max(4, historicalCutoff - 1)`

`gap = max(0, currentEstimate - planningTarget)`

The one-AL margin is a user-requested planning preference, not an official admission requirement, future cutoff prediction, or safety guarantee. Store historical gap separately and distinguish estimates above, at, and below the historical cutoff. At AL 4 the lower bound prevents a fictitious AL 3 target.

Example verified against the local dataset: Hwa Chong Institution, IP, 2026 historical reference AL 6. An AL 7 estimate has a historical gap of 1 but a buffered planning gap of 2, relative to AL 5.

Profile fields:

- `subject_als`: optional map of Standard-subject ALs for English, Mathematics, Science, and Mother Tongue. Values must be integers 1–8. Unknown subjects remain absent. Foundation results are not silently converted.
- `weekly_study_minutes`: optional integer 30–600. When absent, show 90 minutes as an unconfirmed proposal.
- Existing `citizenship`, `estimated_psle_score`, and versioned profile fields are reused.
- Profile completion now counts five groups: stage, citizenship, gender, location/school evidence, and planning preference. Explicitly unknown values satisfy the “known status” requirement without inventing a value.

The total of four ALs is checked against the overall estimate. A mismatch suppresses subject-route suggestions and requests reconciliation. This follows the four-subject aggregation described in [MOE's PSLE scoring guide](https://www.moe.gov.sg/microsites/psle-fsbb/assets/infographics/new-psle-scoring-system/psle-infosheet-english.pdf). No raw-mark-to-AL conversion is performed.

When evidence is complete and consistent, show up to three arithmetic subject combinations that reach the buffered target, plus individual one-AL checkpoints. Combinations are alternatives, not concurrent requirements, diagnosed weaknesses or feasibility rankings. Diagnostic performance and teacher feedback are still required to select an effective focus.

## Action cycle

1. Week 1: collect comparable results (or reconcile inconsistent totals), perform a diagnostic, and classify recurring errors.
2. Week 2: practise the identified topic, independently explain corrections, then use a different comparable question set to reassess.
3. Review accuracy, time, recurring errors and independent explanation. A topic test never directly becomes a PSLE AL estimate; comparable full assessments support profile updates.

Each week's action minutes sum exactly to the selected or explicitly proposed weekly budget. Review dates use Singapore time. Week 2 depends on sufficient diagnostic evidence; otherwise diagnosis continues. The plan links to existing learning and question-bank workflows but these proposed blocks do not claim completion or auto-grade student work.

## Versioning and UI

- Rule version: `psle-2026.3`.
- A profile edit, preview and explicit confirmation retain the existing immutable version lifecycle and idempotency controls.
- Old versions are not rewritten. Their old target gap is not mislabeled as a new buffered target.
- Lead result content with target metrics, admission context, evidence gaps, alternatives and a dated action cycle. Move detailed limitations into a disclosure while keeping material eligibility warnings visible.
- Built-in image-generation prototypes: `design/prototypes/v1/desktop/03-parent-plan-dashboard-v3.png`, the citizenship/buffer variant `03-parent-plan-dashboard-v4.png`, and the gender-aware variant `03-parent-plan-dashboard-v5.png`. Prototype school examples are not data sources.

## Verification and remaining boundaries

Regression coverage includes shorthand and selected-slug resolution, ambiguity, unknown score, real-dataset Hwa Chong assessment, the AL 4 floor, at-cutoff competition, inconsistent subject totals, target-reaching combinations, weekly budget accounting, profile validation, immutable plan lifecycle, and browser flows at 390, 768 and 1440 pixels.

Current reference coverage still uses the existing 2026 non-affiliated PG3 / IP dataset. Institution-level gender metadata can combine school sections; these alternatives are therefore prominently marked as not individually eligibility-cleared. This change does not assert a complete gender / SAP / mother-tongue eligibility engine or a diagnosis-derived personalized teaching model.

Verified locally on 2026-09-07:

- `go test ./...`: passed.
- Real PostgreSQL tests for immutable plan lifecycle, preparation-to-school planning, and Hwa Chong across three citizenship profiles: passed.
- Web lint and production build: passed.
- Vitest: 47 tests across 24 files passed.
- Planning lifecycle Playwright: 390px, 768px and 1440px passed, including short-name resolution, PR persistence, buffered target, subject mismatch, preview cancellation, history and refresh.
- API health and frontend CSS: HTTP 200; unauthenticated private plan: HTTP 307.
- Screenshots: `artifacts/target-planning/desktop-target-assessment.png`, `desktop-target-plan.png`, and `mobile-target-plan.png`.
- Autocomplete suggestions now remain closed without input focus, support keyboard selection, and limit this target field to secondary / mixed schools.
