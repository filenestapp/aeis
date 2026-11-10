# Local learning browser QA — 2026-10-05

Target: http://localhost:3101, API http://localhost:18080. Tested through the user's in-app browser using a dedicated development account and the synthetic student `P5 Local Test`. The tab remains signed in. No real student details were used.

## Verified through the UI

- Email-link development login and the five-step student onboarding flow.
- Unknown scores, identity and target-school inputs stay unknown.
- A persisted preparation plan uses the selected 120-minute weekly budget, split across four available mathematics skills. No AL score is inferred from the practice results.
- Three-question diagnostic: deliberately answered the fraction question incorrectly (18 instead of 24) and the percentage and triangle questions correctly. The result was 2/3.
- The wrong answer retained the original response, reference answer, method and syllabus link. A saved method classification and reflection survived a page reload.
- Independent retest used a different question: 48 members instead of 36. Answer 32 received 1/1 and changed the wrong-answer state to verified.
- Uploaded `artifacts/learning-20261004/synthetic-worksheet.png` through the real file chooser. The configured model corrected 24 x 3 = 62 to 72 and accepted 10 + 5 = 15. The provisional result survived reloading and reopening photo history.
- Started a 12-question, 36-minute topic mock. Saved answer 24 survived a page reload, and the timer continued rather than restarting. Submitted one answer with eleven blank items: result 1/12, with the submitted answer locked.
- Source question bank filtering worked. The P5 Maths filter returned one currently eligible imported question. Its original image loaded at 700 x 350 and the displayed answer was 4.
- Learning coverage updated from 0/4 to 3/4; an untouched skill remained unassessed.

## Bugs fixed during testing

1. Deterministic feedback incorrectly equated mastery eligibility with correctness, causing a zero-score answer to be labelled met. The API now derives criterion status from the score, and the UI independently uses numerical scores instead of trusting stale met labels.
2. Correct answers received misleading calculation-error language, and the Chinese parent summary claimed mastery after a single answer. The feedback now distinguishes full correctness, partial correctness and missing evidence without claiming skill mastery.
3. Recent feedback was hard-coded to an empty array. It now links to completed session feedback.
4. Scheduled skill reviews were labelled as AI grading suggestions. The labels now describe actual review records.
5. Future review dates with legacy due status were shown as due today. The display now checks the actual due timestamp against the analytics timestamp and shows the scheduled date. Date labels also omit raw timestamps.

The Go HTTP API tests passed. TypeScript, scoped ESLint and seven frontend regression tests passed. The local API was rebuilt/restarted, and the corrected feedback and dashboard were checked again in the browser.

## Remaining findings

- P5 English diagnostic is disabled because no published P5 English learning curriculum is available. Source-bank browsing and executable diagnostic content are separate datasets.
- Some imported English OCR questions have incomplete text or stray OCR tokens; current page counts must not be treated as proof of content quality.
- The mock preserves answers and its deadline, but reload currently returns to question 1 rather than the last viewed question.
- Photo grading remains provisional. This run used a clear synthetic image, not a representative handwriting evaluation or a physical phone camera.

Evidence: `artifacts/local-test-20261005/photo-result-proof.jpg`, `photo-grading-browser.jpg`, and `mock-result-browser.jpg`.
