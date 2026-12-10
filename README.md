# herdr-glass-plus

A personal Herdr layout built on top of [Herdr Glass](https://github.com/noah4520/herdr-glass): the glass look plus an agent board, a file explorer with an editor, and a usage panel with a full usage dashboard.

![herdr-glass-plus](preview.png)

| Usage dashboard | Files |
| --- | --- |
| ![Usage dashboard](docs/usage-dashboard.png) | ![Files](docs/files.png) |

The screenshots use made-up projects, agents and usage. [RECIPE.md](RECIPE.md) describes the whole layout, enough to build it from scratch.

The repo is laid out like the Herdr home (`~/.config/herdr-app`), which is how Herdr layouts and mods are shared:

```
layouts/herdr-glass-plus.json   the layout
mods/<name>/                    the mods this layout owns
scripts/sync.sh                 copies the repo into the Herdr home
scripts/demo/                   screenshots with made-up data
orca-glass-plus/                the same look for Orca, as an Orca theme plugin
```

For Orca, see [orca-glass-plus/README.md](orca-glass-plus/README.md).

## Mods

| Mod | What it is |
| --- | --- |
| `glass-plus-sidebar` | Spaces and agents lists (copy of [Better Sidebar](https://github.com/munza/herdr-mods)); the Agents section folds to its heading |
| `glass-plus-tabs` | Tab bar with Board, Files, Changes and Usage buttons |
| `glass-plus-usage` | Agent Usage panel: subscription limits, refreshed on the clock's 5-minute marks |
| `usage-dashboard` | Usage dialog ("Details"): limits, earlier weeks, models, agent types, projects, calendar |
| `glass-board` | Agent board: Needs you / Done / Working / Idle columns, live terminal of the selected card |
| `glass-agent-head` | Header above the board's terminal |
| `glass-files` | File explorer |
| `glass-editor` | File editor pane opened from the explorer |

It also uses mods it doesn't own: `herdr-glass-chrome` and `herdr-glass-status` (from [Herdr Glass](https://github.com/noah4520/herdr-glass), install that first) and Herdr's shipped `changes` and `pane`.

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

### Screenshots

```bash
scripts/demo/run.sh          # retake preview.png and docs/*.png with made-up data
```

It opens a second Herdr window with its own home and terminal core, so none of your spaces, terminals or usage history show up. It fills that window with mock projects, stand-in agents that report each status, and four months of generated usage. It then takes the screenshots and closes the window. `start`, `shoot` and `stop` run one step at a time, if you want to look at the window yourself first. Look at the pictures before committing them.

## Credits

- [Herdr Glass](https://github.com/noah4520/herdr-glass) by Noah Chen: the layout, the tab bar and the look this all builds on.
- [Herdr Mods](https://github.com/munza/herdr-mods) by Tawsif Aqib: Better Sidebar, used as is for the spaces and agents lists.
- [Herdr Power Tools](https://github.com/stefanoginella/herdr-powertools) by Stefano Ginella: its Agent Usage inspired the dashboard's headline, week strips, forecast and earlier weeks.
- [herdr-insights](https://github.com/GaganSD/coding-agent-toolkit/tree/main/herdr-insights) from coding-agent-toolkit: inspired the dashboard's filters, models chart and year calendar.
- [Herdr](https://herdr.dev): the shipped `files` mod behind the explorer, and the agent icons the dashboard's logos are drawn from.

## License

herdr-glass-plus's own work is [MIT](LICENSE). The layout and the cloned mods are derived from Herdr Glass ([MIT](licenses/herdr-glass-MIT.txt)), Herdr Mods and the [Herdr app](https://github.com/herdrdev/herdr-app) ([Apache-2.0](licenses/Herdr-Apache-2.0.txt)); [NOTICE](NOTICE) lists them and what was changed. Icons are from [Lucide](https://lucide.dev) ([ISC](licenses/Lucide-ISC.txt)) and LobeHub ([MIT](licenses/LobeHub-MIT.txt)). herdr-glass-plus is a community layout, not affiliated with or endorsed by Herdr.
