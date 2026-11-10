# PSLE learning evidence and photo grading

Implemented locally on 2026-10-04, prioritising P5 and P6. Production deployment and a representative handwriting/worksheet accuracy evaluation are separate from this implementation.

## Behaviour

- Learning plans prioritise weak skills, unassessed topics and spaced review. Weekly minutes come from the student's latest known profile value; an explicit suggested budget is used when that evidence is missing. The allocation never exceeds the weekly budget. Creation and confirmation of a persisted education plan also retain a learning-plan snapshot.
- Current mastery uses the latest independent, confirmed answer per canonical question from the last 90 days, capped at ten distinct questions per skill. Hinted answers, unconfirmed model proposals and retired question versions do not establish mastery. Unassessed skills remain visible. The thresholds are working practice thresholds, not a calibrated prediction of PSLE AL.
- Practice selects published, licensed questions across skills, prioritising less-used questions. Independent retests exclude all previously graded canonical questions. If the bank is exhausted, the API returns `LEARNING_CONTENT_EMPTY`; it does not invent or silently reuse a retest item.
- Wrong answers retain the student's response, reference answer, available method explanation, topic guidance, source URL, error classification and saved reflection. Only an independent passed retest can verify an error before it is resolved.
- Mock sessions use a fixed published manifest, validate curriculum and mark consistency, persist their start time, hide hints, reject answer changes after the deadline and accept submission of saved or unanswered items. These are topic mock tests, not full official exam papers.
- The source question browser withholds answer keys still marked for review and supports non-numeric source question identifiers.
- Photographs can be selected from a device or captured with the mobile file input. The server validates JPEG/PNG headers, a 6 MiB limit and a 24-megapixel limit, scopes access to the family/student, calls the configured vision provider and saves results plus the image privately. Replaying the same idempotency key does not repeat the provider call.
- Photo feedback contains recognised questions/answers, provisional verdicts, corrections and analogous practice. Unreadable items do not receive invented answers. Photo feedback remains `pending_review` and never writes mastery evidence. Recent photo results can be reopened. Formal score confirmation and conversion of arbitrary uploaded worksheets into the curated bank are not implemented.

## Content coverage

The migration adds 27 original mathematics questions: 12 for P5 (fractions, percentage, triangle area and cuboid volume), and 15 P6 reinforcement questions (fractions, percentage, cuboid volume, ratio and circle area). P6 retains its existing mathematics, English and science seed content. P5 English/science and mother-tongue structured banks still need reviewed content. The interface explicitly distinguishes the available topic bank from the entire syllabus.

Mathematics topic references: [MOE Primary Mathematics syllabus, updated October 2025](https://www.moe.gov.sg/-/media/files/primary/2021-primary-mathematics-syllabus-p1-to-p6-updated-october-2025.pdf). New questions are original practice, not extracted official exam items. Each grade gets a 3-question stage check and a 12-question, 36-minute topic mock.

The original `ratio-001` answer key incorrectly selected 6 instead of 10. Migration 054 creates version 2 with answer B, retires version 1 and affected forms, and excludes the old grading runs from mastery. Historical attempts are retained. Migration 056 rebuilds derived mastery snapshots from eligible evidence.

## Files and activation

Apply migrations 054, 055 and 056 in order through the normal migration process. The implementation was exercised against a separate local database, `aeis_learning_test_20261004`; the normal application database was not migrated by this change.

Photo grading reuses `GRADING_MODEL_ENDPOINT`, `GRADING_MODEL_API_KEY`, `GRADING_MODEL_NAME` and the model rollout switch. The selected endpoint must support multimodal chat content and JPEG/PNG data URLs. Numeric question numbers and numeric answers are normalised to text; the prompt explicitly forbids padding the output with absent questions. Provider calls are bounded to two minutes. A missing provider returns `PHOTO_MODEL_NOT_CONFIGURED`; no synthetic grading result is substituted. No model credentials are sent to the browser.

Routes: `GET/POST /api/v1/students/{studentId}/learning/photos`, with an authenticated same-origin Next.js forwarding route. Existing learning, wrong-answer and planning endpoints retain their access controls.

## Validation

- All migrations applied successfully in a clean, isolated PostgreSQL database.
- Go unit suite passed with database-dependent tests skipped when no test database was provided.
- Focused database integration tests passed: task execution; corrected answer key; mastery updates and hint exclusion; immutable planning evidence; retest selection; wrong-answer analysis and resolution guard; mock deadlines and submission; photo validation, persistence, idempotency and cross-family denial.
- Nine focused frontend tests passed, along with TypeScript and ESLint checks for the modified learning components and photo route.
- Production Next.js build passed; the three browser viewport workflows also passed against the built server.
- Browser workflows passed at 390, 768 and 1440 pixels: P5 learning plan, photo upload and missing-provider error, mock start/reload/submission, and the planning page. Photo route success was tested with a deterministic HTTP fixture. A separate real call to the existing configured provider passed on a two-question synthetic worksheet: it transcribed 62, corrected 24 x 3 to 72, and accepted 10 + 5 = 15. This is a compatibility check, not a representative handwriting accuracy benchmark or a physical phone-camera test.
- The complete database integration suite also includes five existing school comparison/recommendation tests that fail against this empty-school fixture because collected school/cutoff data is absent. They are not reported as passing.

Reproduce focused API checks from `api/`:

```sh
TEST_DATABASE_URL='postgresql://localhost/aeis_learning_test_20261004?sslmode=disable' go test ./internal/httpapi -run 'Test(StudyPlan|PhotoValidation|LearningEvidence|TaskLearning)' -count=1
```

Reproduce browser checks from `web/` against a separate preview backed by the isolated database, with no vision provider configured:

```sh
E2E_BASE_URL=http://localhost:3104 npm run e2e -- e2e/learning-improvements.spec.ts --workers=1
```
