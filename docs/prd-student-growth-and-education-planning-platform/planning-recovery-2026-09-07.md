# Planning activation and recovery

## Problem verified

The existing private planner required P6 and a known estimate even though onboarding accepted P5 and unknown estimates. Profile completion therefore did not imply planning eligibility. The UI hid loading failures, had no inline profile editor, and its retry button only dismissed the error. The existing P6 / AL 12 database-backed lifecycle passed before this change.

## Product behavior

- P5 and P6 families can create a persisted preparation plan without an estimate. Unknown scores remain unknown and produce no school bands.
- The planning page edits stage, optional AL estimate, preference, and target school using the existing versioned profile API. It retains the onboarding step and supports target-school autocomplete.
- First generation creates the secondary goal when needed and stores the plan and growth actions. Existing goals are reused.
- With an estimate and applicable cutoff coverage, show historical school references, target-school gap, limitations, and actionable learning, school, and calendar links.
- The current candidate query covers 2026 PG3 / IP data only. Results are not an eligibility determination, an admission probability, or a guarantee. P5 results are early references. If all available historical cutoffs fall below the estimate, store preparation steps without misleading school bands.
- Recalculation previews the new result before confirmation. Confirm checks the plan and profile versions, then stores an immutable version. Earlier versions remain viewable.
- Retry repeats the failed operation with the original idempotency key. Profile and goal writes that already succeeded are reused. Session, permission, candidate-data, and version conflicts have distinct recovery messages.
- Switching students remounts planning state using the student ID. Failed server reads show an explicit recovery panel.

## Prototype

Built-in image generation produced `design/prototypes/v1/desktop/03-parent-plan-dashboard-v2.png` before UI implementation, using the existing P03 desktop prototype as a style reference.

Prompt brief: evolve the ivory, jade, and orange planning dashboard into an inline profile form followed by either preparation steps or historical school references, with preview, confirmation, and version history. The inset school names and values are illustrative design content; implementation reads actual database records. Keep the existing application shell.

## Verification

- PostgreSQL integration covers unknown-score preparation, P5 school references, target assessment, automatic growth actions, preview without persistence, confirmation replay, stale plan/profile conflicts, and AL 32 outside the current candidate coverage.
- Browser test `web/e2e/planning-lifecycle.spec.ts` uses a dedicated development account and covers injected service failure, idempotent retry, V1 preparation, inline estimate update, V2 confirmation, historical viewing, refresh restoration, and viewport overflow.
- Existing Web tests and the production build are included in local checks. Screenshots are produced by the browser test for preparation and school-reference states.

Local result: the database-backed planning tests passed, all 45 existing Web tests passed, lint and the Next.js production build passed, and the complete browser lifecycle passed at 390, 768, and 1440 CSS pixels. The refreshed API and standalone frontend run on ports 18080 and 3101. Selected screenshots are retained in `artifacts/planning-recovery/`.

## Boundaries

The current implementation is deterministic and does not call an LLM to invent a feasible pathway. Generalized private planning for other education stages, PG1 / PG2 candidate coverage, full admission-eligibility validation, and calculated travel time remain separate work. The UI states these limits where they affect a decision.
