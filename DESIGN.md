---
name: herdr-glass-plus
description: Translucent dark glass panels over a wallpaper, a status-first agent board, and quiet monochrome chrome for running many coding agents inside Herdr.
colors:
  accent-lime: "#a7e085"
  done-sage: "#8cc27d"
  text-foreground: "#d2d4d8"
  text-muted: "#ffffffb3"
  text-dim: "#8d8f93"
  glass-panel: "#15171d40"
  glass-board: "#15171d66"
  terminal-frame: "#21252bbf"
  popover-ink: "#1a1c22eb"
  surface-ink: "#24272ef7"
  hairline: "#ffffff1f"
  hairline-soft: "#ffffff14"
  hairline-strong: "#ffffff26"
  tint-hover: "#ffffff1a"
  tint-raised: "#ffffff1c"
  tint-selected: "#ffffff24"
  avatar-teal: "#22a99a"
  avatar-orange: "#e3814f"
  avatar-blue: "#5b8def"
  avatar-violet: "#8b7cf6"
  avatar-green: "#3fae6a"
  avatar-rose: "#d9649a"
typography:
  display:
    fontFamily: "MesloLGM Nerd Font Mono, monospace"
    fontSize: "20px"
    fontWeight: 400
    lineHeight: 1.12
  headline:
    fontFamily: "MesloLGM Nerd Font Mono, monospace"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.12
  title:
    fontFamily: "MesloLGM Nerd Font Mono, monospace"
    fontSize: "12.5px"
    fontWeight: 500
    lineHeight: 1.12
  body:
    fontFamily: "MesloLGM Nerd Font Mono, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.12
  label:
    fontFamily: "MesloLGM Nerd Font Mono, monospace"
    fontSize: "11.5px"
    fontWeight: 400
    lineHeight: 1.12
  caption:
    fontFamily: "MesloLGM Nerd Font Mono, monospace"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.12
rounded:
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "12px"
  panel: "16px"
spacing:
  hairline: "1px"
  xs: "4px"
  sm: "8px"
  md: "10px"
  lg: "14px"
components:
  panel-glass:
    backgroundColor: "{colors.glass-panel}"
    rounded: "{rounded.panel}"
    padding: "10px"
  board-card:
    backgroundColor: "{colors.tint-raised}"
    textColor: "{colors.text-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    height: "88px"
    padding: "9px 11px"
  board-card-selected:
    backgroundColor: "{colors.tint-selected}"
  board-card-hover:
    backgroundColor: "{colors.tint-hover}"
  icon-button:
    backgroundColor: "{colors.glass-panel}"
    textColor: "{colors.text-dim}"
    rounded: "{rounded.sm}"
    size: "24px"
  icon-button-hover:
    backgroundColor: "{colors.tint-hover}"
    textColor: "{colors.text-foreground}"
  chip:
    backgroundColor: "{colors.tint-hover}"
    textColor: "{colors.text-muted}"
    typography: "{typography.caption}"
    rounded: "{rounded.xs}"
    height: "18px"
    padding: "0 6px"
  input-field:
    backgroundColor: "{colors.tint-hover}"
    textColor: "{colors.text-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: "28px"
    padding: "0 8px"
  menu:
    backgroundColor: "{colors.popover-ink}"
    textColor: "{colors.text-foreground}"
    rounded: "{rounded.lg}"
    padding: "4px"
  tree-row:
    textColor: "{colors.text-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: "26px"
---

# Design System: herdr-glass-plus

## Overview

**Creative North Star: "The Frosted Control Room"**

A wallpaper shows through floating panes of dark, translucent glass, and each pane watches something: the spaces and agents in the sidebar, the board of who needs you, the files and usage on the right. It is a control room for many agents at once: dense, calm, and lit only where something needs a person. The terminal stays the star; everything else recedes.

The system extends herdr-glass and never replaces it. Chrome is monochrome and shape-only; text color does the talking (dim by default, bright on hover, a faint lighter tint when selected). Color is reserved for meaning: agent status, git state on a filename, and usage level. Panels are generous and soft (16px corners, 10px gutters) while the items inside them stay compact and quiet.

