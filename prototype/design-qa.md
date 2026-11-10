# Design QA

- Source visual truth: `/Users/USER/work/ai.prompt/aeis/prototype/reference-design.png`
- Implementation screenshot: `/Users/USER/work/ai.prompt/aeis/prototype/qa-desktop-final.png`
- Full-view comparison: `/Users/USER/work/ai.prompt/aeis/prototype/qa-comparison-final.png`
- Mobile evidence: `/Users/USER/work/ai.prompt/aeis/prototype/qa-mobile-clip.png`
- Viewport: 1440 × 1024 desktop; 390 × 844 responsive check
- State: Primary / local P1 family / postcode 560123 / 2027 P1

**Findings**

- No actionable P0, P1, or P2 mismatches remain.
- [P3] The implementation brand mark is optically smaller than the mark in the generated source. This is acceptable for the working header because its simplified generated lion/book mark remains clear at 48 px.
- [P3] The implementation map is intentionally lower contrast than the source map. It keeps the overlaid school and home pins more readable and remains within the selected cream/jade visual direction.

**Required fidelity surfaces**

- Fonts and typography: Noto Serif SC is used for display and brand typography; Noto Sans SC is used for interface copy. Heading scale, weight contrast, wrapping, and compact UI labels follow the source. Chinese text renders with no missing glyphs or truncation.
- Spacing and layout rhythm: desktop uses the same hero-over-two-column composition, planner/result proportions, restrained radii, light borders, and footer rhythm as the source. The full primary task fits in the 1440 × 1024 viewport.
- Colors and visual tokens: warm cream base, forest green information hierarchy, terracotta CTA, pale jade contextual surface, and navy result ranks match the source direction. Interactive states retain accessible contrast.
- Image quality and asset fidelity: custom brand mark, family illustration, and Singapore map are real generated raster assets with matching art direction. Assets are sharp at their target slots; no placeholder, custom SVG, CSS illustration, or emoji substitution is present.
- Copy and content: primary, international P1, AEIS, DSA, Poly, and university labels are coherent with the stage-aware product model. P1 demand is not mislabeled as PSLE COP, and admissions disclaimers avoid claiming guaranteed entry.
- Icons: Phosphor supplies one consistent icon family. Icons align to controls and preserve readable stroke weight at desktop and mobile sizes.
- Interaction and accessibility: semantic buttons expose pressed state, fields have labels, focus-visible treatment is present, image alt text is set, reduced-motion is respected, and the 390 px layout has no horizontal overflow.

**Primary interactions tested**

- Switched from Primary to Secondary and verified the COP / DSA / CCA result context.
- Selected the DSA persona and verified the strength-specific planning fields.
- Generated a plan and verified the updated success state.
- Saved and unsaved a school through the accessible favorite control.
- Verified invalid four-digit postcode disables the CTA and six-digit postcode enables it.
- Switched to Poly and University and verified programme, tuition, pathway, IGP, and career contexts.
- Checked browser console after interaction testing: no warnings or errors.
- Checked 390 px responsive layout: no horizontal overflow; stage and persona controls remain usable.

**Focused region comparison evidence**

No extra crop was required. At native 1440 × 1024, the combined comparison keeps the header, hero, stage cards, persona buttons, form controls, map pins, result rows, and footer copy readable. The separate 390 × 844 clip covers the responsive control anatomy.

**Comparison history**

- Pass 1: source and first desktop implementation were combined in `qa-comparison-1.png`. No P0/P1/P2 visual issue was found, so no visual fix loop was required.
- Final pass: interactions and responsive layout were exercised, then the primary state was recaptured as `qa-desktop-final.png` and recombined in `qa-comparison-final.png`. Earlier fidelity remains intact and console output is clean.

**Follow-up polish**

- Consider slightly enlarging the brand mark if future navigation becomes taller.
- Replace prototype result arrays with live API responses once the database service layer is introduced.

final result: passed
