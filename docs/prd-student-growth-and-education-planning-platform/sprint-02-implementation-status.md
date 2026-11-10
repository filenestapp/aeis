# Sprint 02 Implementation Status

更新日期：2026-08-18  
总体状态：In progress  
本次完成边界：DB-021、STUDENT-001、P02 服务端 checkpoint onboarding、DB-022 规划域、P03 持久化规划基础、DB-023 成长行动闭环基础、Alpha A 学习中心基础、公开学习入口、P12 可恢复学习会话、P13 学生端 AI 批改反馈、掌握度自适应练习和 LEARN-003 安全复核队列基础。

## Completed

| Work item | Result | Evidence |
| --- | --- | --- |
| DB-021 | `students`、append-only `student_profile_fields`、enrolments、purpose-specific consents、notification preferences、user-family current/resume context | Existing database repeat apply passed; clean all-migration transaction passed |
| STUDENT-001 create/read | Owner creates up to six student drafts; list/get queries are scoped to the current family, and the active student can be switched without mixing records | PostgreSQL HTTP integration test covers two independent profiles and persisted switching |
| STUDENT-001 update | Profile patches use expected version, idempotency key, field allowlist, append-only values and audit metadata | Stale version returns 409; repeat request returns one resource |
| Privacy and unknown | Profile consent is required; unknown values store `value_status=unknown` with SQL/JSON value absent | Live BFF flow returned `status=unknown` and no `value` member |
| Family isolation | Student IDs from another family return 404 for both read and patch | Automated IDOR integration test passed |
| WEB-P02-001 foundation | Approved five-step desktop/mobile flow, server checkpoints, refresh resume, explicit unknown, completion and limit states | Component tests, lint, Next production build and live HTTP flow passed |
| WEB-CONTEXT-001 foundation | Server-backed current student appears in the app shell and can be switched idempotently | `/api/v1/students/current` and responsive selector implemented |
| DB-022 | Goals, versioned requirements, decision plans, immutable plan versions, recommendations, risks and decision events | `022_planning_domain.sql` applied and repeat-safe; database trigger rejects plan-version update/delete |
| PLAN-001 | Formal goal create/list/update endpoints with idempotency, family scope and optimistic goal version | Goal integration test created a requirement, replayed the same request and verified versioned state |
| PLAN-002/003/004 foundation | Persistent deterministic PSLE generation, current plan read, version list, preview and confirm endpoints | Integration test persisted V1, replayed create, previewed V2, confirmed V2 and read both versions |
| WEB-P03-001 foundation | `/plan` now loads current goals/plan from PostgreSQL and exposes goal creation plus persisted reach/match/safe results | Next tests, lint and production build passed; BFF routes are private and no-store |
| DB-023 | Evidence gaps, one active primary bottleneck, intervention and idempotent diagnostic tasks are persisted with family/student scope | `023_growth_tasks.sql` applied and repeat-safe; task updates use optimistic timestamps and decision events |
| GROWTH-001 foundation | `/plan` renders the evidence-first bottleneck panel and lets a student/family complete or reopen diagnostic tasks | Go integration lifecycle, Web lint/tests/build passed; missing evidence remains `unknown` rather than a guessed weak subject |
| DB-025/026 | Published platform-owned Math, English and Science Alpha content, knowledge nodes, question versions, rights, learning sessions, attempts, deterministic grading runs and mastery evidence | Migrations apply passed; answer keys remain server-side and historical attempts point to immutable question versions |
| LEARN-001 foundation | `/learn` starts a 3-question PSLE Mathematics diagnostic, saves drafts, submits deterministic grading, writes evidence back to the linked growth task, and triggers growth recomputation | Live JWT flow scored `3/3` and returned `growth_status=evidence_collected`; weak evidence path returned `academic_knowledge` with practice tasks |
| DB-027 | Per-knowledge-node mastery snapshots and review schedule with state/confidence thresholds | Clean migration apply passed; secure state requires repeated confirmed evidence and every snapshot keeps a next review time |
| LEARN-002 foundation | `/learn` exposes mastery cards, due-review count and a targeted practice recommendation; practice/reassessment sessions select the recommended knowledge node and write trend evidence | Planning integration created a practice session after diagnosis and verified the node aggregate moved to `attemptCount=2` with `developing` state |
| DB-028 | Rubric grading review queue, reviewer claims, final scores, resolution state and append-only audit linkage | Clean migration apply passed with 28 migrations; each grading run can have one family-scoped review and final scores are bounded by the item max score |
| LEARN-003 foundation | Rubric/stage-check answers are held as `review_required`; family owners/guardians can list, claim, approve or reject them, and approved evidence updates mastery only after human confirmation | Planning integration created a rubric item, verified the queued review, claimed it, approved `2/2`, and verified the resolved response |
| DB-029 / LEARN-004 foundation | Resolved rubric grades can receive one family-scoped appeal; owners/guardians claim and accept/reject the appeal, and accepted score changes recalculate mastery while preserving the original review | Clean migration apply passed with 29 migrations; planning integration covered submit → resolve → appeal → claim → accept and verified the accepted appeal response |
| LEARN-005 foundation | Rubric submissions now include a low-confidence, explainable deterministic proposal with criterion-level evidence and feedback draft; every proposal remains `masteryEligible=false` until manual confirmation | Go unit test covers criterion extraction and confidence gating; integration review payload includes `proposedScore` and `proposedResult`; Web review queue renders the evidence panel |
| LEARN-006 foundation | Optional OpenAI-compatible streaming rubric assistance is normalized by the Go service; provider output is bounded, capped at low confidence, and falls back to the deterministic proposal on any failure | Provider normalization unit test covers streaming chunks, auth, JSON-fence parsing, score bounds, confidence cap, and forced human review; long-timeout contract and privacy boundary documented |
| LEARN-007 foundation | `/learn` now exposes bounded learning analytics: active days, completed sessions, confirmed evidence, daily activity trend, evidence-aware ratio and an explainable due/queued review list; the same analytics are available from a private student endpoint | PostgreSQL integration covers the 30-day analytics endpoint after a diagnostic, including trend, three confirmed attempts, ratio gating and three review items; Web lint/tests/build passed |
| DB-030 / LEARN-008 foundation | English and Science P6 Alpha curricula now provide objective diagnostic and practice items plus rubric-reviewed stage-check items; the learning center selects among Mathematics, English and Science while reusing the same mastery and review pipeline | Migration is idempotent; planning integration verifies all three subjects are advertised and English/Science diagnostic sessions can be answered and graded through the shared API |
| DB-031 / LEARN-009 foundation | Review lifecycle is now append-only: targeted practice/reassessment records `started` and `completed` events with the original due time, outcome summary and knowledge node; analytics exposes completion counts, on-time counts and recent history | PostgreSQL integration completes a targeted Math review and verifies one started event, one completed event and one history item; migration is repeat-safe and Web tests/build pass |
| DB-032 / LEARN-010 foundation | Optional rubric-provider calls now produce a privacy-safe operational audit row with `disabled`, `used` or `fallback` status, bounded latency and coarse error code; provider success still remains review-required and mastery-ineligible | Integration verifies a provider audit event for every rubric submission; provider unit tests cover streaming normalization and fallback boundaries |
| LEARN-011 foundation | Provider calls now use a stable `GRADING_MODEL_ROLLOUT_PERCENT` canary cohort, while a frozen rubric evaluation fixture guards score bounds, evidence requirements and human-review gating | Unit tests cover 0/100/intermediate canary boundaries, retry stability and the frozen evaluation cases; release gates are documented in `rubric-evaluation-set.md` |
| WEB-P11 public/private learning | `/learn` is public-first and indexable with an explicit privacy boundary; authenticated families receive the P11 recommendation, learning entry, mastery, planning connection and analytics hierarchy | Public and private screenshots reviewed against P11 desktop/mobile targets; focused public E2E passed on dev and production previews |
| WEB-P12 learning session | `/learn/session/[id]` is a private immersive session with recovered answers, automatic draft save, bounded hint ladder, mark-for-review, idempotent submit and a no-data recovery gate | P12 component test passed; authenticated visual smoke captured desktop/mobile states; route is included in the production build |
| WEB-P13 AI grading feedback | `/learn/session/[id]/feedback` is a private feedback workspace with score/confidence, criterion evidence, key error, local correction practice, bottleneck impact, next practice, parent summary and appeal handoff; low-confidence results remain review-required and mastery-ineligible | Student-scoped feedback API and BFF returned rubric evidence in a live JWT flow; desktop/mobile captures reviewed; feedback component, appeal and correction-boundary tests passed; production build includes the route |
| WEB-P04-001 foundation | `/student/today` now gives the student one prioritized action, explains its bottleneck connection, shows personal learning evidence, active goal and next milestone | Component tests cover review-practice prioritization and first-diagnostic fallback; Next production build and protected-route redirect passed |
| WEB-P08-001 foundation | `/compare` supports a shareable two-to-three-school comparison with consistent basic, admission, P1, CCA and school-level performance fields; missing values remain explicit | Component tests cover the minimum-two-school state and comparison rows; public route, selected-query rendering, lint and production build passed |
| DB-033 / P08-save foundation | Families can save an ordered two-to-three-school comparison, optionally linked to the current student, with idempotent create, family-scoped listing and deletion | Migration applies repeat-safely; PostgreSQL integration covers create, replay, list and delete; unauthenticated API/BFF calls return 401 |
| WEB-P08-002 foundation | Logged-in comparison pages now load the current student context only in the browser, explain cutoff alignment without presenting admission odds, and expose family saved-comparison open/delete actions | Component tests cover profile-aware guidance, private-data boundary and saved-comparison lifecycle; lint, Next production build and live `/compare` 200 passed |
| DB-034 / FAMILY-002 foundation | Family context is selectable; owners can create scoped guardian/student invitations, invited emails can accept once, and owners can revoke pending invites or active members with audit events | Migration applies repeat-safely; PostgreSQL integration covers scoped list, email-bound acceptance, family switching and immediate revoke |
| AUTH-003 / FAMILY-002 email delivery | Resend adapter now sends sign-in and family invitation messages when configured; development mode keeps a local token fallback, production mode requires a configured sender and does not return raw invitation tokens | Resend HTTP contract unit test; config wiring in `cmd/server`; delivery failure removes an unconsumed sign-in challenge and returns a stable error |
| DB-035 / P14 privacy jobs | Family owners can create idempotent export, delete-student and delete-family jobs; jobs persist status/result, audit events, and keep a scrubbed tombstone/job record after family deletion | Migration applies repeat-safely; PostgreSQL integration covers structured export, immediate student deletion, authorization and global job read |
| WEB-P14-001 foundation | `/account/family` lists members, switches active families, creates scoped invite links, shows invitation state, exposes revoke actions and privacy controls; `/invite/accept` handles sign-in, expiry, mismatch and success states | Component tests cover owner invite creation and guardian read-only view; BFF routes, lint and production build passed |
| P14 notification preferences | Family members can read and upsert their own opt-in preferences for plan, learning, invitation, calendar and news events across email, in-app and push channels; student-scoped rows respect membership scope and every update is audited | `notification_preferences` integration covers empty read, upsert replay, student scope, invalid event and cleanup; `/account/family` toggle grid and BFF route are covered by component tests |
| P14 notification delivery | Opted-in events are persisted in a deduplicated outbox; the worker claims due rows, recovers stale locks, respects quiet hours, completes in-app delivery, blocks unavailable channels and retries email with bounded exponential backoff | `notification_deliveries` migration and integration test cover dedupe, sent/blocked/retry states and delivery listing; worker starts from `cmd/server`; raw invitation tokens never enter the outbox |
| WEB-P15 subscription boundary | `/account/subscription` now explains the free public-research boundary, family preview entitlements, role-specific billing ownership and the no-payment-yet beta state; no price or payment action is fabricated | Subscription component test, lint, Next production build and protected route generation passed; real `subscriptions`/`entitlements`/`billing_events` adapter remains pending |
| TEST-FOUND-002 / browser E2E | Playwright suite covers public crawlability, private-route redirects, invitation noindex/no-data leakage, unauthenticated BFF rejection, authenticated login → student profile → notification preference/list flow, public learning conversion, 390/768/1440 viewport checks and public/private screenshot baselines | Serialized full run passed 50 tests with 10 configured skips against the local API/Web services; unit suite passed 29 tests, while failure-only traces/videos remain ignored |

