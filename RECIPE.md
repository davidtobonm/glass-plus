# Herdr Glass Plus

Herdr Glass with more to do in it. The window is still frosted glass cards over a forest picture. It adds an agent board where every agent is a card in a column by status, with the selected agent's live terminal under it. There is also a file explorer that colors names by git status and opens files in an editor pane beside the agents. On the right, a usage panel shows how much of each subscription's limits is used, and its Details button opens a large usage dashboard.

![Herdr Glass Plus](preview.png)

## What you see

Left to right, inside 10px of padding with 10px gaps, over `backgrounds/Forest.jpg` (cover):

- **Sidebar**, 250px wide (44 to 480, resizable), a glass card: `#15171d40` background, 1px `#ffffff1f` border, 16px radius, large shadow.
  - **Brand row**, 46px: Herdr's mark and name, search, and the sidebar fold. The window drags from it.
  - **Lists:** Spaces with each space's tabs and agents under it. Each space has a colored letter avatar and each agent row has its program icon, its title, its age (`<1m`) and its status. Below them is the Agents list, grouped into Needs you, Done, Working and Idle with counts. The Agents heading folds the whole list.
  - **Footer**, 37px: settings, appearance and a Usage button.
- **Work column:**
  - **Tab bar**, 42px, a glass card (`#15171d40`, 16px radius). It shows the active space's tabs as pills, each with its agent's icon and status (spinner, red dot). On the right are `+`, Board, Files, Changes and Usage buttons. The button whose view is showing gets the `selected` fill `#ffffff24`.
  - **Center**, one of three views:
    - **main:** the tab's panes, each with a 30px header (program icon, name, `~/folder`) and the terminal. Terminal text is in MesloLGM Nerd Font Mono 14, line height 1.12, padding 14×16. The focused pane has a green accent border, `#a7e085`.
    - **board-h** (board on top): a 320px glass card `#15171d66` with "Agent board" and a count, Rows − 3 +, a sort (Recent / A–Z) and an orientation toggle. Below the controls are four columns: Needs you (red dot), Done (green), Working (amber), Idle (grey). Each card shows the space avatar and name, the agent's title, its program and age, and its terminal address (`t6`) in a small pill. A Needs you card has a red-tinted border. Under the board card is the focused agent's terminal in a `#21252bbf` frame with a 30px header.
    - **board-v** (board on the left): the same board stacked as sections in a 340px column, with the terminal to its right.
  - **Right panel**, at least 280px (up to 900), a glass card. It holds one of three views:
    - **Files:** a "Filter files" field over the focused pane's folder as a tree. Git status shows only as the color of each name, and folders take their contents' color.
    - **Changes:** Herdr's shipped `changes` mod.
    - **Agent Usage:** one section per agent (Claude, OpenCode, Antigravity) and one block per account (label · plan, email).
      - 5h and 7d bars, each with "N% used" and a reset countdown (`↻ 2h 13m`).
      - A fold line "6 open sessions · context up to 63%".
      - The footer reads "Updated HH:MM · every 5 min" and has a Details button.
- **Status bar**, 30px, a 12px-radius glass card: "This computer", the branch, "N agents · 1 needs you" in red, and `⌘⇧P commands`.

The **Usage dialog** covers 90% of the window, on a dark `#1a1c22eb` surface. Top to bottom:
- A headline: "Claude Code is heading for 69%." with a pace word (On pace / Tight) and "Spending 9.9%/day — up to 21%/day would still last until Fri 19:04".
- **Worth a look:** suggestions from the limits and the last 7 days.
- **Limits:** the week as one bar split by project (each segment labeled with its share), the day ticks Sat to Fri, a "now" mark and the projected end. Below it are the 5h line and the account line.
- **Earlier weeks:** one row per week with seven small per-day bars, colored by share. Rows near 100% turn red and estimates are marked `≈`.
- **Last hour:** projects with their tokens and %/h.
- **Filters:** 24 hours / 7 days / 30 days / All, Provider and Model. Everything below them follows the filters:
  - totals with their change against the period before (tokens, input, output, cache write and cache read, requests, `≈$` at API list prices);
  - What changed;
  - Models, with brand-colored logos and a ranking;
  - Agent type × model;
  - Projects;
  - a year calendar with a By hour grid.

## How it behaves

- **Agent status:**
  - **Working** shows an amber spinner.
  - **Blocked** shows a red dot and a red "Needs you" pill on the sidebar row, a red-tinted board card, and a toast ("Claude Code needs you · space / tab").
  - **Done** shows a green dot until you look at it; then it becomes **Idle**, a grey ring.
  - A space and a tab take their most urgent agent's status: blocked > done > working > idle.
- **Board:** click a card to show its terminal under the board. Double-click it to open its tab. Rows ± (1 to 6) sets how many cards a column shows; past that it reads "N cards · scroll to see all". The sort and the orientation are shared settings (`board.sort`, `board.orientation`). A click on any tab pill goes back to `main`.
- **Panel buttons:** Files, Changes and Usage show that view, and clicking the shown one hides the panel. The choice is remembered per space.
- **Files:** typing filters the tree. Arrow keys move the selection and Enter opens the file. Right-click gives Open, New file, New folder, Rename, Duplicate, Copy path, Copy relative path, Reveal in Finder and Move to Trash. Opening a file splits an editor pane to the right of the agent, with one tab per file.
- **Editor:** `cmd-s` saves and `cmd-f` finds (`cmd-g` / `cmd-shift-g` go to the next or previous match, Escape closes the search). A save writes only if the file on disk is still what was read; otherwise a bar offers Reload or Overwrite. Binary files and files on other machines open read-only.
- **Usage panel:** it refreshes on the clock's 5-minute marks (10:00, 10:05…). It warns once per threshold (80%, 95%) per reset window.
- **Usage dialog:** it opens from Details, from the footer's Usage button, or from the palette ("Usage dashboard"). The refresh button re-reads the history. Filters change every card below them.

