# Planning and learning execution cycle

This delivery continues the remaining P04 execution and learning-runtime work after the V6 planning wizard. It does not claim completion of the entire multi-phase product roadmap.

## Delivered behavior

- A current saved plan displays live execution tasks backed by the existing task records. Historical versions and unconfirmed previews do not expose live task writes.
- Profile confirmation and worked-example review use explicit user confirmation; subject learning tasks are completed by submitting their linked session.
- Starting a task validates subject, session type, knowledge point and family/student scope. Repeated starts with new request keys resume the existing open session under a task lock.
- Task progress is shared by the plan result and the student daily view. Feedback links lead back to plan review. New plan snapshots store the 30-day completed-session baseline to detect later learning updates.
- Standalone diagnostics no longer require an education goal. An absent goal remains NULL; the runtime does not create a synthetic admissions goal.
- Curriculum availability and new session creation use the student's current stage. The local published catalog currently contains P6 Math, English and Science; P5 is explicitly unavailable rather than assigned P6 content.
- Manual task updates lock the task and membership rows and retain expected-version and idempotency controls. A learning task cannot be manually checked off as a substitute for submission.
- The learning center binds only compatible subject tasks and excludes profile-confirmation tasks from its subject recommendation. User-facing generated task titles are localized.
- Incorrect deterministically graded answers now create a family-scoped wrong-answer record with the original response, correct answer, score, error classification placeholder, knowledge point, next retest date and event history. Duplicate attempts update the same record without losing its first-error timestamp.
- The wrong-answer library is a private first-class route. It filters by lifecycle and subject, exposes the next retest date, allows an explanation to be acknowledged, launches a same-knowledge-point reassessment when approved content exists, and only marks a record resolved through an explicit action. Updates use optimistic version checks and idempotency keys.
- Assessment forms now have an immutable paper/form/section/item manifest. The learning center exposes a published online stage-check form only when it matches the student's current stage; starting it records the form ID on the session and uses the fixed item order rather than a diagnostic query. The paired print form is stored with the same parity key for the next print-delivery slice.

## Interaction and prototype

The V6 four-step wizard remains in place. Its saved result adds the execution list and live learning evidence; the two-week estimate remains expandable reference material. The execution prototype is `design/prototypes/v1/desktop/04-plan-execution-v7.png`. The wrong-answer library prototype is `design/prototypes/v1/desktop/05-wrong-answer-library-v8.png`, and the stage-assessment learning-centre prototype is `design/prototypes/v1/desktop/06-learning-stage-assessment-v9.png`. Illustrative dates, admissions examples and scores in generated images are not implementation data.

## Data boundaries

Task completion records an activity, not mastery or a PSLE AL conversion. Mastery continues to use eligible confirmed grading evidence. A wrong-answer state is learning workflow evidence, not a mastery claim; only a passed reassessment changes the record to `verified`, while `resolved` is an explicit family action. Reassessment can be launched as a bound learning task; automated multi-subject bottleneck ranking and a complete longitudinal teaching model remain future work.

Migrations `051_wrong_answers.sql` and `052_assessment_forms.sql` add the wrong-answer/event history and immutable assessment manifest tables while reusing the existing task, session, attempt, grading and knowledge-node records. The current published form is explicitly an internal three-question Alpha stage check, not a complete PSLE paper. A plan's academic cutoff calculation is unchanged by the completed-session counter.

## Remaining product work

1. Published, reviewed P5 content and a grade-specific diagnostic blueprint. The current P6 seed runtime is not the collected SGExam whole-paper corpus.
2. Whole-paper online/print assessment and unseen-question retest selection. The stable paper manifest, online stage-check path and paired print identity are now in place; the runtime still needs a complete approved paper and print artifact generation/result-recovery flow.
3. More complete subject-specific bottleneck ranking and learning-driven plan review, including evidence windows and validation before declaring an intervention resolved.
4. General student profile management/history outside the planning confirmation step; private family calendar and detailed plan-version diff.
5. Real billing adapter and entitlement lifecycle; provider delivery and storage cleanup production verification.

## Validation plan

PostgreSQL integration covers assessment-form listing, fixed-form session creation, standalone diagnosis, task binding, repeated-start reuse, manual completion rejection, answer submission, automatic task completion, closed task rejection, cross-family denial and P5/P6 separation. Browser regression covers the four-step plan plus task start/resume, multi-question submission, feedback, returned learning evidence, wrong-answer library and stage-check start at mobile/tablet/desktop sizes.

Verified in the final build: Go suite passed; TypeScript, lint, production build and 49 frontend tests passed; the task execution browser flow passed at 390, 768 and 1440 px, including the wrong-answer library and stage-check entry. The browser run also uncovered and fixed the hidden mobile next-question action and the daily view's missing client-component boundary. Screenshots are saved in `artifacts/planning-execution-v7/`. API health and public frontend returned 200; the unauthenticated plan returned its expected 307 sign-in redirect.
