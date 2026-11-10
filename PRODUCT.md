# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Singapore and international families who need to choose schools, compare pathways, and help a child improve toward a realistic next step.

## Product Purpose

Singapore Education Navigator turns public school and admissions information into a family decision workflow: explore openly, build a student profile, compare schools, create a pathway, and connect learning evidence to the plan.

## Positioning

The product connects school choice, progression planning, and learning evidence in one loop. It explains uncertainty instead of presenting cut-offs or scores as guarantees.

## Operating Context

Public discovery is SEO/GEO-first and works without sign-in. Private routes are family-scoped, support multiple student profiles, and are used on desktop and mobile by parents and students together.

## Capabilities and Constraints

- Public school discovery, maps, comparisons, admissions guidance, calendars, news, and knowledge content.
- Private profile onboarding, planning, learning diagnostics, wrong-answer review, and stage assessment.
- Authenticated student data must remain private and no private planning route may be indexed.
- Locale paths are `zh-SG` and `en-SG`; user-facing copy must remain localized.
- Scores, cut-offs, learning evidence, and generated recommendations are references, not admission guarantees.

## Brand Commitments

The established identity uses the Singapore Education Navigator name, a forest-green editorial voice, warm ivory surfaces, burnt-orange action color, and Singapore landmark illustrations. The interface should feel trustworthy, calm, and practical rather than like an exam dashboard.

## Evidence on Hand

- Existing public homepage and school data surfaces in `web/src/components/home-planner.tsx`.
- Existing authenticated shell in `web/src/components/app-shell.tsx`.
- Existing learning and planning workflows with real PostgreSQL-backed data.
- Design prototypes in `design/prototypes/v1/desktop/`.

## Product Principles

1. Explain the next decision before showing more data.
2. Keep public exploration rich and private planning personal.
3. Make uncertainty visible without making the product feel hesitant.
4. Connect every learning action to evidence, not promises.

## Accessibility & Inclusion

The product must remain usable at 390px, 768px, and 1440px widths, preserve keyboard focus, keep body text at accessible contrast, and avoid relying on color alone for status or eligibility.
