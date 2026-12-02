# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
The author, who runs several AI coding agents at once inside Herdr and needs to see at a glance which agent needs them, which is working, and which is done, then jump into its terminal, files or usage. The repo is also shared with other Herdr users, who install the layout and mods from it (see README.md for the sync workflow).

## Product Purpose
herdr-glass-plus is a personal Herdr layout built on top of herdr-glass: the glass look plus an agent board, a file explorer with an editor, a usage panel and a full usage dashboard, so the whole agent workflow stays inside Herdr. Success is that attention goes to the agent that needs a human, and nothing needs a second window.

## Positioning
Stock Herdr and plain herdr-glass have no status-based view of agents. This layout adds an agent kanban board (Needs you / Done / Working / Idle, with the selected card's live terminal beside it), a different left sidebar (spaces and agents, a clone of better-sidebar whose Agents section folds), a Usage tab and usage dashboard, and slight icon changes, all while keeping the herdr-glass design language.

## Operating Context
Herdr is a native desktop app. A layout is a JSON file plus mods, which are JavaScript files with SVG icons that render through Herdr's gpui-based kit (`gpui-kit`, `gpui-base`, `herdr`), not through a browser. Mods live in `mods/<name>/` with a `mod.json` and `main.js`; the repo mirrors the Herdr home (`~/.config/herdr-app`). Work is edited in this repo and pushed with `scripts/sync.sh`; Herdr hot-reloads a mod when its files change and keeps the old version if a save is broken. Mods the layout does not own: `herdr-glass-chrome`, `herdr-glass-status` (install herdr-glass first), and Herdr's shipped `changes` and `pane`.

## Capabilities and Constraints
- Mods owned here: `glass-plus-sidebar`, `glass-plus-tabs` (Board, Files, Changes, Usage buttons), `glass-plus-usage`, `usage-dashboard`, `glass-board`, `glass-agent-head`, `glass-files`, `glass-editor`.
- New mod folders: write `mod.json` before `main.js`, or Herdr docks the new mod into the layout.
- `usage-dashboard/limits.js` is a copy of `glass-plus-usage/data.js` and the two must be kept in sync.
- Files Herdr writes into mod folders (`gpui-kit.d.ts`, `jsconfig.json`) are not ours and are git-ignored.
- Platform note: the schema offers only web, ios, android or adaptive. Recorded as `web` (the author confirmed) because mods are JS + SVG + flexbox-style layout; the product is really a desktop app drawn natively by Herdr, so browser-only guidance (URLs, responsive breakpoints, viewport screenshots) does not apply.

## Brand Commitments
Inspiration repos are only inspiration: always keep the existing herdr-glass design language. Quiet and minimal: icons are monochrome and shape-only, rows carry minimal information, and git status shows only as filename text color (no letters, badges or dots).

## Evidence on Hand
Working mods and a layout in this repo, and README.md. No screenshots, user research, testimonials or usage numbers are recorded; future work must not invent any.

## Product Principles
- Attention first: surface which agent needs the human before anything else.
- Stay inside Herdr: board, files, editor and usage should never send the user to another window.
- Inherit, don't replace: extend the herdr-glass language; additions should look like they were always there.
- Quiet by default: show less, color text instead of adding badges, and explain options in plain terms.
- Safe to share: mods must reload cleanly, and a broken save must never take down the running layout.
