# Glass Plus for Orca

The Herdr Glass Plus look in [Orca](https://github.com/stablyai/orca). Orca keeps its own buttons, layout and file icons (Orca's built-in icons are already monochrome outlines); this plugin changes the colors:

- **App theme:** solid dark forest-green panels, the green accent `#a7e085`, and Herdr Glass's soft white borders (`#ffffff1f`).
- **Where you are:** in the left sidebar, the workspace you're in gets a soft green border and a faint green tint, and the session you're in is a green row inside it.
- **Terminal theme:** Herdr Glass's terminal palette on a solid green `#1a211d`, the same as the editor, so terminals look like the rest of the window. Its text and grays are lifted for at least 4.5:1 contrast.

It's content only: nothing runs, and Orca doesn't ask for approval.

## Install

In Orca, run:

```bash
orca plugin install https://github.com/davidtobonm/glass-plus/tree/main/orca-glass-plus
```

Or, from a clone of this repository, load the folder (Orca reloads it when a file here changes):

```bash
orca plugin dev load orca-glass-plus
```

Then open the plugin in Settings → Plugins and press both **Use now** buttons, or set these yourself:

| Setting | Value | Why |
| --- | --- | --- |
| Appearance → Interface → Dark theme | Glass Plus | colors and sidebar marks |
| Appearance → Terminal → Dark theme | Glass Plus | terminal in the same colors as the UI |
| Background opacity (Terminal) | 1 | keeps the terminal solid green |
| Color contrast (Terminal) | Custom, 4.5:1 | brightens faint colors programs draw themselves, like Claude Code's dim gray |
| Inactive pane opacity (Appearance → Terminal → Terminal panes) | 0.6 to 0.8 | the panes you aren't in fade, so the focused one stands out |

Glass Plus is a dark theme: Orca uses it while the app is dark. A plugin can't change the other settings, so you pick them once.

## What Orca can't do yet

Herdr Glass Plus draws a green border on the focused pane and a red one on a pane whose agent needs you. Orca themes have no color for a pane's border, and plugins can't add CSS, so this plugin can't draw either border. Inactive pane opacity is the closest thing for now. Doing it properly needs two theme colors in Orca itself: one for the focused pane and one for a pane that needs you.

In Herdr every card is glass over a picture. Orca lets a theme make only the terminals (through Background opacity) and the tab strip see-through. It throws out any other panel color with transparency, and any text color with less than 4.5:1 contrast on its panel (3:1 for file status colors), then falls back to its own gray. So this theme uses solid greens throughout.

## Develop

```bash
orca plugin validate .
orca plugin dev watch .    # loads the folder and prints reloads; Ctrl-C unloads it
orca plugin shot local.glass-plus --window --out /tmp/glass-plus.png   # the whole window, once the theme is picked
```

The icon and cover in `images/` are drawn from `../scripts/orca-images/*.html` with made-up content; `../scripts/orca-images/render.sh` renders them again (needs Google Chrome).