**Key Characteristics:**
- Floating glass cards over a full-window wallpaper, separated by 10px gutters.
- Monochrome shape-only icons; no badges, letters or dots for state that a text color can carry.
- One monospace face (MesloLGM Nerd Font Mono) at small sizes, 11 to 13px inside panels.
- Status-first: the Needs you column and a blocked card's tinted border are the loudest things on screen.
- Colors resolve from Herdr's theme at runtime; the layout pins the glass palette.

## Colors

Cool charcoal glass, white-alpha hairlines and tints, one soft lime accent. Hex values below are the layout's pinned palette (`layouts/herdr-glass-plus.json`); status and ANSI colors come from the active Herdr theme (`graphite` in dark mode) and are described, not pinned.

### Primary
- **Soft Lime** (#a7e085): the single accent. Used as the focus ring on the terminal frame (1.5px) and nowhere decorative.

### Secondary
- **Done Sage** (#8cc27d): the finished-agent status color.

### Tertiary
- **Space Avatar Palette** (#22a99a teal, #e3814f orange, #5b8def blue, #8b7cf6 violet, #3fae6a green, #d9649a rose): the only saturated colors in the chrome. Each space keeps one across the sidebar, board and dashboard, with a white 10px bold initial on a 4 to 5px rounded square.

### Neutral
- **Foreground Fog** (#d2d4d8): primary text and the selected or hovered state of dim text.
- **Muted White** (#ffffffb3): secondary text, icons at rest.
- **Dim Graphite** (#8d8f93): tertiary text, counts, ages, icons at rest in rows.
- **Glass Panel** (#15171d40): the standard card fill for sidebar, tab bar, right panel and status bar. The wallpaper shows through.
- **Glass Board** (#15171d66): the board's card, slightly denser than a panel so cards read over a busy wallpaper.
- **Terminal Frame** (#21252bbf): the terminal pane behind the live agent.
- **Popover Ink** (#1a1c22eb) and **Surface Ink** (#24272ef7): near-opaque fills for menus and overlays.
- **Hairline** (#ffffff1f, soft #ffffff14, strong #ffffff26): every border. Hover is #ffffff1a, raised #ffffff1c, selected #ffffff24.
- **Status colors (theme)**: blocked (Needs you), working, done, idle. Git status on file names borrows ANSI colors: modified yellow (ansi3), new green (ansi2), deleted and conflict red (ansi1), ignored dim.

### Named Rules
**The Text-Color Rule.** State is shown by text color, not by badges, letters or dots. A modified file is a yellow name; it never gets an "M".

**The Rare Accent Rule.** Soft Lime appears only as a focus ring. Everything else that needs to stand out uses status color, and only when a status exists.

## Typography

**Display Font:** MesloLGM Nerd Font Mono (with system monospace)
**Body Font:** MesloLGM Nerd Font Mono
**Label/Mono Font:** same; there is one family everywhere

**Character:** A single Nerd Font monospace keeps the chrome coherent with the terminals beside it and carries glyphs without icon fonts. Hierarchy comes from size and brightness, not from a second typeface.

### Hierarchy
- **Display** (400, 20px, 1.12): dashboard headline numbers only.
- **Headline** (500, 15px): dashboard section titles.
- **Title** (500, 12.5px): space names on cards, panel headers (12px medium).
- **Body** (400, 13px): card titles, file names, menu items.
- **Label** (400, 11.5px): secondary lines, inputs, filter text.
- **Caption** (400, 10.5 to 11px): ages, counts, chips, hints.

### Named Rules
**The Brightness-Is-Rank Rule.** Rank is foreground, muted, dim, in that order. Do not add weight or size to rank something; add brightness.

## Layout

A window of floating cards, padded 10px, with 10px gutters. Left to right: a 250px sidebar (46px brand strip, flexible lists, 37px footer), then a column holding a 42px tab bar, the work body, and a 30px status bar. The work body is a center stack (the tabs' panes, or the agent board over/beside its live terminal) and a right panel of Files, Changes or Usage (resizable, 280 to 900px).

The board comes in two orientations: columns side by side on top (320px tall) or stacked sections on the left (340px wide). Cards are a fixed 88px tall with a 6px gap; each column shows two rows by default (1 to 6 adjustable) and scrolls beyond. Terminal padding is 14px vertical, 16px horizontal.

Rhythm inside panels: 14px side padding, 8px gaps between related items, 4px for tight clusters, 1px hairlines between sections. Row heights: 26 to 28px for list rows, 24px for icon buttons, 18px for chips, 22px for column headings.

## Elevation & Depth

Hybrid, and deliberately limited. Big panels float: soft shadows (`lg` on the sidebar, board and right panel; `md` on the tab bar) lift them off the wallpaper. Everything inside a panel is flat and changes by tint: hover raises the fill to #ffffff1a, selection to #ffffff24. Menus and popovers use near-opaque Popover Ink with a small shadow so they stay legible over any wallpaper.

### Named Rules
**The Shadows-Only-On-Panels Rule.** Items inside a panel never get their own shadow; they respond with a tint change. Shadows belong to the 16px glass cards.

## Shapes

Soft corners that step down with scale: 16px glass panels, 12px status bar, 10px cards and menus, 8px inputs and tab pills, 6 to 7px buttons and controls, 4 to 5px chips and avatars. Pills (radius = half the height) are used only for usage bars and the board's status dot (7px circle). Borders are always 1px hairlines; the one exception is the 1.5px accent ring on a focused terminal.

## Components

Soft and roomy at the panel level, compact in the rows: generous corners and gutters around small, quiet items.

### Panels (glass cards)
- **Shape:** 16px radius (status bar 12px), 1px Hairline border, Glass Panel fill, `lg` or `md` shadow.
- **Header:** 42px strip with a bottom hairline, 14px side padding, dim label.

### Agent Board Card
- **Shape:** 10px radius, 88px tall, padding 9px 11px, 1px border.
- **Content:** three lines on an 18px rhythm: space avatar, name and folder or branch hint, a machine chip and the pane address; the agent's title in 13px foreground; program icon, name and age in dim 11px.
- **States:** rest is Raised tint; hover is the hover tint; selected is the selected tint with a brighter input-colored border; a Needs-you card carries a status-tinted border at about 33% alpha.

### Icon Buttons and Controls
- **Shape:** 24px square, 7px radius (tab pills 8px, 26px tall).
- **Rest:** dim, no fill. **Hover:** hover tint and foreground text. Icons are monochrome, shape-only SVG (Lucide-style, 2px stroke, round caps) at 12 to 14px.

### Chips
- **Style:** 18px tall, 6px side padding, 4 to 5px radius, hover-tint fill, 10.5px muted or dim text. Used only for facts like a machine name or pane address.

### Inputs / Fields
- **Style:** 28px tall, 8px radius, hover-tint fill, hairline border, 12.5px text.

### File and Agent Rows
- **Style:** 26 to 28px rows, 7 to 8px radius. A 12px chevron and 14px monochrome icon sit before the name. Git state is the name's text color only. Selected rows take the Raised tint.

### Usage Bars
- **Style:** 6 to 7px tall pills on a 18% tint of their own color; fill is green below 50%, yellow from 50%, red from 80% (theme ANSI colors).

### Menus
- **Style:** Popover Ink, 10px radius, 4px padding, 1px hairline, 31px items with 9px gap and 12.8px text.

## Do's and Don'ts

### Do:
- **Do** keep chrome monochrome: dim at rest, foreground on hover, a faint tint when selected.
- **Do** show git state only as filename color and agent state only as column placement and a status tint.
- **Do** read colors from Herdr's `theme()` tokens so the layout follows the user's theme; pin hex values only in the layout palette.
- **Do** use the step-down radius scale (16, 12, 10, 8, 6 to 7, 4 to 5) and 10px gutters between glass cards.
- **Do** design for wallpaper variability: fills stay translucent and borders stay hairline white-alpha.

### Don't:
- **Don't** replace the herdr-glass language when taking inspiration from other repos; inspiration informs, it does not restyle.
- **Don't** use colorful or Material-style file icons; icons are shape-only.
- **Don't** add letters, badges or dots to rows for state a text color can carry.
- **Don't** give items inside a panel their own shadow, or introduce a second typeface.
- **Don't** use Soft Lime for anything but the focus ring.
