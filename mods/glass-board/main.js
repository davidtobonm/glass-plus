// glass-board: an agent board. Agents as cards in columns by status (Needs you, Working,
// Done, Idle); the live terminal of the selected card is the {agent: "focused"} block next to it.
// Click a card to show its terminal, double-click to open its tab. props: { orientation: "h" | "v" }:
// "h" is columns side by side (board on top), "v" is stacked sections (board on the left).
import { View, div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, spaces, panes, focused, layout, run, theme, shared, setShared, setAgentOrder, props } from "herdr";

const COLUMNS = [
  { status: "blocked", name: "Needs you" },
  { status: "done", name: "Done" },
  { status: "working", name: "Working" },
  { status: "idle", name: "Idle" },
];
const CARD_H = 88, CARD_GAP = 6;
const SORTS = [{ id: "recent", label: "Recent" }, { id: "az", label: "A–Z" }];

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// Drops what an agent puts before its title: a status glyph or spinner, Codex's blinking mark.
const clean = (s) => (s ?? "").replace(/^(?:\[ [!.] \] |[✓✋⏳]️?(?=\s)|[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

// The agent's own title when it says something, else its pane or tab name.
function titleOf(a) {
  if (a.pane_name) return a.pane_name;
  const live = clean(a.title);
  const path = /^[~/]|^[A-Za-z]:\\/.test((a.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== a.address && live !== a.program?.name && !path && !live.includes("@") && live.toLowerCase() !== a.program?.key;
  return telling ? live : a.tab_name;
}

function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// Same avatar colors as the space lists, so a space looks the same everywhere.
const AVATAR_COLORS = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };

function avatar(t, space, name, colors) {
  const color = colors[space?.id] ?? "ansi6";
  const fill = color.startsWith("#") ? color : (AVATAR_COLORS[color] ?? t[color] ?? t.dim);
  return div().size(16).flex_none().rounded(5).bg(fill).flex().items_center().justify_center()
    .text_size(10).font_bold().text_color("#ffffff").child([...(name ?? "")][0]?.toUpperCase() ?? "?");
}

const base = (p) => (p ?? "").replace(/\/+$/, "").split("/").pop();

// Where the agent works when that is not the space's own folder: its folder (a worktree or
// subfolder), else its git branch when it differs from the space's.
function placeOf(space, pane) {
  if (!pane) return "";
  const same = (x) => !x || x.toLowerCase() === (space?.name ?? "").toLowerCase();
  const folder = (pane.cwd ?? "").replace(/\/+$/, "");
  const root = (space?.folder ?? "").replace(/\/+$/, "");
  if (folder && root && folder !== root && !same(base(folder))) return base(folder);
  if (pane.branch && pane.branch !== space?.branch && !same(pane.branch)) return pane.branch;
  return "";
}

function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

export default class Board extends View {
  init(_props, cx) {
    cx.timer.every(30000, (cx) => cx.notify());
  }

  rows() {
    const raw = shared("board.rows");
    const n = raw == null ? NaN : Number(raw);
    return Number.isFinite(n) ? Math.min(6, Math.max(1, Math.round(n))) : 2;
  }

  sort() {
    return SORTS.find((s) => s.id === shared("board.sort")) ?? SORTS[0];
  }

  card(t, a, ctx) {
    const sel = ctx.shown === a.address;
    const tab = ctx.tabs.get(a.tab);
    const space = ctx.spaces.get(a.space);
    const place = placeOf(space, ctx.panes.get(a.address));
    const since = a.status === "working" ? tab?.working_since ?? tab?.changed_at : tab?.changed_at;
    const age = since ? duration(ctx.now - since) : "";
    const chip = (text, color) => div().flex_none().px(6).h(18).rounded(5).bg(t.hover).flex().items_center().text_size(10.5).text_color(color ?? t.muted).child(text);
    return v_flex().id(`card-${a.address}`).w_full().h(CARD_H).flex_none().px(11).py(9).gap(4).rounded(10).overflow_hidden()
      .border(1).border_color(sel ? t.input : a.status === "blocked" ? t.blocked + "55" : t.border)
      .bg(sel ? t.selected : t.raised).cursor_pointer().hover((s) => s.bg(sel ? t.selected : t.hover))
      .on_click((e, cx) => {
        if (e.click_count >= 2) {
          if (!space?.active) run("space.select", { id: a.space });
          run("tab.select", { id: a.tab });
          run("layout.select", { stack: "center", child: "main" });
        } else run("agent.focus", { terminal: a.address });
      })
      .child(h_flex().gap(7).items_center().h(18)
        .child(avatar(t, space, a.space_name, ctx.colors))
        .child(div().min_w(0).truncate().text_size(12.5).font_medium().text_color(t.foreground).child(a.space_name))
        .when(Boolean(place), (el) => el.child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(`· ${place}`)))
        .when(!place, (el) => el.child(div().flex_1()))
        .when(Boolean(space?.machine), (el) => el.child(chip(space.machine)))
        .child(chip(a.address.split("/").pop(), t.dim)))
      .child(div().w_full().h(18).truncate().text_size(13).text_color(t.foreground).child(titleOf(a)))
      .child(h_flex().gap(6).items_center().h(18)
        .child(icon(a.program, 12, t.dim) ?? div().size(12).flex_none())
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(a.program?.name ?? a.app ?? "Agent"))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(age)));
  }

  column(t, col, list, ctx) {
    const rows = this.rows();
    const capped = list.length > rows;
    const shownCards = Math.min(rows, list.length);
    const height = shownCards * CARD_H + Math.max(0, shownCards - 1) * CARD_GAP;
    return v_flex().id(`col-${col.status}`).when(ctx.vertical, (el) => el.w_full().flex_none()).when(!ctx.vertical, (el) => el.flex_1().min_w(0).min_h(0).overflow_hidden()).gap(6).justify_start()
      .child(v_flex().gap(1).flex_none().px(4)
        .child(h_flex().gap(7).items_center().h(22)
          .child(div().size(7).flex_none().rounded(4).bg(t[col.status] ?? t.dim))
          .child(div().text_size(12).font_medium().text_color(t.foreground).child(col.name))
          .child(div().text_size(11).text_color(t.dim).child(String(list.length))))
        .when(capped, (el) => el.child(div().text_size(10.5).text_color(t.dim).child(`${list.length} cards · scroll to see all`))))
      .child(list.length === 0
        ? div().px(4).h(22).text_size(11.5).text_color(t.dim).child("No agents")
        : v_flex().id(`cards-${col.status}`).gap(CARD_GAP).flex_none().h(height).overflow_y_scrollbar().pr(capped ? 8 : 0)
          .children(list.map((a) => this.card(t, a, ctx))));
  }

  render() {
    const t = theme();
    const vertical = props()?.orientation === "v";
    const rows = this.rows(), sort = this.sort();
    const now = Date.now();
    const all = spaces();
    const ctx = {
      now, vertical, shown: focused()?.agent,
      spaces: new Map(all.map((s) => [s.id, s])),
      panes: new Map(panes().filter((p) => p.terminal).map((p) => [p.terminal, p])),
      colors: shared("space.colors") ?? {},
      tabs: new Map(all.flatMap((s) => s.tabs).map((tab) => [tab.id, tab])),
    };
    const list = agents();
    const byStatus = (s) => {
      const items = list.filter((a) => a.status === s);
      return sort.id === "az"
        ? items.sort((x, y) => titleOf(x).toLowerCase().localeCompare(titleOf(y).toLowerCase()))
        : items.sort((x, y) => y.seq - x.seq);
    };
    const cols = COLUMNS.map((c) => ({ c, list: byStatus(c.status) }));
    // Only the visible board decides the order agent.next / agent.prev walk through.
    const center = find(layout(), "center");
    if (!center || center.active === `board-${vertical ? "v" : "h"}`) setAgentOrder(cols.flatMap((x) => x.list.map((a) => a.address)));

    const button = (id, tip, action, child) => div().id(id).size(24).flex_none().flex().items_center().justify_center().rounded(7)
      .text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(tip).on_click(action).child(child);
    const next = vertical ? "h" : "v";
    const header = h_flex().h(40).flex_none().pl(14).pr(8).gap(4).items_center()
      .child(div().text_size(12).font_medium().text_color(t.muted).child("Agent board"))
      .child(div().text_size(11).text_color(t.dim).child(String(list.length)))
      .child(div().flex_1())
      .child(div().text_size(11).text_color(t.dim).mr(2).child("Rows"))
      .child(button("rows-less", "Show fewer cards per column", () => setShared("board.rows", Math.max(1, rows - 1)), "−"))
      .child(div().w(12).flex().justify_center().text_size(12).text_color(t.foreground).child(String(rows)))
      .child(button("rows-more", "Show more cards per column", () => setShared("board.rows", Math.min(6, rows + 1)), "+"))
      .child(h_flex().id("board-sort").h(24).px(8).ml(4).flex_none().items_center().rounded(7).text_size(11.5).text_color(t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip("Order of cards in each column")
        .on_click(() => setShared("board.sort", sort.id === "recent" ? "az" : "recent")).child(sort.label))
      .child(button("board-orient", next === "h" ? "Board on top" : "Board on the left", () => {
        setShared("board.orientation", next);
        run("layout.select", { stack: "center", child: `board-${next}` });
      }, svg(`mods/glass-board/layout-${next === "h" ? "top" : "left"}.svg`).size(14)));

    const body = vertical
      ? v_flex().id("board-scroll").flex_1().min_h(0).px(10).pb(10).gap(12).overflow_y_scrollbar().children(cols.map((x) => this.column(t, x.c, x.list, ctx)))
      : h_flex().flex_1().min_h(0).px(10).pb(10).gap(10).items_start().children(cols.map((x) => this.column(t, x.c, x.list, ctx)));
    return v_flex().size_full().min_h(0).bg(t.chrome).child(header).child(body);
  }
}