## Built from

- **Layout** `layouts/herdr-glass-plus.json`, cloned from Herdr Glass's `herdr-glass` (Herdr 0.1.18): `row#root` (theme herdr-glass / graphite, transparent `canvas` and `chrome`, accent `#a7e085`, `titlebar: none`, traffic lights at 24,26).
  - `column#sidebar`
    - `#brand` = `herdr-glass-chrome`
    - `#sidebar-lists` = `glass-plus-sidebar {view: "lists"}`
    - `#sidebar-footer` = `glass-plus-sidebar {view: "footer"}`
  - `column#work`
    - `row#tabs`: `#tab-strip` = `glass-plus-tabs`
    - `row#work-body`
      - `stack#center`
        - `#main` = `{tab: "active"}` with pane headers from `pane`
        - `column#board-h`: `glass-board {orientation: "h"}` + `glass-agent-head` + `{agent: "focused"}`
        - `row#board-v`: the same pieces, vertical
      - `column#panel` > `stack#panel-body`: `glass-files`, `changes`, `glass-plus-usage`
    - `#status` = `herdr-glass-status`
- **Mods of its own:** `glass-plus-sidebar` (Better Sidebar 3.10.0 from munza/herdr-mods), `glass-plus-tabs`, `glass-board`, `glass-agent-head`, `glass-files`, `glass-editor`, `glass-plus-usage` and `usage-dashboard` (a dialog overlay, 0.9 × 0.9).
- **From elsewhere:** `herdr-glass-chrome` and `herdr-glass-status` from Herdr Glass, and Herdr's shipped `pane` and `changes`.
- **Commands:**
  - The tab bar switches views with `layout.select {stack: "center" | "panel-body", child}`, `layout.show` and `layout.hide {id: "panel"}`.
  - The explorer opens the editor with `pane.split {direction: "right", mod: "glass-editor", props: {tab}}` plus shared `glass-editor.open`.
  - The board uses `agent.focus` and `tab.select`.
- **Programs it runs:**
  - `git` (Files: status, including ignored files);
  - `node` (`usage-dashboard/collect.mjs` reads Claude Code transcripts under `~/.claude/projects/**`, including `subagents/*.meta.json` for agent types);
  - `sqlite3 -readonly` (OpenCode's `opencode.db` and Antigravity's databases).
- **Files it reads outside its folder:** `~/.claude/projects`, `~/.local/state/herdr-agent-usage/*.json` (the limits), `~/.local/share/opencode/opencode.db`. It keeps its own history cache in `~/.local/state/herdr-usage-dashboard/`. Nothing reaches the network.
- **Art:** Lucide glyphs, and brand logos redrawn from Herdr's bundled agent icons (LobeHub, MIT).

## Watch out

- **Claude limits come from a statusLine.** The usage panel only knows the 5h/7d windows if Claude Code's statusLine writes them. In the statusLine command, when `HC_TERMINAL_ID` is set, write `~/.local/state/herdr-agent-usage/$HC_TERMINAL_ID.json`:
  ```bash
  case "$HC_TERMINAL_ID" in ''|*[!A-Za-z0-9]*) ;; *)
    d="$HOME/.local/state/herdr-agent-usage"; cfg="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
    acct=$(jq -c '.oauthAccount | {email: .emailAddress, plan: .planDisplayName}' "${CLAUDE_CONFIG_DIR:+$CLAUDE_CONFIG_DIR/}.claude.json" 2>/dev/null)
    mkdir -p "$d" && echo "$input" | jq -c --arg dir "$cfg" --argjson acct "${acct:-null}" \
      '{at: (now|floor), account: ({dir: $dir} + ($acct // {})), session: .session_id, model: .model.display_name,
        ctx: (.context_window.current_usage | if . then .input_tokens + (.cache_creation_input_tokens // 0) + (.cache_read_input_tokens // 0) else null end),
        ctx_size: .context_window.context_window_size, rate_limits}' > "$d/$HC_TERMINAL_ID.json" ;;
  esac
  ```
  Antigravity's equivalent is `mods/glass-plus-usage/agy-statusline.sh`.
- `usage-dashboard/limits.js` is a copy of `glass-plus-usage/data.js`. Change both.
- Fill a gpui list before passing it as a child: an element can't change once it's a child. One card that broke this made the whole dialog show "Usage could not be drawn". The dialog's render catches its own errors, so `herdr-app status` stays clean: check it by opening the dialog.
- When adding a mod folder, write `mod.json` before `main.js`, or Herdr docks the new mod into the layout.
- Costs are what the same tokens would cost at Anthropic API list prices (`≈$`), not what a plan bills. Weeks before the dashboard kept readings are estimated from this week's tokens per percent (`≈`).
- Install Herdr Glass first (its `herdr-glass-chrome`, `herdr-glass-status` and backgrounds).

## Done when

- The window shows the sidebar, tab bar, terminal, right panel and status bar as glass cards over the forest, and `herdr-app status` reports no errors.
- Board shows a column per status. A blocked agent's card is red-tinted and sits under Needs you. Clicking a card shows that agent's terminal under the board.
- Files lists the focused pane's folder. A modified file's name is colored. Opening it splits an editor to the right, and `cmd-s` saves it.
- Usage shows each Claude account's 5h and 7d bars with reset times, and refreshes at the next 5-minute mark.
- Details opens the dialog. The headline, Limits, Earlier weeks (seven bars per week) and the filtered sections all render. Changing the period changes the totals.