## Verification Snapshot

```text
student_create=201
student_create_replay=same_student
profile_versions=1 -> 2 -> 3 -> 4 -> 5
resume_student=same_student
resume_step=3
unknown_score=value_absent
onboarding_status=completed
profile_completeness=100
cross_family_read=404
cross_family_patch=404
consent_rows=1
student_audit_events=5
onboarding_page=200
private_shell_css=200
```

## Remaining

- Resend sender-domain verification and production delivery smoke test.
- STUDENT-002 generic profile editing outside onboarding and explicit historical field UI.
- Production privacy review for policy text/version and retention defaults.
- PLAN-004 UI diff detail, richer goal editing and broader private browser visual-state coverage beyond the current empty-plan baseline.
- P04 deeper execution states, task completion handoff and browser E2E remain to be expanded beyond the server-composed foundation.
- P08 richer context explanations, school-name hydration for older saved records, browser E2E and visual regression remain to be expanded beyond this foundation.
- P14 object-storage cleanup verification and provider delivery observability remain to be expanded beyond this local worker foundation.
- P15 billing adapter, subscription lifecycle, family entitlements, usage limits and payment-provider recovery remain to be implemented; the current page is intentionally a transparent UI boundary only.
- Production academic/content review and formal canary policy approval remain to be completed. Provider-backed rubric grading is opt-in through `GRADING_MODEL_ENDPOINT`; it uses streaming with a long timeout, a stable percentage canary, a frozen engineering evaluation fixture, and a low-confidence human-confirmed proposal. Any provider failure falls back to the deterministic evaluator.

This status is code-complete for the listed foundation only. It is not a production privacy or release approval.
