# Planning wizard V6

The existing ivory, forest-green and orange identity is retained. The interaction is redesigned as four steps for parents preparing a P5/P6 student for secondary school. This replaces the crowded all-fields form.

1. Student profile: confirm stage, citizenship and gender. These values are saved to the existing student profile, so older profiles can complete missing fields without creating another student.
2. Goal: choose a secondary school with autocomplete, or explicitly explore without one. Select the planning preference. Do not show an empty programme control; the applicable programme appears with the computed result.
3. Evidence: enter the overall estimate, optional Standard-subject ALs and weekly available minutes. Unknown values remain unknown. A compact sidebar summarizes the profile and target. Save/continue operates on this step only.
4. Result: show the target gap and first-week actions first. Expand admission context, subject scenarios, the next week and alternative schools when needed. Existing plans open here. Adjustment revisits the earlier steps and produces an explicit preview before confirmation.

Each step has a visible numbered progress navigation, a focused title, a maximum two-column form, a back button and one primary next action. Returning to an earlier step retains in-memory input; advancing saves that step. A failed write leaves the user on the same step with the original values and retry action. No progress marker is advanced on failure. Persisted profile versions and immutable plan versions remain in use.

The legacy form submitted nine fields while the profile endpoint allowed eight. Step-specific patches contain at most three fields (four on evidence is not needed), and unknown backend failure codes are no longer used for recognized validation/version conflicts. Choosing `other` for gender leaves eligibility unconfirmed instead of filtering every school out.

The result reads the selected plan snapshot. Editing live profile fields does not silently alter a historical result. Plan recalculation and confirmation remain separate; cancelling a preview restores the saved version.

The prototype board is `design/prototypes/v1/desktop/03-planning-wizard-v6.png`, generated with the built-in image tool. Its illustrative claims, school data and checked action icons are not factual requirements: production uses actual data and does not imply tasks were completed. The original creation wizard also collects gender; this flow is the planning-time confirmation/edit surface for the same profile.

Acceptance: a legacy profile with no gender field can confirm it, advance through three steps, generate and reload a plan; profile patches remain within the endpoint limit; server failures preserve input and current step; existing plans can be edited, previewed and confirmed; unknown scores and ambiguous school names have useful states; controls remain accessible with keyboard and mobile layouts have no horizontal overflow. Student switching and account navigation remain reachable.

Implementation verified on 2026-09-07: 48 frontend tests, the Go suite, the PostgreSQL candidate test and the three-viewport browser flow passed. Actual screenshots are saved in `artifacts/planning-wizard-v6/`. The mobile step footer is fixed above app navigation; each step change restores heading focus and scroll position. The existing student/account menu remains available.
