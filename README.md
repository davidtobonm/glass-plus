# herdr-glass-plus

A personal Herdr layout built on top of [herdr-glass](https://herdr.dev/layouts): the glass look plus an agent board, a file explorer with an editor, and a usage panel with a full usage dashboard.

The repo is laid out like the Herdr home (`~/.config/herdr-app`), which is how Herdr layouts and mods are shared:

```
layouts/herdr-glass-plus.json   the layout
mods/<name>/                    the mods this layout owns
scripts/sync.sh                 copies the repo into the Herdr home
```

## Mods

| Mod | What it is |
| --- | --- |
| `glass-plus-sidebar` | Spaces and agents lists (clone of better-sidebar); the Agents section folds to its heading |
| `glass-plus-tabs` | Tab bar with Board, Files, Changes and Usage buttons |
| `glass-plus-usage` | Agent Usage panel: subscription limits, refreshed on the clock's 5-minute marks |
| `usage-dashboard` | Usage dialog ("Details"): limits, earlier weeks, models, agent types, projects, calendar |
| `glass-board` | Agent board: Needs you / Done / Working / Idle columns, live terminal of the selected card |
| `glass-agent-head` | Header above the board's terminal |
| `glass-files` | File explorer |
| `glass-editor` | File editor pane opened from the explorer |

It also uses mods it doesn't own: `herdr-glass-chrome` and `herdr-glass-status` (from herdr-glass, install that first) and Herdr's shipped `changes` and `pane`.

`usage-dashboard/limits.js` is a copy of `glass-plus-usage/data.js`: keep them in sync.

## Workflow

Edit files here, never in `~/.config/herdr-app` directly, then:

```bash
scripts/sync.sh          # push to Herdr; it reloads the mods and the script runs herdr-app check
scripts/sync.sh status   # what differs between the repo and Herdr
scripts/sync.sh pull     # bring back an edit someone made directly in Herdr
```

Herdr reloads a mod as soon as its files change. A broken save keeps the old version running, so the push checks every changed mod and fails if `herdr-app status` reports errors.

New mod folders: write `mod.json` before `main.js`, or Herdr docks the new mod into the layout.
