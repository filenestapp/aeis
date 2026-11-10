---
name: Singapore Education Navigator
description: A calm, editorial family workspace for choosing schools and planning the next step.
colors:
  forest: "#123B31"
  jade: "#0B6B54"
  jade-deep: "#075340"
  orange: "#E65326"
  orange-deep: "#C9401C"
  ivory: "#F7F3EA"
  paper: "#FFFDF8"
  sage: "#E8F1EA"
  sand: "#D9D6CC"
  text: "#24312B"
  muted: "#63716A"
typography:
  display:
    fontFamily: "Noto Serif SC, Songti SC, serif"
    fontSize: "clamp(2.4rem, 5vw, 5.15rem)"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.04em"
  title:
    fontFamily: "Noto Serif SC, Songti SC, serif"
    fontSize: "clamp(1.35rem, 2.4vw, 2rem)"
    fontWeight: 700
    lineHeight: 1.25
  body:
    fontFamily: "Noto Sans SC, PingFang SC, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Noto Sans SC, PingFang SC, system-ui, sans-serif"
    fontSize: "0.78rem"
    fontWeight: 750
    lineHeight: 1.3
rounded:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.orange}"
    textColor: "#FFFFFF"
    rounded: "{rounded.xs}"
    padding: "0 16px"
    height: "42px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.jade}"
    rounded: "{rounded.xs}"
    padding: "0 16px"
    height: "42px"
  card:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
    padding: "20px"
---

# Design System: Singapore Education Navigator

## Overview

**Creative North Star: "The family decision desk"**

The product should feel like one well-kept desk where a family can lay out school choices, deadlines, evidence, and next actions without losing the thread. Public discovery and private planning share the same material language; authentication changes the density and controls, not the identity.

The design favors warm ivory space, forest-green editorial headings, restrained sage surfaces, and burnt-orange actions. Information is grouped into a small number of calm surfaces with clear next steps. Illustrations of Singapore landmarks belong to the public discovery layer; the private workspace stays quieter and evidence-led.

**Key Characteristics:**

- One action color: burnt orange is reserved for the next consequential action.
- Forest green is the navigation, title, and trust color.
- Cards are moderately rounded and softly lifted, never pill-shaped containers.
- Public and private navigation use the same type scale and active-state grammar.

## Colors

Warm ivory and paper establish a readable family workspace. Forest and jade carry trust and navigation. Orange identifies the next decision or primary action.

### Primary

- **Burnt orange** (#E65326): primary actions, active decision moments, and highlighted next steps.
- **Forest green** (#123B31): display headings, brand, and high-confidence text.
- **Jade** (#0B6B54): links, navigation, confirmed states, and supporting actions.

### Neutral

- **Warm ivory** (#F7F3EA): page background and public reading surface.
- **Paper** (#FFFDF8): cards, fields, and private workspace surfaces.
- **Sand border** (#D9D6CC): dividers and low-emphasis boundaries.
- **Slate text** (#63716A): supporting copy, metadata, and secondary labels.

### Named Rules

**The One Next Step Rule.** A surface may have many supporting links, but only one action should carry the orange treatment.

## Typography

**Display Font:** Noto Serif SC (with Songti SC and serif fallbacks)

**Body Font:** Noto Sans SC (with PingFang SC and system fallbacks)

**Character:** Editorial serif headings make the product feel human and considered; the sans body keeps controls, tables, and evidence easy to scan.

### Hierarchy

- **Display** (700, `clamp(2.4rem, 5vw, 5.15rem)`, 1.05): public hero and major planning statements.
- **Title** (700, `clamp(1.35rem, 2.4vw, 2rem)`, 1.25): page and panel titles.
- **Body** (400, 1rem, 1.5): explanations and reading content, usually limited to 65–75ch.
- **Label** (750, .78rem, 1.3): metadata, status, and compact navigation labels.

## Layout

Public pages use a centered 1420px maximum width with 32px desktop gutters and 14px mobile gutters. Private pages use a 248px navigation rail at desktop, a sticky 74px topbar, and a fixed mobile bottom navigation. Content columns collapse to one column below 900px; action groups remain full-width below 720px.

Spacing follows an 8px base rhythm with 12, 16, 24, and 32px steps. Page titles have more space above than below, and cards use 16–24px internal padding.

## Elevation & Depth

Depth is primarily tonal: ivory outside, paper inside, sage for confirmed context. Cards use a soft ambient shadow (`0 8px 26px rgba(18, 59, 49, .07)`) only to separate major surfaces. Menus and drawers use a deeper float shadow. Hard offset shadows and decorative blur are not part of the system.

## Shapes

Cards use a 16px radius, controls 8px, and small grouped surfaces 12px. Pills are reserved for compact states and filters. Borders are 1px sand; no component uses a thick colored side border to communicate status.

## Components

### Buttons

- **Primary:** burnt orange, white text, 42px height, 8px radius, 16px horizontal padding.
- **Secondary:** transparent with a jade border and jade text; fills jade on hover.
- **Quiet:** paper background with a sand border; used for non-consequential controls.
- **Focus:** a 4px orange-tinted focus ring without shifting layout.

### Cards / Containers

Major sections use paper surfaces, a 1px sand border, 16px radius, and the low ambient shadow. Nested content is separated by dividers or tonal changes rather than another stack of floating cards.

### Inputs / Fields

Fields are paper-filled with a 1px sand border, 8px radius, and a jade border plus orange-tinted focus ring on focus. Placeholder text is slate and never carries the only instruction.

### Navigation

Public navigation is a single compact top bar. Private navigation is a left rail with the same logo, label weight, and active jade/sage state; the orange inset mark identifies the current section. On mobile, the rail becomes a fixed six-item bottom bar.

## Do's and Don'ts

### Do:

- **Do** use the same button, chip, field, radius, and border tokens on public and private routes.
- **Do** keep the next consequential action orange and supporting actions jade or quiet.
- **Do** use real Singapore landmark or school imagery only where the surface needs orientation.
- **Do** preserve uncertainty language around cut-offs, evidence, and recommendations.

### Don't:

- **Don't** introduce a second palette, radius vocabulary, or navigation pattern for a new module.
- **Don't** turn every metric into a large number card.
- **Don't** use gradients or color alone to communicate status.
- **Don't** mix English developer labels into `zh-SG` user-facing copy.
