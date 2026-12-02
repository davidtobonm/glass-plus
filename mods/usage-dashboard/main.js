// Usage: a large dialog with what each subscription has used. Read-only, local files only:
// the limits come from the agents' own statusLine caches (limits.js, a copy of agent-usage's
// data.js), the token history from the agents' own records (collect.mjs, run with node).
// Costs are what the same tokens would cost on the Anthropic API: an estimate, marked ≈.
//
// Modeled on two dashboards: herdr-powertools' Agent Usage (the headline, the week strips,
// the limit forecast, burning now, earlier weeks) and herdr-insights (the filters, the models
// chart with its ranking and logos, the year calendar).
import { View, div, svg, image, PathBuilder, Background } from "gpui-kit";
import { h_flex, v_flex, Popup } from "gpui-base";
import { props, closeOverlay, theme, exec, home, appHome, agents, readTextFile, checking, settings } from "herdr";
import { span, ago, readClaudeFiles, claudeAccounts, readOpenCode, openCodeAccount, readAntigravity, antigravityAccount } from "./limits.js";

const STATE = () => `${home()}/.local/state/herdr-usage-dashboard`;
const RANGES = [["day", "24 hours"], ["week", "7 days"], ["month", "30 days"], ["all", "All"]];
const RANGE_NAME = { day: "Last 24 hours", week: "Last 7 days", month: "Last 30 days", all: "All time" };
const HOUR = 3600, DAY = 86400;
const WINDOW = { five_hour: 5 * HOUR, seven_day: 7 * DAY, "5h": 5 * HOUR, "7d": 7 * DAY, "30d": 30 * DAY,
  "gemini-5h": 5 * HOUR, "3p-5h": 5 * HOUR, "gemini-weekly": 7 * DAY, "3p-weekly": 7 * DAY };
const WEEKLY = new Set(["seven_day", "7d", "gemini-weekly"]);
const ICON = (name) => `mods/usage-dashboard/${name}.svg`;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const PAD = 24;
const SHORT = { claude: "Claude", opencode: "OpenCode", antigravity: "Antigravity" };

// ---- numbers and names
const thousands = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const fmt = (n) => {
  for (const [v, s] of [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]]) {
    if (n >= v * 0.9995) { const x = n / v; return `${x < 10 ? x.toFixed(2).replace(/0$/, "").replace(/\.$/, "") : x < 100 ? x.toFixed(1).replace(/\.0$/, "") : Math.round(x)}${s}`; }
  }
  return String(Math.round(n));
};
const usd = (n) => (n >= 100 ? `$${thousands(n)}` : `$${n.toFixed(2)}`);
const tokens = (a) => a[0] + a[1] + a[2] + a[3] + a[4];
const pct1 = (v) => `${v < 10 ? v.toFixed(1).replace(/\.0$/, "") : Math.round(v)}%`;
const model = (id) => {
  const m = /(fable|mythos|opus|sonnet|haiku)(?:-(\d+))?(?:-(\d+))?/.exec(id ?? "");
  // Other agents' ids read as words: "gemini-4-neon" -> "Gemini 4 Neon", "kimi-k3" -> "Kimi K3".
  if (!m) return id ? id.split(/[-_]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ") : "Unknown model";
  const name = m[1][0].toUpperCase() + m[1].slice(1);
  return m[2] ? `${name} ${m[2]}${m[3] && m[3].length < 3 ? `.${m[3]}` : ""}` : name;
};
// Who makes a model, and the logo that stands for it (none: a letter).
const MAKERS = [[/claude|fable|mythos|opus|sonnet|haiku/, "anthropic", "claude"], [/gemini|gemma/, "google", "gemini"], [/kimi/, "moonshot", "kimi"],
  [/minimax/, "minimax", null], [/qwen/, "alibaba", null], [/glm/, "z.ai", null], [/deepseek/, "deepseek", null], [/grok/, "xai", "grok"],
  [/gpt|codex|^o[1-9]/, "openai", "codex"], [/mimo/, "xiaomi", null]];
const maker = (id) => { const m = MAKERS.find(([re]) => re.test(id ?? "")); return m ? { by: m[1], logo: m[2] } : { by: null, logo: null }; };
// A maker's logo in its own color, as the sidebar draws agents: the app's program icons where they
// carry their colors, else this folder's one-color glyph in the brand's color (none listed: the foreground).
const BRAND_PICTURE = { claude: "icons/claude.svg", kimi: "icons/kimi.svg", codex: "icons/codex.svg" };
const BRAND_TINT = { gemini: "#3186FF" };
// Which agent wrote a session, from its model.
const agentOf = (id) => (/claude|fable|mythos|opus|sonnet|haiku/.test(id ?? "") ? "claude" : /gemini/.test(id ?? "") ? "antigravity" : "opencode");
// A worktree checkout counts as its repo, anything else goes by its folder name.
const project = (cwd) => {
  if (!cwd) return "—";
  const wt = /\/([^/]+)\/\.(?:worktrees|claude\/worktrees)\/[^/]+(\/.*)?$/.exec(cwd);
  return wt ? wt[1] : cwd.split("/").pop() || cwd;
};
const short = (p) => (p ?? "").replace(home(), "~");
const two = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const dateLabel = (key) => new Date(`${key}T12:00:00`).toDateString().slice(4, 10);
const clock = (ts) => `${two(new Date(ts * 1000).getHours())}:${two(new Date(ts * 1000).getMinutes())}`;
// "today 14:30", else the weekday: "Thu 16:30" ("tomorrow" reads wrong just after midnight).
function when(ts) {
  const d = new Date(ts * 1000), today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.floor((d.getTime() - today.getTime()) / 86400000);
  return `${days === 0 ? "today" : days > 6 || days < 0 ? `${DAYS[d.getDay()]} ${d.toDateString().slice(4, 10)}` : DAYS[d.getDay()]} ${clock(ts)}`;
}
// "today", "yesterday", a weekday within the week, else the date.
function dayWord(ts) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.floor((today.getTime() - new Date(ts * 1000).setHours(0, 0, 0, 0)) / 86400000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : days < 7 ? DAYS[new Date(ts * 1000).getDay()] : new Date(ts * 1000).toDateString().slice(4, 10);
}
// A color with its alpha multiplied: "#rrggbb" or "#rrggbbaa".
function fade(c, a) {
  if (typeof c !== "string" || !c.startsWith("#") || (c.length !== 7 && c.length !== 9)) return c;
  const base = c.length === 9 ? parseInt(c.slice(7), 16) / 255 : 1;
  const v = Math.round(Math.max(0, Math.min(1, base * a)) * 255).toString(16);
  return c.slice(0, 7) + (v.length < 2 ? "0" + v : v);
}
// About how wide a text is, px.
const textW = (s, size) => String(s).length * size * 0.56;

// ---- the limit forecast (after herdr-powertools' pace.js)
// A week is counted in usable hours, 08:00 to midnight: nights pass but nobody spends.
const DAY_START = 8, USABLE_DAY = 16 * HOUR;
function usable(a, b) {
  if (b <= a) return 0;
  let sum = 0;
  const d = new Date(a * 1000); d.setHours(0, 0, 0, 0);
  for (let i = 0; i < 40; i++) {
    const open = new Date(d); open.setHours(DAY_START, 0, 0, 0);
    const close = new Date(d); close.setDate(close.getDate() + 1); close.setHours(0, 0, 0, 0);
    const s = Math.max(a, open.getTime() / 1000), e = Math.min(b, close.getTime() / 1000);
    if (e > s) sum += e - s;
    if (close.getTime() / 1000 >= b) break;
    d.setDate(d.getDate() + 1);
  }
  return sum;
}
function addUsable(t, secs) {
  const d = new Date(t * 1000); d.setHours(0, 0, 0, 0);
  for (let i = 0; i < 400; i++) {
    const open = new Date(d); open.setHours(DAY_START, 0, 0, 0);
    const close = new Date(d); close.setDate(close.getDate() + 1); close.setHours(0, 0, 0, 0);
    const s = Math.max(t, open.getTime() / 1000), e = close.getTime() / 1000;
    if (e > s) { if (s + secs <= e) return s + secs; secs -= e - s; }
    d.setDate(d.getDate() + 1);
  }
  return null;
}
function pace(m, now) {
  const len = WINDOW[m.key];
  if (m.pct == null || !m.resetsAt || m.resetsAt <= now || !len) return null;
  if (m.pct >= 100) return { state: "out", level: "out", steps: 0, pct: m.pct, resets: m.resetsAt };
  const start = m.resetsAt - len, weekly = len >= DAY;
  let total, elapsed, even, runsOutAt = null, budget = null, perDay = null;
  if (weekly) {
    total = usable(start, m.resetsAt);
    elapsed = Math.min(total, Math.max(usable(start, now), USABLE_DAY));
    even = (100 * usable(start, now)) / total;
  } else {
    total = len;
    elapsed = Math.max(now - start, len / 10);
    even = (100 * (now - start)) / len;
  }
  const projected = (m.pct * total) / elapsed;
  if (projected > 100) {
    const at = weekly ? addUsable(now, ((100 - m.pct) * elapsed) / m.pct) : now + ((100 - m.pct) * elapsed) / m.pct;
    if (at && at < m.resetsAt) runsOutAt = at;
  }
  if (weekly) {
    const left = usable(now, m.resetsAt);
    budget = left >= USABLE_DAY ? ((100 - m.pct) * USABLE_DAY) / left : null;
    perDay = (m.pct / elapsed) * USABLE_DAY;
  }
  const steps = runsOutAt ? 1 : projected >= 85 ? 2 : projected > 70 ? 3 : projected > 50 ? 4 : 5;
  const level = runsOutAt ? "over" : projected >= 85 ? "tight" : "ok";
  return { state: "on", level, steps, pct: m.pct, projected, even, runsOutAt, budget, perDay, resets: m.resetsAt, weekly, total, elapsed };
}
// Color only where it needs attention: on pace stays neutral, tight is amber, over or used up is the theme's attention color.
const levelColor = (level, t) => (level === "ok" ? t.muted : level === "tight" ? t.ansi3 : level === "over" || level === "out" ? t.blocked ?? t.ansi1 : t.dim);
const levelWord = (level) => (level === "ok" ? "On pace" : level === "tight" ? "Tight" : level === "over" ? "Over pace" : level === "out" ? "Used up" : "");
const halfHour = (ts) => Math.round(ts / 1800) * 1800;
function paceWords(p) {
  const d = p.pct - p.even;
  return Math.abs(d) <= 1 ? "on pace" : `${Math.round(Math.abs(d))} ${d > 0 ? "over" : "under"} pace`;
}
// The headline of a weekly limit and the line under it (after powertools' "heading for").
function headline(name, p, now) {
  if (p.state === "out") return [`${name} is used up until ${when(p.resets)}.`, `Resets in ${span(p.resets - now)}.`];
  // The rate now, and the most a day can take and still reach the reset.
  const rate = `Spending ${pct1(p.perDay)}/day`, until = `until ${when(p.resets)}`;
  const second = p.budget == null ? `${rate}; it resets ${when(p.resets)}.`
    : p.runsOutAt ? `${rate} — keep under ${Math.floor(p.budget)}%/day to last ${until}.`
      : `${rate} — up to ${Math.floor(p.budget)}%/day would still last ${until}.`;
  if (p.runsOutAt) return [`${name} runs out ${when(halfHour(p.runsOutAt))}.`, second];
  return [`${name} is heading for ${Math.round(Math.min(p.projected, 999))}%.`, second];
}
// ---- shapes: coordinates are percentages of the box they are painted in, so one shape fits any size
const P = (v) => `${Math.round(v * 100) / 100}%`;
const RECT = () => PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
const layer = (path, paint) => window.paint_path(path, paint).absolute().top(0).left(0).size_full();

async function findNode() {
  try { if ((await exec("node", ["-v"])).code === 0) return "node"; } catch { /* not on PATH */ }
  const r = await exec("sh", ["-c", 'ls -d "$HOME"/.nvm/versions/node/*/bin/node "$HOME"/.volta/bin/node /opt/homebrew/bin/node /usr/local/bin/node 2>/dev/null | sort -V | tail -1']);
  return r.stdout.trim() || null;
}

export default class UsageDashboard extends View {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    const saved = localStorage.getItem("range");
    this.range = RANGES.some(([k]) => k === saved) ? saved : "week";
    this.view = localStorage.getItem("view");
    this.model = localStorage.getItem("model") || null;
    const heat = localStorage.getItem("heat");
    this.heat = ["daily", "weekly"].includes(heat) ? heat : "daily";
    this.open = null; // the dropdown showing: "provider" | "model"
    this.closedAt = 0;
    this.W = 1100;
    this.shapes = new Map();
    this.version = 0;
    this.subs = [];
    this.summary = null;
    this.busy = false;
    this.error = null;
    // Each weekly limit's highest reading per week, kept to show earlier weeks.
    try { this.peaks = JSON.parse(localStorage.getItem("peaks") ?? "{}"); } catch { this.peaks = {}; }
    if (checking()) return;
    cx.spawn(async (cx) => {
      try { this.summary ??= JSON.parse(await readTextFile(`${STATE()}/summary.json`) ?? "null"); } catch { /* none yet */ }
      this.version++;
      cx.notify();
    });
    this.reload(cx);
    cx.timer.every(60_000, (cx) => this.reload(cx));
  }

  reload(cx) {
    if (this.busy) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try {
        const now = Date.now() / 1000, open = new Map(agents().map((a) => [a.address, a]));
        const [files, oc, agy] = await Promise.all([readClaudeFiles(), readOpenCode().catch(() => null), readAntigravity().catch(() => ({}))]);
        const claude = claudeAccounts(files, open, now);
        const go = openCodeAccount(oc, now), anti = antigravityAccount(agy, open, now);
        this.subs = [
          ...claude.map((a) => ({ ...a, kind: "claude", name: "Claude Code" })),
          ...(go ? [{ ...go, kind: "opencode", name: "OpenCode Go" }] : []),
          ...(anti ? [{ ...anti, kind: "antigravity", name: "Antigravity" }] : []),
        ];
        this.notePeaks();
        this.version++;
        cx.notify();
        this.node ??= await findNode();
        if (!this.node) throw new Error("Token history needs Node.js, which wasn't found");
        const dirs = [...new Set([`${home()}/.claude`, ...claude.map((a) => a.id)])];
        const r = await exec(this.node, [`${appHome()}/mods/usage-dashboard/collect.mjs`, JSON.stringify({ state: STATE(), accounts: dirs })], { timeout: 600_000 });
        if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").pop() || "Reading transcripts failed");
        this.summary = JSON.parse(r.stdout);
        this.version++;
        this.error = null;
      } catch (e) { this.error = String(e?.message ?? e); }
      finally { this.busy = false; cx.notify(); }
    });
  }

  notePeaks() {
    let changed = false;
    for (const sub of this.subs) for (const m of sub.meters) {
      if (!WEEKLY.has(m.key) || m.pct == null || !m.resetsAt) continue;
      const k = `${sub.kind}:${sub.id}:${m.key}`, w = (this.peaks[k] ??= {}), r = String(Math.round(m.resetsAt / 3600) * 3600);
      if (!(w[r] >= m.pct)) { w[r] = m.pct; changed = true; }
    }
    if (changed) localStorage.setItem("peaks", JSON.stringify(this.peaks));
  }

  setRange(range, cx) { this.range = range; localStorage.setItem("range", range); cx.notify(); }
  pick(kind, value, cx) {
    if (kind === "provider") { this.view = value; localStorage.setItem("view", value); this.model = null; localStorage.setItem("model", ""); }
    else { this.model = value; localStorage.setItem("model", value ?? ""); }
    this.open = null;
    cx.notify();
  }

  // A shape made once per data version.
  shape(key, build) {
    const k = `${this.version}|${key}`;
    let s = this.shapes.get(k);
    if (s === undefined) {
      if (this.shapes.size > 400) this.shapes.clear();
      s = build();
      this.shapes.set(k, s);
    }
    return s;
  }

  // The history behind a subscription: Claude's own account, or the agent's view.
  historyOf(sub) {
    if (!this.summary) return null;
    return sub.kind === "claude" ? this.summary.accounts?.find((a) => a.id === sub.id) ?? this.summary.accounts?.[0]
      : this.summary.views?.find((v) => v.id === sub.kind) ?? null;
  }

  // Tokens and cost the history saw in a limit's current window.
  windowUse(sub, meter) {
    const hist = this.historyOf(sub), len = WINDOW[meter.key];
    if (!hist || !len || !meter.resetsAt) return null;
    const from = Math.floor((meter.resetsAt - len) / 3600);
    let tok = 0, cost = 0;
    for (const [h, t, c] of hist.hourly) if (h >= from) { tok += t; cost += c; }
    return { tok, cost };
  }

  // Project colors: ranked by this month's tokens across every agent.
  projectColors(t) {
    const all = this.summary?.views?.find((v) => v.id === "all") ?? this.summary?.views?.[0];
    const sums = new Map();
    for (const p of all?.ranges?.month?.projects ?? []) sums.set(project(p[0]), (sums.get(project(p[0])) ?? 0) + p[2] + p[3] + p[4] + p[5] + p[6]);
    const order = [...sums].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
    const pal = [t.ansi4, t.ansi3, t.ansi5, t.ansi6, t.ansi1, t.ansi2, t.accent];
    return (name) => {
      let i = order.indexOf(name);
      if (i < 0) { i = order.length; for (const ch of name) i += ch.charCodeAt(0); }
      return pal[i % pal.length];
    };
  }

  // What a weekly limit's strip and chart draw: the used share by project through the window
  // (the points are what the history's costs say each project ate, scaled to the reading).
  weekData(sub, m, now) {
    const len = WINDOW[m.key], start = m.resetsAt - len, end = m.resetsAt;
    const hist = this.historyOf(sub);
    const from = Math.floor(start / HOUR), rows = (hist?.hourly ?? []).filter((r) => r[0] >= from);
    const costs = new Map();
    for (const r of rows) for (const [k, c] of Object.entries(r[5] ?? {})) costs.set(k, (costs.get(k) ?? 0) + c);
    const total = [...costs.values()].reduce((a, b) => a + b, 0);
    const ranked = [...costs].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
    const names = ranked.slice(0, 5), hasRest = ranked.length > 5;
    const buckets = hasRest ? [...names, null] : names;
    const idx = (k) => { const i = names.indexOf(k); return i >= 0 ? i : names.length; };
    const f = total > 0 ? m.pct / total : 0;
    const by = new Map(rows.map((r) => [r[0], r]));
    const times = [start], tops = buckets.map(() => [0]), run = buckets.map(() => 0);
    for (let hr = from; hr <= Math.floor(now / HOUR); hr++) {
      const r = by.get(hr);
      if (r) for (const [k, c] of Object.entries(r[5] ?? {})) run[Math.min(idx(k), buckets.length - 1)] += c;
      const at = Math.min(now, (hr + 1) * HOUR);
      if (at <= times[times.length - 1]) continue;
      times.push(at);
      let acc = 0;
      buckets.forEach((_b, i) => { acc += run[i]; tops[i].push(acc * f); });
    }
    // Each project's points, in the order of the stack.
    const share = buckets.map((k, i) => ({ name: k, pts: run[i] * f }));
    return { start, end, len, times, tops, share, hasAny: total > 0, names, hasRest };
  }

  render() {
    try { return this.draw(); } catch (e) {
      const t = theme();
      return v_flex().size_full().bg(t.popover).p(24).gap(8).text_color(t.foreground).child(div().text_size(13).font_semibold().child("Usage could not be drawn")).child(div().text_size(13).text_color(t.muted).child(String(e?.stack ?? e).slice(0, 900)));
    }
  }

  draw() {
    const t = theme(), now = Date.now() / 1000;
    const PAL = [t.ansi4, t.ansi3, t.ansi5, t.ansi6, t.ansi1, t.ansi2, t.accent];
    const projColor = this.projectColors(t);
    const label = (text) => div().text_size(11).text_color(t.dim).child(text);
    const logo = (name, size = 15, color = t.muted) => svg(ICON(`logo-${name}`)).size(size).flex_none().text_color(color);
    // One type scale (11 caption · 13 body · 15 section title · 20 figure) and one spacing scale (4/8/12/16/24).
    // A section title, with an optional caption after it and something at the far right.
    const title = (text, caption, extra) => h_flex().items_baseline().gap(8).min_w(0)
      .child(div().flex_none().text_size(15).font_semibold().child(text))
      .when(Boolean(caption), (el) => el.child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(caption)))
      .child(div().flex_1())
      .when(Boolean(extra), (el) => el.child(extra));
    const heading = (text, extra) => title(text, null, extra);
    // The one container: the glass board's card (radius 10, a quiet line, a faint raised fill).
    const card = () => v_flex().p(16).gap(12).rounded(10).bg(fade(t.raised, 0.55)).border_1().border_color(t.border);
    const divider = () => div().h(1).flex_none().bg(fade(t.border, 0.7));
    const segmented = (id, items, on, pick, tip) => h_flex().id(id).h(30).p(3).gap(2).items_center().rounded(8).bg(fade(t.raised, 0.55)).border_1().border_color(t.border)
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .children(items.map(([key, text]) => h_flex().id(`${id}-${key}`).px(10).h(22).items_center().justify_center().rounded(6)
        .text_size(13).cursor_pointer().bg(key === on ? t.selected : "#00000000")
        .text_color(key === on ? t.foreground : t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => pick(key, cx)).child(text)));
    const iconButton = (id, icon, tip, action) => div().id(id).size(26).flex().items_center().justify_center().rounded(6)
      .text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)).tooltip(tip)
      .on_click(action).child(svg(ICON(icon)).size(14));
    const share = (v, color, h = 6) => h_flex().flex_1().min_w(0).h(h).rounded(h / 2).bg(t.hover)
      .child(div().h_full().rounded(h / 2).bg(color).flex_grow(Math.max(0, v))).child(div().h_full().flex_grow(Math.max(0, 100 - v)));
    const gauge = (steps, color) => h_flex().gap(2).children([0, 1, 2, 3, 4].map((i) => div().w(10).h(4).rounded(2).bg(i < steps ? color : t.hover)));
    const brand = (id, size = 16) => {
      const mk = maker(id);
      if (BRAND_PICTURE[mk.logo]) return image(BRAND_PICTURE[mk.logo]).w(size).h(size).flex_none();
      if (mk.logo) return logo(mk.logo, size, BRAND_TINT[mk.logo] ?? t.foreground);
      return div().size(size).flex_none().flex().items_center().justify_center().rounded(4).bg(t.hover)
        .text_size(11).font_semibold().text_color(t.muted).child((model(id)[0] ?? "?").toUpperCase());
    };
    const W = Math.max(400, this.W);

    // ---- limits: the headline, then per subscription its week strip, its chart and what is burning
    const subs = this.subs.map((sub) => {
      const week = sub.meters.find((m) => WEEKLY.has(m.key)), wp = week ? pace(week, now) : null;
      return { sub, week, wp, data: week && wp && week.resetsAt ? this.weekData(sub, week, now) : null };
    });

    const headlines = () => h_flex().gap(24).items_start()
      .children(subs.filter((s) => s.wp).map((s) => {
        const [big, small] = headline(s.sub.name, s.wp, now), tone = levelColor(s.wp.level, t);
        return v_flex().flex_1().min_w(260).gap(4)
          .child(div().text_size(20).child(big))
          .child(h_flex().gap(8).items_baseline().min_w(0)
            .child(div().flex_none().text_size(13).font_medium().text_color(tone).child(levelWord(s.wp.level)))
            .child(div().min_w(0).truncate().text_size(13).text_color(t.muted).child(small)));
      }));

    const ruler = (m, p, color) => {
      const head = Math.max(0, Math.min(100, m.pct ?? 0)), ahead = p?.state === "on" ? Math.max(0, Math.min(100, p.projected) - head) : 0;
      // Used, then where this pace ends the window (faint), and a tick at an even pace now.
      return div().relative().w_full().h(10).flex().items_center()
        .child(h_flex().w_full().h(4).rounded(2).bg(t.hover).overflow_hidden()
          .child(div().h_full().bg(color).flex_grow(head))
          .child(div().h_full().bg(color).opacity(0.3).flex_grow(ahead))
          .child(div().h_full().flex_grow(Math.max(0, 100 - head - ahead))))
        .when(p?.state === "on", (el) => el.child(h_flex().absolute().top(0).left(0).w_full().h(10)
          .child(div().flex_grow(Math.min(100, p.even))).child(div().w(2).h(10).flex_none().rounded(1).bg(t.foreground))
          .child(div().flex_grow(Math.max(0, 100 - p.even)))));
    };
    // A limit that is not the week: one compact row.
    const meterRow = (sub, m) => {
      const p = pace(m, now), color = p ? levelColor(p.level, t) : m.pct >= 90 ? t.blocked ?? t.ansi1 : t.muted;
      const use = sub.kind === "claude" ? this.windowUse(sub, m) : null;
      const words = p?.state === "out" ? [`used up · resets ${when(p.resets)}`]
        : p ? [`heading for ${Math.round(Math.min(p.projected, 999))}%`, paceWords(p), `resets ${when(p.resets)}`]
          : [m.reset != null ? `resets in ${span(m.reset)}` : m.pct ? m.text : m.pct === 0 ? "unused" : m.text];
      if (sub.kind === "opencode" && p && m.text) words.push(m.text);
      if (use?.tok) words.push(`${fmt(use.tok)} tokens · ≈${usd(use.cost)}`);
      // A limit with nothing on it (no window yet, or unused) recedes.
      const idle = m.pct == null || (m.pct === 0 && !p);
      return h_flex().id(`meter-${sub.kind}-${sub.id}-${m.key}`).gap(12).items_center().h(24).when(idle, (el) => el.opacity(0.5))
        .tooltip(words.join(" · "))
        .child(div().w(160).flex_none().truncate().text_size(13).text_color(t.muted).child(m.label))
        .child(div().flex_1().min_w(80).child(ruler(m, p, color)))
        .child(div().w(44).flex_none().text_right().text_size(13).font_medium().text_color(m.pct == null ? t.dim : t.foreground).child(m.pct != null ? `${Math.round(m.pct)}%` : "—"))
        .child(div().flex_1().max_w(380).min_w(0).truncate().text_size(11).text_color(t.dim).child(words.join(" · ")));
    };

    // The week strip: the window as one bar, what each project ate, what this pace will burn.
    const strip = (s) => {
      const { sub, week: m, wp: p, data: d } = s;
      const tone = levelColor(p.level, t), out = p.state === "out";
      const end = out ? 100 : Math.min(100, p.projected), head = Math.min(100, m.pct);
      const dry = p.runsOutAt ? `runs out ${when(halfHour(p.runsOutAt))}` : null;
      const endWords = !out && !dry ? `ends at ${Math.round(p.projected)}%` : null;
      // The strip sits inside the limits card: its width is the body's less the card's padding.
      const SW = W - 32, BH = 22;
      const endInside = endWords && ((100 - end) / 100) * SW >= textW(endWords, 11) + 24;
      const row = h_flex().gap(8).items_center().h(28)
        .child(logo(sub.kind, 14, t.foreground))
        .child(div().text_size(13).font_semibold().child(`${SHORT[sub.kind]} week`))
        .when(Boolean(sub.plan), (el) => el.child(div().text_size(11).text_color(t.dim).child(sub.plan)))
        .child(div().flex_1())
        .child(h_flex().gap(12).items_baseline()
          .child(div().text_size(13).text_color(t.muted).child(out ? "used up" : paceWords(p)))
          .child(div().text_size(20).font_medium().child(`${Math.round(m.pct)}%`))
          .when(Boolean(dry), (el) => el.child(div().text_size(13).text_color(tone).child(dry)))
          .when(Boolean(endWords) && !endInside, (el) => el.child(div().text_size(13).text_color(t.muted).child(endWords)))
          .child(div().text_size(13).text_color(t.dim).child(out ? `until ${when(p.resets)}` : `resets ${when(p.resets)}`)));
      const bar = div().relative().w_full().h(BH).rounded(6).bg(t.hover).overflow_hidden();
      // What each project ate: its share of the used points.
      const segs = d?.hasAny ? d.share.filter((x) => x.pts > 0.05) : [{ name: undefined, pts: head }];
      let at = 0;
      segs.forEach((x, i) => {
        const w = Math.min(x.pts, 100 - at), c = x.name === undefined ? t.muted : x.name === null ? t.dim : projColor(x.name);
        const label_ = x.name === undefined ? "" : x.name === null ? "other" : x.name, pts = String(Math.round(x.pts));
        const fits = x.name !== undefined && (w / 100) * SW >= textW(label_, 11) + pts.length * 7 + 26;
        bar.child(div().id(`seg-${sub.kind}-${i}`).absolute().left(P(at)).top(0).w(P(w)).h(BH).bg(fade(c, 0.55)).border_r(1).border_color(t.popover)
          .tooltip(x.name === undefined ? `${Math.round(m.pct)}% used` : `${label_}: ${pts}% of the weekly limit`)
          .when(fits, (el) => el.child(h_flex().size_full().px(8).gap(6).items_center().text_size(11).text_color(t.foreground)
            .child(div().min_w(0).truncate().font_medium().child(label_)).child(div().text_color(t.muted).child(`${pts}%`)))));
        at += w;
      });
      // What this pace burns: hatched, from the reading to where it ends.
      if (!out && end - head > 0.5) {
        const hc = p.level === "ok" ? fade(t.muted, 0.35) : fade(tone, 0.55);
        bar.child(div().absolute().left(P(head)).top(0).w(P(end - head)).h(BH)
          .child(layer(this.shape("rect", RECT), Background.pattern_slash(hc, 1, 6))));
      }
      if (endInside) bar.child(div().absolute().left(P(end)).top(0).h(BH).ml(8).flex().items_center().text_size(11).text_color(t.muted).whitespace_nowrap().child(endWords));
      // Where today is on an even pace.
      bar.child(div().absolute().left(P(Math.min(99.6, p.even))).top(0).w(2).h(BH).bg(t.foreground));
      // The days under the bar, on the same scale: where each begins in usable hours.
      const start = m.resetsAt - WINDOW[m.key], days = div().relative().w_full().h(16);
      const today = new Date(now * 1000).setHours(0, 0, 0, 0) / 1000;
      for (let dd = new Date(start * 1000).setHours(0, 0, 0, 0) / 1000; dd < m.resetsAt; ) {
        const x = (100 * usable(start, Math.max(dd, start))) / p.total;
        const cur = dd <= now && now < dd + DAY, key = dd;
        const nextX = (100 * usable(start, dd + DAY)) / p.total;
        if (x < 99 && !(dd <= start && nextX < 9)) days.child(div().absolute().left(P(x)).top(2).text_size(11).text_color(cur ? t.foreground : t.dim).when(cur, (el) => el.font_semibold()).child(DAYS[new Date((dd + 12 * HOUR) * 1000).getDay()]));
        const nd = new Date(key * 1000); nd.setDate(nd.getDate() + 1); nd.setHours(0, 0, 0, 0);
        dd = nd.getTime() / 1000;
      }
      void today;
      return v_flex().gap(4).child(row).child(div().mt(4).child(bar)).child(days);
    };

    // The weeks before this one are measured with this week's rate: its tokens per point used
    // (tokens ÷ rate, marked ≈). A reading the dashboard kept replaces an estimate's total.
    const calib = (s) => {
      const { sub, week: m } = s, len = WINDOW[m.key];
      const tokAt = new Map((this.historyOf(sub)?.hourTok ?? []).map(([h, v]) => [h, v]));
      const sumTok = (a, b) => { let n = 0; for (let h = Math.floor(a / HOUR); h < Math.floor(b / HOUR); h++) n += tokAt.get(h) ?? 0; return n; };
      const curStart = m.resetsAt - len, curTok = sumTok(curStart, now + HOUR);
      if (!(m.pct >= 3) || !(curTok > 0)) return null;
      const stored = Object.entries(this.peaks[`${sub.kind}:${sub.id}:${m.key}`] ?? {});
      const realAt = (end) => stored.find(([r]) => Math.abs(Number(r) - end) <= 3 * HOUR)?.[1] ?? null;
      return { len, sumTok, curStart, perPt: curTok / m.pct, realAt };
    };
    // Last hour: where it went across every subscription, in points of each one's weekly limit per hour.
    const lastHour = () => {
      const rows = [];
      for (const s_ of subs) {
        const { sub, week: m } = s_;
        const use = m ? this.windowUse(sub, m) : null;
        const perPct = use && m.pct >= 1 ? use.cost / m.pct : null;
        const merged = new Map();
        for (const r of this.historyOf(sub)?.lastHour ?? []) {
          if (!(r[1] > 0)) continue;
          const k = project(r[0]), v = merged.get(k) ?? { kind: sub.kind, name: k, tok: 0, cost: 0, last: 0, perPct };
          v.tok += r[1]; v.cost += r[2]; v.last = Math.max(v.last, r[3]);
          merged.set(k, v);
        }
        rows.push(...merged.values());
      }
      rows.sort((a, b) => b.tok - a.tok);
      // Fill the list before handing it to the card: a gpui element can't change once it's a child.
      const el = card().child(title("Last hour", "tokens, and the share of the week's limit each project burns per hour"));
      if (!rows.length) return el.child(div().h(24).text_size(13).text_color(t.dim).child("Nothing in the last hour"));
      const list = v_flex().gap(4);
      rows.slice(0, 5).forEach((r, i) => {
        const rate = r.perPct ? r.cost / r.perPct : null, quiet = now - r.last > 15 * 60;
        list.child(h_flex().id(`hot-${i}`).h(24).gap(8).items_center().opacity(quiet ? 0.5 : 1)
          .when(r.perPct != null, (e) => e.tooltip(`1% of the ${SHORT[r.kind]} week ≈ ${usd(r.perPct)} at list prices`))
          .child(logo(r.kind, 12, t.dim))
          .child(div().size(6).flex_none().rounded_full().bg(projColor(r.name)))
          .child(div().flex_1().min_w(0).truncate().text_size(13).child(r.name))
          .child(div().w(64).flex_none().text_right().text_size(13).text_color(t.muted).child(fmt(r.tok)))
          .child(div().w(72).flex_none().text_right().text_size(13).child(rate == null ? "" : rate < 0.05 ? "<0.1%/h" : `${pct1(rate)}/h`)));
      });
      if (rows.length > 5) list.child(div().text_size(11).text_color(t.dim).child(`${rows.length - 5} more, ${fmt(rows.slice(5).reduce((n, r) => n + r.tok, 0))} tokens`));
      return el.child(list);
    };

    const subBlock = (s) => {
      const { sub, week } = s;
      const stale = sub.at && now - sub.at > 15 * 60;
      const others = sub.meters.filter((m) => m !== week);
      const el = v_flex().gap(4);
      if (s.wp) el.child(strip(s));
      else el.child(h_flex().gap(8).items_center().h(28).child(logo(sub.kind, 14, t.foreground))
        .child(div().text_size(13).font_semibold().child(sub.name))
        .when(Boolean(sub.plan), (e) => e.child(div().text_size(11).text_color(t.dim).child(sub.plan))));
      if (week && !s.wp) el.child(meterRow(sub, week));
      for (const m of others) el.child(meterRow(sub, m));
      if (!sub.meters.length) el.child(label("No limits reported yet"));
      return el.child(div().pt(4).truncate().text_size(11).text_color(stale ? t.ansi3 : t.dim)
        .child(`${short(sub.ident)} · ${sub.source}${sub.at ? ` · ${stale ? "last reading " : ""}${ago(now - sub.at)}` : ""}`));
    };

    // ---- the history: filters, then what they show
    const views = this.summary?.views ?? [];
    const hist = views.find((v) => v.id === this.view) ?? views[0];
    const range = hist?.ranges?.[this.range];
    const modelsAll = hist?.ranges?.all?.models ?? [];
    const mf = this.model && modelsAll.some((m) => m[0] === this.model) ? this.model : null;

    const dropdown = (id, name, value, options, current) => {
      const open = this.open === id;
      const trigger = h_flex().id(`dd-${id}`).h(30).px(10).gap(8).items_center().rounded(8).bg(fade(t.raised, 0.55)).border_1().border_color(open ? t.input : t.border)
        .cursor_pointer().hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => { if (Date.now() - this.closedAt < 250) return; this.open = open ? null : id; cx.notify(); })
        .child(div().text_size(11).text_color(t.dim).child(name))
        .child(div().text_size(13).font_medium().child(value))
        .child(svg(ICON("chevron")).size(12).text_color(t.dim));
      const list = v_flex().id(`dd-list-${id}`).w(240).max_h(340).overflow_y_scroll().p(4).mt(4).gap(1).rounded(8).bg(t.popover).border_1().border_color(t.border).shadow_lg()
        .on_mouse_down_out((_e, cx) => { if (this.open === id) { this.open = null; this.closedAt = Date.now(); cx.notify(); } })
        .children(options.map(([key, text, sub_]) => h_flex().id(`dd-${id}-${key ?? "all"}`).h(28).px(8).gap(8).items_center().rounded(6).cursor_pointer()
          .bg(key === current ? t.selected : "#00000000").hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => this.pick(id, key, cx))
          .child(div().flex_1().min_w(0).truncate().text_size(13).child(text))
          .when(Boolean(sub_), (e) => e.child(div().text_size(11).text_color(t.dim).child(sub_)))));
      return Popup.new(`pop-${id}`, trigger).anchor("top_left").when(open, (el) => el.content(list));
    };

    const change = (now_, before) => {
      if (before == null) return null;
      // More or fewer tokens is neither good nor bad: the change stays neutral, in words.
      if (!before) return now_ > 0 ? { text: "new", color: t.muted } : null;
      const p = Math.round(((now_ - before) / before) * 1000) / 10;
      if (p === 0) return { text: "flat", color: t.dim };
      return { text: `${p > 0 ? "up" : "down"} ${Math.abs(p)}%`, color: t.muted };
    };

    const filters = () => h_flex().gap(8).items_center().flex_wrap()
      .child(segmented("range", RANGES, this.range, (k, cx) => this.setRange(k, cx), "Keys 1–4 pick the range"))
      .child(dropdown("provider", "Provider", hist?.id === "all" || !hist ? "All providers" : hist.name, views.map((v) => [v.id, v.id === "all" ? "All providers" : v.name]), hist?.id))
      .child(dropdown("model", "Model", mf ? model(mf) : "All models",
        [[null, "All models"], ...modelsAll.map((m) => [m[0], model(m[0]), fmt(tokens(m.slice(1, 6)))])], mf));

    const bucketModels = (m, top) => { const out = {}; for (const [id, v] of Object.entries(m ?? {})) { if (mf && id !== mf) continue; const k = top.includes(id) ? id : "other"; out[k] = (out[k] ?? 0) + v; } return out; };

    // Models: stacked bars (hours for 24 hours, days otherwise, weeks past 90 days), and under them
    // the ranking as the chart's legend: each model's color, logo, maker, share, tokens and change.
    const modelsCard = (rd, top, colorOf, totalTok) => {
      const order = [...top, "other"];
      let bars = [];
      if (this.range === "day") {
        const h1 = Math.floor(now / HOUR), byHour = new Map(hist.hourly.map((h) => [h[0], h]));
        for (let h = h1 - 23; h <= h1; h++) {
          const v = byHour.get(h), d = new Date(h * HOUR * 1000), m = bucketModels(v?.[4], top);
          bars.push({ key: `h${h}`, label: when(h * HOUR), tok: Object.values(m).reduce((a, b) => a + b, 0), cost: v?.[2] ?? 0, m, tick: d.getHours() % 3 === 0 ? `${two(d.getHours())}:00` : "" });
        }
      } else {
        const byDay = new Map(hist.daily.map((d) => [d[0], d]));
        const first = hist.daily[0]?.[0];
        const noon = new Date(); noon.setHours(12, 0, 0, 0);
        const count = this.range === "week" ? 7 : this.range === "month" ? 30 : Math.max(1, Math.round((noon.getTime() - Date.parse(`${first}T12:00:00`)) / 86400000) + 1);
        const days = [];
        for (let i = count - 1; i >= 0; i--) {
          const k = dayKey(new Date(noon.getTime() - i * 86400000)), v = byDay.get(k), m = bucketModels(v?.[5], top);
          days.push({ key: k, tok: Object.values(m).reduce((a, b) => a + b, 0), cost: v?.[2] ?? 0, m });
        }
        const weeks = count > 90;
        for (let i = 0; i < days.length; i += weeks ? 7 : 1) {
          const group = days.slice(i, i + (weeks ? 7 : 1)), m = {};
          for (const d of group) for (const [id, v] of Object.entries(d.m)) m[id] = (m[id] ?? 0) + v;
          const name = weeks ? `${dateLabel(group[0].key)} – ${dateLabel(group.at(-1).key)}` : new Date(`${group[0].key}T12:00:00`).toDateString().slice(0, 10);
          const n = bars.length, total = Math.ceil(days.length / (weeks ? 7 : 1)), every = this.range === "week" ? 1 : Math.ceil(total / 7);
          bars.push({ key: group[0].key, label: name, tok: group.reduce((a, d) => a + d.tok, 0), cost: group.reduce((a, d) => a + d.cost, 0), m,
            tick: this.range === "week" ? DAYS[new Date(`${group[0].key}T12:00:00`).getDay()] : n % every === 0 ? dateLabel(group[0].key) : "" });
        }
      }
      const peak = Math.max(...bars.map((b) => b.tok), 1);
      let top_ = peak;
      { const p10 = Math.pow(10, Math.floor(Math.log10(peak))); for (const k of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (k * p10 >= peak) { top_ = k * p10; break; } }
      const H = 190, LAB = 46;
      const colsEl = h_flex().absolute().left(LAB).right(0).top(0).h(H).items_end().gap(this.range === "all" || this.range === "month" || this.range === "day" ? 4 : 10)
        .children(bars.map((b) => v_flex().id(`bar-${b.key}`).flex_1().min_w(0).h_full().justify_end()
          .tooltip(`${b.label}\n${fmt(b.tok)} tokens · ≈${usd(b.cost)}${order.filter((k) => b.m[k] > 0).map((k) => `\n${k === "other" ? "Other" : model(k)}: ${fmt(b.m[k])}`).join("")}`)
          .when(b.tok === 0, (el) => el.child(div().w_full().h(1).bg(t.hover)))
          .children(order.filter((k) => b.m[k] > 0).reverse().map((k, i) => div().w_full().h(Math.max(1, (b.m[k] / top_) * H)).bg(colorOf(k)).when(i === 0, (el) => el.rounded_t(3))))));
      const plot = div().relative().w_full().h(H + 22)
        .child(div().absolute().left(0).top(-6).w(LAB - 10).text_right().text_size(11).text_color(t.dim).child(fmt(top_)))
        .child(div().absolute().left(0).top(H / 2 - 6).w(LAB - 10).text_right().text_size(11).text_color(t.dim).child(fmt(top_ / 2)))
        .child(div().absolute().left(0).top(H - 6).w(LAB - 10).text_right().text_size(11).text_color(t.dim).child("0"))
        .child(div().absolute().left(LAB - 6).right(0).top(0).h(1).bg(fade(t.border, 0.5)))
        .child(div().absolute().left(LAB - 6).right(0).top(H / 2).h(1).bg(fade(t.border, 0.5)))
        .child(div().absolute().left(LAB - 6).right(0).top(H).h(1).bg(t.border))
        .child(colsEl)
        .child(h_flex().absolute().left(LAB).right(0).top(H + 6).gap(this.range === "all" || this.range === "month" || this.range === "day" ? 4 : 10)
          .children(bars.map((b) => div().flex_1().min_w(0).flex().justify_center().text_size(11).text_color(t.dim).whitespace_nowrap().child(b.tick))));
      const spanDays = this.range === "all" && hist.daily[0] ? Math.round((new Date().setHours(12, 0, 0, 0) - Date.parse(`${hist.daily[0][0]}T12:00:00`)) / 86400000) + 1 : null;
      const sub_ = [...(spanDays ? [`${spanDays} days`] : []), `${fmt(totalTok)} tokens`, "cache included", ...(mf ? [] : [`${thousands(rd.sessions)} sessions`])];
      const list = (mf ? rd.models.filter((m) => m[0] === mf) : rd.models).slice(0, 10);
      const rowOf = (m) => {
        const tok = tokens(m.slice(1, 6)), ch = change(tok, rd.prev ? m[8] : null), mk = maker(m[0]), pct = (tok / Math.max(1, totalTok)) * 100;
        return h_flex().id(`rank-${m[0]}`).h(30).gap(12).items_center().border_b(1).border_color(fade(t.border, 0.5))
          .tooltip(`${model(m[0])} · ${fmt(tok)} tokens · ≈${usd(m[7])} at list prices`)
          .child(div().size(8).flex_none().rounded(2).bg(colorOf(m[0])))
          .child(brand(m[0], 16))
          .child(div().w(200).flex_none().truncate().text_size(13).font_medium().child(model(m[0])))
          .child(div().w(96).flex_none().truncate().text_size(11).text_color(t.dim).child(mk.by ? `by ${mk.by}` : ""))
          .child(share(pct, fade(t.muted, 0.7), 4))
          .child(div().w(44).flex_none().text_right().text_size(13).text_color(t.muted).child(pct > 0 && pct < 1 ? "<1%" : `${Math.round(pct)}%`))
          .child(div().w(64).flex_none().text_right().text_size(13).child(fmt(tok)))
          .child(div().w(96).flex_none().text_right().text_size(13).text_color(ch?.color ?? t.dim).child(ch?.text ?? ""));
      };
      return card()
        .child(title("Models", sub_.join(" · ")))
        .child(plot)
        .child(v_flex().children(list.map(rowOf)));
    };

    // Projects, by tokens, each with its line through the range.
    const projectsCard = (rd, totalTok) => {
      const merged = new Map();
      for (const p of rd.projects) {
        const name = project(p[0]);
        let tok = p[2] + p[3] + p[4] + p[5] + p[6], cost = p[8];
        if (mf) { const x = p[9]?.[mf]; tok = x?.[0] ?? 0; cost = x?.[1] ?? 0; }
        if (!(tok > 0)) continue;
        const v = merged.get(name) ?? { name, tok: 0, cost: 0 };
        v.tok += tok; v.cost += cost;
        merged.set(name, v);
      }
      const rows = [...merged.values()].sort((a, b) => b.tok - a.tok);
      const shown = rows.slice(0, 10);
      return card().flex_1().min_w(0)
        .child(title("Projects", rows.length > 10 ? `top 10 of ${rows.length}` : null))
        .child(v_flex().children(shown.map((r) => h_flex().id(`proj-${r.name}`).h(28).px(4).gap(12).items_center().rounded(6).hover((s) => s.bg(t.hover))
          .child(div().size(6).flex_none().rounded_full().bg(projColor(r.name)))
          .child(div().flex_1().min_w(0).truncate().text_size(13).child(r.name))
          .child(div().w(54).flex_none().text_right().text_size(13).child(fmt(r.tok)))
          .child(div().w(62).flex_none().text_right().text_size(13).text_color(t.dim).child(`≈${usd(r.cost)}`))
          .child(div().w(38).flex_none().text_right().text_size(13).text_color(t.muted).child(`${Math.round((r.tok / Math.max(1, totalTok)) * 100)}%`))))
        .when(!shown.length, (e) => e.child(label("No projects for this filter"))));
    };

    // Biggest sessions: at or above the average of those active in the range, 3 to 6 of them.
    const sessionsCard = (cands) => {
      const avg = cands.reduce((n, s) => n + tokens(s.t), 0) / Math.max(1, cands.length);
      const biggest = cands.filter((s, i) => i < 6 && (i < 3 || tokens(s.t) >= avg));
      return card().flex_1().min_w(0)
        .child(title("Biggest sessions", `of ${cands.length} in this range`))
        .child(v_flex().children(biggest.map((s) => h_flex().id(`sess-${s.id}`).h(44).px(4).gap(12).items_center().rounded(6).hover((s_) => s_.bg(t.hover))
          .tooltip(`${short(s.cwd)} · ${s.id}`)
          .child(v_flex().flex_1().min_w(0).gap(2).child(div().truncate().text_size(13).child(s.title ?? project(s.cwd)))
            .child(h_flex().gap(6).items_center().child(logo(agentOf(s.model), 11, t.dim))
              .child(div().truncate().text_size(11).text_color(t.dim).child(`${s.title ? `${project(s.cwd)}, ` : ""}${dayWord(s.last)} · ${span(s.last - s.first)}`))))
          .child(div().w(54).flex_none().text_right().text_size(13).child(fmt(tokens(s.t))))
          .child(div().w(62).flex_none().text_right().text_size(13).text_color(t.dim).child(`≈${usd(s.t[6])}`))))
        .when(!biggest.length, (e) => e.child(label("No sessions for this filter"))));
    };

    // ---- the year: the metric strip and the calendar
    const records = () => {
      const val = (d) => (mf ? d[5]?.[mf] ?? 0 : d[1]);
      const days = hist.daily.map((d) => [d[0], val(d), d]).filter((d) => d[1] > 0);
      const lifetime = mf ? modelsAll.find((m) => m[0] === mf) : null;
      const tot = lifetime ? tokens(lifetime.slice(1, 6)) : tokens(hist.ranges.all.tot);
      const cost = lifetime ? lifetime[7] : hist.ranges.all.tot[6];
      const active = new Set(days.map((d) => d[0]));
      const today = new Date(); today.setHours(12, 0, 0, 0);
      let longest = 0, run = 0;
      const firstDay = hist.daily[0]?.[0];
      for (let d = new Date(`${firstDay}T12:00:00`); firstDay && d <= today; d.setDate(d.getDate() + 1)) {
        run = active.has(dayKey(d)) ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
      let current = 0;
      const cursor = new Date(today);
      if (!active.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
      while (active.has(dayKey(cursor))) { current++; cursor.setDate(cursor.getDate() - 1); }
      const peak = days.reduce((a, d) => (d[1] > (a?.[1] ?? 0) ? d : a), null);
      const span_ = firstDay ? Math.round((today.getTime() - Date.parse(`${firstDay}T12:00:00`)) / 86400000) + 1 : 0;
      return { tot, cost, active, longest, current, peak, span_, firstDay, days };
    };
    const hm = (n) => { const m = Math.round(n / 60); return m >= 60 ? `${Math.floor(m / 60)}h ${two(m % 60)}m` : `${m}m`; };
    // The all-time figures as one line in the history's header (the range doesn't apply; provider and model do).
    const metricsLine = (r) => [
      `${fmt(r.tot)} tokens${r.firstDay ? ` since ${dateLabel(r.firstDay)}` : ""}`,
      r.peak ? `peak ${dateLabel(r.peak[0])}, ${fmt(r.peak[1])}` : null,
      `longest streak ${r.longest}d`, `current ${r.current}d`,
      hist.longest && !mf ? `longest task ${hm(hist.longest[0])}` : null,
    ].filter(Boolean).join(" · ");

    // By hour: the last 75 days by weekday and hour of day, on the calendar's rows and colors.
    const hourGrid = (pitch, gap, LAB, stepColor) => {
      const vals = new Array(168).fill(0);
      for (const [m, arr] of Object.entries(hist.hourGrid ?? {})) if (!mf || m === mf) arr.forEach((v, i) => { vals[i] += v; });
      const pool = vals.filter((v) => v > 0).sort((a, b) => a - b);
      const head = h_flex().gap(8).items_baseline().child(div().text_size(13).font_semibold().child("By hour"))
        .child(label("tokens by weekday and hour of day, the last 75 days"));
      if (!pool.length) return v_flex().gap(8).child(head).child(label("No use in the last 75 days"));
      // Six steps by where a cell ranks among the hours with use (the top 10% brightest), starting
      // close to an empty cell and stopping short of the calendar's brightest.
      const CUTS = [0.4, 0.6, 0.75, 0.85, 0.9], TONES = [0, 0.06, 0.11, 0.17, 0.25, 0.35, 0.52];
      const step = (v) => { if (!(v > 0)) return 0; const q = pool.findIndex((x) => x >= v) / pool.length; return 1 + CUTS.filter((c) => q >= c).length; };
      const hours = h_flex().ml(LAB).h(16).children(Array.from({ length: 24 }, (_x, h) => div().flex_1().min_w(0).pl(gap / 2).text_size(11).text_color(t.dim).child(h % 3 === 0 ? `${two(h)}:00` : "")));
      const rows = v_flex().children(DAYS.map((name, d) => h_flex().h(pitch).items_center()
        .child(div().w(LAB).flex_none().text_size(11).text_color(t.dim).child(d % 2 === 0 ? name : ""))
        .children(Array.from({ length: 24 }, (_x, h) => {
          const v = vals[d * 24 + h];
          return div().id(`hg-${d}-${h}`).flex_1().min_w(0).h(pitch).p(gap / 2)
            .tooltip(`${name} ${two(h)}:00–${two((h + 1) % 24)}:00 · ${v ? `${fmt(v)} tokens` : "no use"} in the last 75 days`)
            .child(div().size_full().rounded(Math.max(2, (pitch - gap) * 0.22)).bg(stepColor(0))
              .child(div().size_full().rounded(Math.max(2, (pitch - gap) * 0.22)).bg(fade(t.accent, TONES[step(v)]))));
        }))));
      return v_flex().gap(8).child(head).child(v_flex().child(hours).child(rows));
    };

    const calendar = (r) => {
      const today = new Date(); today.setHours(12, 0, 0, 0);
      // 53 weeks, Sunday to Saturday, the last column holding today.
      const sunday = new Date(today); sunday.setDate(today.getDate() - today.getDay() - 52 * 7);
      const val = (k) => { const d = hist.daily.find((x) => x[0] === k); return d ? (mf ? d[5]?.[mf] ?? 0 : d[1]) : 0; };
      const byDay = new Map(hist.daily.map((d) => [d[0], d]));
      const cells = [];
      const weekSums = [];
      let cum = 0;
      for (let w = 0; w < 53; w++) {
        const col = [];
        let sum = 0;
        for (let d = 0; d < 7; d++) {
          const day = new Date(sunday); day.setDate(sunday.getDate() + w * 7 + d);
          const k = dayKey(day), v = mf ? byDay.get(k)?.[5]?.[mf] ?? 0 : byDay.get(k)?.[1] ?? 0, future = day > today;
          sum += future ? 0 : v;
          cum += future ? 0 : v;
          col.push({ k, day, v, future, cum });
        }
        weekSums.push(sum);
        cells.push(col);
      }
      void val;
      const inWindow = cum;
      const pool = this.heat === "daily" ? cells.flat().filter((c) => !c.future && c.v > 0).map((c) => c.v) : weekSums.filter((v) => v > 0);
      pool.sort((a, b) => a - b);
      const step = (c, w) => {
        if (c.future) return null;
        const v = this.heat === "daily" ? c.v : weekSums[w];
        if (!(v > 0)) return 0;
        return 1 + Math.min(3, Math.floor((pool.findIndex((x) => x >= v) / Math.max(1, pool.length)) * 4));
      };
      const tones = [0, 0.3, 0.52, 0.76, 1];
      const LAB = 34, availW = Math.max(300, W - 2 * 16 - LAB - 4);
      const pitch = Math.max(11, Math.min(34, Math.floor(availW / 53))), gap = Math.max(2, Math.round(pitch * 0.2)), cell = pitch - gap;
      const stepColor = (s) => (s === 0 ? fade(t.hover, 0.9) : fade(t.accent, tones[s]));
      const grid = h_flex().gap(0).children(cells.map((col, w) => v_flex().w(pitch).flex_none().gap(0).children(col.map((c) => {
        const s = step(c, w), isToday = dayKey(today) === c.k;
        const tip = this.heat === "daily" ? `${c.day.toDateString()} · ${c.v ? `${fmt(c.v)} tokens${byDay.get(c.k) && !mf ? ` · ${byDay.get(c.k)[4]} sessions · ≈${usd(byDay.get(c.k)[2])}` : ""}` : "no use"}`
          : `Week of ${c.day.toDateString().slice(4, 10)} · ${fmt(weekSums[w])} tokens`;
        return div().id(`y-${c.k}`).w(pitch).h(pitch).flex_none().flex().items_center().justify_center()
          .child(div().size(cell).rounded(Math.max(2, cell * 0.22)).bg(s == null ? "#00000000" : stepColor(s))
            .when(isToday, (el) => el.border(1.5).border_color(t.foreground))
            .when(s != null, (el) => el.tooltip(tip)));
      }))));
      // Month names above the first week of each month.
      const months = div().relative().h(18).ml(LAB);
      let lastMonth = -1;
      cells.forEach((col, w) => {
        const first = col.find((c) => c.day.getDate() <= 7 && c.day.getDay() === 0) ?? col[0], mo = col[3].day.getMonth();
        if (mo !== lastMonth && (col[0].day.getDate() <= 7 || w === 0)) { months.child(div().absolute().left(w * pitch).top(0).text_size(11).text_color(t.dim).child(MONTHS[mo])); lastMonth = mo; }
        void first;
      });
      const rowsEl = div().relative().w(LAB).h(pitch * 7).flex_none();
      for (const [i, name] of [[0, "Sun"], [2, "Tue"], [4, "Thu"], [6, "Sat"]]) rowsEl.child(div().absolute().left(0).top(i * pitch + pitch / 2 - 7).text_size(11).text_color(t.dim).child(name));
      return card()
        .child(title("Tokens history", metricsLine(r), segmented("heat", [["daily", "Daily"], ["weekly", "Weekly"]], this.heat, (k, cx) => { this.heat = k; localStorage.setItem("heat", k); cx.notify(); })))
        .child(v_flex().gap(0).child(months).child(h_flex().items_start().child(rowsEl).child(grid)))
        .child(h_flex().items_center().gap(6).justify_end()
          .child(div().text_size(11).text_color(t.dim).child("Less"))
          .children([0, 1, 2, 3, 4].map((s) => div().size(11).rounded(3).bg(stepColor(s))))
          .child(div().text_size(11).text_color(t.dim).child(`More · ${fmt(inWindow)} tokens in the last 53 weeks`)))
        .child(divider())
        .child(hourGrid(pitch, gap, LAB, stepColor));
    };

    // Earlier weeks: each weekly limit's past windows, a row per week split into its 7 days (reset to
    // reset). A day's bar is its share of the limit, estimated from its tokens at this week's rate (this
    // week's tokens per point used); a stored reading replaces the estimate's total where one exists.
    // Under half a percent draws no bar: a sliver that thin reads as a line.
    const CW = 22, CG = 4, CH_ = 18, RANGE_W = 76, TOTAL_W = 48, MIN_BAR = 0.5;
    const weekRange = (a, b) => {
      const x = new Date(a * 1000), y = new Date((b - 60) * 1000);
      return `${MONTHS[x.getMonth()]} ${x.getDate()}–${x.getMonth() === y.getMonth() ? "" : `${MONTHS[y.getMonth()]} `}${y.getDate()}`;
    };
    const weekTone = (v) => (v >= 100 ? t.blocked ?? t.ansi1 : v >= 85 ? t.ansi3 : null);
    const pastWeeks = (s) => {
      const m = s.week, c = calib(s);
      if (!c) return null;
      const { len, sumTok, curStart, perPt, realAt } = c;
      const rows = [];
      for (let w = 0; w < 10; w++) {
        const start = curStart - w * len, end = start + len;
        if (end < now - 75 * DAY) break;
        const days = Array.from({ length: 7 }, (_x, i) => {
          const a = start + i * DAY;
          if (w === 0 && a > now) return null;
          return sumTok(a, Math.min(a + DAY, w === 0 ? now + HOUR : end)) / perPt;
        });
        const est = days.reduce((n, v) => n + (v ?? 0), 0), real = w === 0 ? m.pct : realAt(end);
        const k = real != null && est > 0 ? real / est : 1;
        // An estimate stops at 100%: past it the limit was used up (the running line shows on which day).
        rows.push({ w, start, end, days: days.map((v) => (v == null ? null : v * k)), total: real ?? Math.min(100, est), estimated: real == null });
      }
      while (rows.length > 1 && rows[rows.length - 1].total === 0) rows.pop();
      return rows;
    };
    const weeksColumn = (s) => {
      const { sub, week: m } = s, all = pastWeeks(s);
      // The oldest weeks that round to 0% say nothing; the list ends at the last week with use.
      let end = all?.length ?? 0;
      while (end > 1 && all[end - 1].total < MIN_BAR) end--;
      const rows = all?.slice(0, end);
      const head = h_flex().h(22).gap(8).items_center().child(logo(sub.kind, 14, t.foreground)).child(div().text_size(13).font_semibold().child(SHORT[sub.kind]))
        .child(label(`resets ${DAYS[new Date(m.resetsAt * 1000).getDay()]} ${clock(m.resetsAt)}`));
      const col = v_flex().flex_1().min_w(RANGE_W + 7 * CW + 6 * CG + TOTAL_W + 16).gap(0).child(head);
      if (!rows) return col.child(div().h(22).text_size(11).text_color(t.dim).child(m.pct < 3 ? "Not enough data yet: under 3% used this week" : "Not enough data yet"));
      const scale = Math.min(100, Math.max(25, ...rows.flatMap((r) => r.days.map((v) => v ?? 0))));
      const cells = (fn) => h_flex().w(7 * CW + 6 * CG).flex_none().gap(CG).items_end().children(Array.from({ length: 7 }, (_x, i) => fn(i)));
      col.child(h_flex().h(18).gap(8).items_end().child(div().w(RANGE_W).flex_none())
        .child(cells((i) => div().w(CW).flex_none().flex().justify_center().text_size(11).text_color(t.dim).child(DAYS[new Date((rows[0].start + i * DAY + 12 * HOUR) * 1000).getDay()][0]))));
      for (const r of rows) {
        const tone = weekTone(r.total), base = tone ?? t.muted;
        const fill = fade(base, r.estimated ? (tone ? 0.4 : 0.3) : tone ? 0.75 : 0.6);
        const plot = cells((i) => {
          const v = r.days[i];
          return v_flex().id(`ew-${sub.kind}-${r.w}-${i}`).w(CW).h(CH_).flex_none().justify_end()
            .tooltip(v == null ? "Still ahead" : `${new Date((r.start + i * DAY) * 1000).toDateString().slice(0, 10)} ${clock(r.start)} on: ${r.estimated ? "≈" : ""}${pct1(v)} of the week's limit`)
            .when(v >= MIN_BAR, (el) => el.child(div().w_full().h(Math.max(3, (Math.min(scale, v) / scale) * CH_)).rounded_t(2).bg(fill)));
        });
        col.child(h_flex().h(22).gap(8).items_center()
          .child(div().w(RANGE_W).flex_none().truncate().text_size(11).text_color(r.w === 0 ? t.muted : t.dim).child(r.w === 0 ? "This week" : weekRange(r.start, r.end)))
          .child(plot)
          .child(div().w(TOTAL_W).flex_none().text_right().text_size(13).text_color(tone ?? (r.estimated ? t.muted : t.foreground))
            .child(`${r.estimated ? "≈" : ""}${Math.round(Math.min(r.total, 999))}%`)));
      }
      return col;
    };
    const earlierBlock = () => {
      const list = subs.filter((s_) => s_.week && s_.week.resetsAt);
      if (!list.length) return null;
      return v_flex().gap(8)
        .child(h_flex().gap(8).items_baseline().child(div().text_size(13).font_semibold().child("Earlier weeks"))
          .child(label("each day's share of the weekly limit")))
        .child(h_flex().gap(24).items_start().flex_wrap().children(list.map(weeksColumn)))
        .child(label("≈ estimated from tokens at this week's rate; totals without ≈ are readings the dashboard kept."));
    };

    // Worth a look: what the numbers suggest doing (the raw changes are under the filters, in What
    // changed). Every agent, not the filters. Shown only when something holds; the strongest first, at most five.
    const worth = () => {
      const all = views.find((v) => v.id === "all") ?? views[0];
      const items = [];
      const add = (rank, text, detail, tone) => items.push({ rank, text, detail, tone });
      const warn = t.ansi3, bad = t.blocked ?? t.ansi1;
      // Limits: one runs out while another has room; limits nobody uses; the rate right now.
      const over = subs.filter((s_) => s_.wp && (s_.wp.runsOutAt || s_.wp.state === "out"));
      const roomy = subs.filter((s_) => s_.wp?.state === "on" && !s_.wp.runsOutAt && s_.wp.projected < 70);
      const outWords = (s_) => (s_.wp.state === "out" ? "is used up" : `runs out ${when(halfHour(s_.wp.runsOutAt))}`);
      if (over.length && roomy.length)
        add(90, `${over[0].sub.name} ${outWords(over[0])}; ${roomy[0].sub.name} is heading for only ${Math.round(roomy[0].wp.projected)}%.`, "moving some work there would spread the week", bad);
      if (over.length) {
        // "Claude & GPT via agy · 5h" and "· 7d" read as one limit with two windows.
        const idle = new Map();
        for (const s_ of subs) for (const m of s_.sub.meters.filter((x) => x.pct === 0)) {
          const [base, ...win] = m.label.includes(" · ") ? m.label.split(" · ") : [SHORT[s_.sub.kind], m.label];
          idle.set(base, [...(idle.get(base) ?? []), ...win]);
        }
        const names = [...idle].slice(0, 2).map(([base, win]) => (win.length ? `${base} (${win.join(" and ")})` : base));
        if (names.length) add(80, `${names.join(" and ")} ${names.length > 1 ? "are" : "is"} unused (0%) while ${over[0].sub.name} ${outWords(over[0])}.`, null, warn);
      }
      for (const s_ of subs) {
        const { sub, week: m, wp } = s_;
        if (!m || wp?.state !== "on") continue;
        const use = this.windowUse(sub, m), perPct = use && m.pct >= 1 ? use.cost / m.pct : null;
        const cost = (this.historyOf(sub)?.lastHour ?? []).reduce((n, r) => n + r[2], 0);
        if (!perPct || !(cost > 0)) continue;
        const rate = cost / perPct, left = 100 - m.pct, hours = left / rate, open = usable(now, m.resetsAt) / HOUR;
        if (rate >= 0.5 && hours < open)
          add(85, `At last hour's ${pct1(rate)}/h, the ${Math.round(left)}% left of ${sub.name} lasts ≈${Math.max(1, Math.round(hours))} working hours.`, `${Math.round(open)} working hours until it resets ${when(m.resetsAt)}`, warn);
      }
      for (const s_ of subs.filter((x) => x.week)) {
        const stored = Object.entries(this.peaks[`${s_.sub.kind}:${s_.sub.id}:${s_.week.key}`] ?? {}).filter(([r]) => Number(r) < s_.week.resetsAt - 3 * HOUR)
          .sort((a, b) => Number(a[0]) - Number(b[0])).slice(-5);
        const dry = stored.filter(([, v]) => v >= 100).length;
        if (dry >= 2) add(60, `${s_.sub.name} ran dry in ${dry} of the last ${stored.length} weeks.`, null, warn);
      }
      // History: a big model on a helper agent, the cache hit rate, late hours, marathon sessions.
      const wk = all?.ranges?.week, weekTok = wk ? tokens(wk.tot) : 0;
      if (weekTok > 0) {
        const big = /opus|fable|mythos/;
        const cheap = (wk.models ?? []).filter((m) => /sonnet|haiku/.test(m[0]) && tokens(m.slice(1, 6)) > 0).sort((a, b) => tokens(b.slice(1, 6)) - tokens(a.slice(1, 6)))[0];
        for (const [type, byModel] of Object.entries(wk.types ?? {})) {
          if (type === "main") continue;
          for (const [mid, [tok, cost]] of Object.entries(byModel)) {
            if (!big.test(mid) || tok / weekTok < 0.2) continue;
            const saving = cheap ? cost - tok * (cheap[7] / tokens(cheap.slice(1, 6))) : 0;
            add(55, `${type} agents ran on ${model(mid)} for ${Math.round((tok / weekTok) * 100)}% of the last 7 days' tokens.`,
              saving > 1 ? `on ${model(cheap[0])}, ≈${usd(saving)} less at list prices` : `${fmt(tok)} tokens · ≈${usd(cost)} at list prices`, null);
          }
        }
        const hit = (a) => { const d = a[0] + a[2] + a[3] + a[4]; return d > 0 ? a[4] / d : null; };
        const hc = hit(wk.tot), hp = wk.prev && tokens(wk.prev) > 0 ? hit(wk.prev) : null;
        if (hc != null && hp != null && hp - hc >= 0.1)
          add(50, `Cache hit rate fell to ${Math.round(hc * 100)}% (was ${Math.round(hp * 100)}%).`, "more of the context was sent or written fresh instead of read from cache", null);
        const recent = (all.hourly ?? []).filter((h) => h[0] * HOUR >= now - 7 * DAY), sum = recent.reduce((n, h) => n + h[1], 0);
        const late = recent.filter((h) => [22, 23, 0, 1].includes(new Date(h[0] * HOUR * 1000).getHours())).reduce((n, h) => n + h[1], 0);
        if (sum > 0 && late / sum >= 0.4) add(30, `${Math.round((late / sum) * 100)}% of the last 7 days' tokens landed between 22:00 and 02:00.`, null, null);
        const long = (all.sessions ?? []).filter((x) => x.last >= now - 7 * DAY && x.last - x.first > 8 * HOUR && tokens(x.t) > 0 && x.t[4] / tokens(x.t) >= 0.9);
        if (long.length) {
          const tok = long.reduce((n, x) => n + tokens(x.t), 0), cr = long.reduce((n, x) => n + x.t[4], 0);
          add(35, `${long.length} ${long.length === 1 ? "session" : "sessions"} in the last 7 days ran over 8 hours; ${Math.round((cr / tok) * 100)}% of their ${fmt(tok)} tokens were context read again.`, "a fresh session per task keeps the context small", null);
        }
      }
      if (!items.length) return null;
      items.sort((a, b) => b.rank - a.rank);
      return card().gap(8)
        .child(title("Worth a look", "suggestions from the limits and the last 7 days, across every agent; the filters don't apply"))
        .child(v_flex().children(items.slice(0, 5).map((it, i) => h_flex().id(`worth-${i}`).h(28).gap(8).items_center()
          .tooltip(it.detail ? `${it.text}\n${it.detail}` : it.text)
          .child(div().size(6).flex_none().rounded_full().bg(it.tone ?? fade(t.muted, 0.6)))
          .child(div().flex_1().min_w(0).truncate().text_size(13).child(it.text))
          .when(Boolean(it.detail), (el) => el.child(div().flex_none().max_w(360).truncate().text_size(11).text_color(t.dim).child(it.detail))))));
    };

    // By agent type: your own sessions and each kind of subagent, each bar split by model in the
    // models' colors, its length the type's share of the tokens.
    const typesCard = (rd, top, colorOf) => {
      const order = [...top, "other"], rows = [];
      for (const [type, byModel] of Object.entries(rd.types ?? {})) {
        let tok = 0, prev = rd.prevTypes ? 0 : null;
        const parts = new Map();
        for (const [m, [a]] of Object.entries(byModel)) {
          if (mf && m !== mf) continue;
          const k = top.includes(m) ? m : "other";
          tok += a; parts.set(k, (parts.get(k) ?? 0) + a);
        }
        if (rd.prevTypes) for (const [m, v] of Object.entries(rd.prevTypes[type] ?? {})) if (!mf || m === mf) prev += v;
        if (tok > 0) rows.push({ type, tok, prev, parts });
      }
      rows.sort((a, b) => b.tok - a.tok);
      const sum = rows.reduce((n, r) => n + r.tok, 0) || 1;
      return card()
        .child(title("By agent type", "main is the session you talk to; the rest are the subagents it started · split by model, in the colors above"))
        .child(v_flex().children(rows.slice(0, 10).map((r) => {
          const ch = change(r.tok, r.prev), pct = (r.tok / sum) * 100;
          return h_flex().id(`type-${r.type}`).h(30).gap(12).items_center().border_b(1).border_color(fade(t.border, 0.5))
            .child(div().w(200).flex_none().truncate().text_size(13).font_medium().child(r.type))
            .child(h_flex().flex_1().min_w(80).h(8).rounded(4).bg(t.hover).overflow_hidden()
              .children(order.filter((k) => r.parts.get(k) > 0).map((k) => div().id(`type-${r.type}-${k}`).h_full().flex_grow((r.parts.get(k) / sum) * 100).bg(colorOf(k))
                .tooltip(`${r.type} on ${k === "other" ? "other models" : model(k)}: ${fmt(r.parts.get(k))} tokens`)))
              .child(div().h_full().flex_grow(((sum - r.tok) / sum) * 100)))
            .child(div().w(44).flex_none().text_right().text_size(13).text_color(t.muted).child(pct > 0 && pct < 1 ? "<1%" : `${Math.round(pct)}%`))
            .child(div().w(64).flex_none().text_right().text_size(13).child(fmt(r.tok)))
            .child(div().w(96).flex_none().text_right().text_size(13).text_color(ch?.color ?? t.dim).child(ch?.text ?? ""));
        })))
        .when(!rows.length, (el) => el.child(label("No agent types for this filter")));
    };

    // What changed: the biggest moves against the period before, across projects, models and agent
    // types. A bar goes left for less, right for more, all in one neutral color.
    const changesCard = (rd) => {
      if (!rd.prevTypes) return null;
      const items = [], two_ = (map, k, i, v) => { const e = map.get(k) ?? [0, 0]; e[i] += v; map.set(k, e); };
      // Models and agent types from the split by type, which holds both periods whole.
      const mods = new Map(), types = new Map(), projs = new Map();
      for (const [ty, bm] of Object.entries(rd.types ?? {})) for (const [m, [v]] of Object.entries(bm)) if (!mf || m === mf) { two_(mods, m, 0, v); two_(types, ty, 0, v); }
      for (const [ty, bm] of Object.entries(rd.prevTypes)) for (const [m, v] of Object.entries(bm)) if (!mf || m === mf) { two_(mods, m, 1, v); two_(types, ty, 1, v); }
      for (const pr of rd.projects) two_(projs, project(pr[0]), 0, mf ? pr[9]?.[mf]?.[0] ?? 0 : pr[2] + pr[3] + pr[4] + pr[5] + pr[6]);
      for (const [name, bm] of Object.entries(rd.prevProjects ?? {})) for (const [m, v] of Object.entries(bm)) if (!mf || m === mf) two_(projs, name, 1, v);
      const push = (kind, name, [c, p]) => { if (c !== p) items.push({ kind, name, c, p, d: c - p }); };
      if (!mf) for (const [m, v] of mods) push("model", model(m), v);
      for (const [ty, v] of types) push("agent type", ty, v);
      for (const [name, v] of projs) push("project", name, v);
      items.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
      const shown = items.slice(0, 6), max = Math.max(1, ...shown.map((x) => Math.abs(x.d)));
      if (!shown.length) return null;
      const barC = fade(t.muted, 0.7);
      return card()
        .child(title("What changed", "the biggest moves against the period before, by project, model and agent type"))
        .child(v_flex().children(shown.map((x, i) => {
          const w = (Math.abs(x.d) / max) * 100, words = x.p === 0 ? "new" : x.c === 0 ? "gone" : change(x.c, x.p)?.text ?? "";
          return h_flex().id(`moved-${i}`).h(30).gap(12).items_center().border_b(1).border_color(fade(t.border, 0.5))
            .tooltip(`${x.name} (${x.kind}): ${fmt(x.p)} → ${fmt(x.c)} tokens`)
            .child(div().w(200).flex_none().truncate().text_size(13).font_medium().child(x.name))
            .child(div().w(80).flex_none().truncate().text_size(11).text_color(t.dim).child(x.kind))
            .child(h_flex().flex_1().min_w(120).h(14).items_center()
              .child(h_flex().flex_1().h(8)
                .child(div().h_full().flex_grow(x.d < 0 ? 100 - w : 100))
                .when(x.d < 0, (el) => el.child(div().h_full().flex_grow(w).rounded_l(2).bg(barC))))
              .child(div().w(1).h(14).flex_none().bg(t.border))
              .child(h_flex().flex_1().h(8)
                .when(x.d > 0, (el) => el.child(div().h_full().flex_grow(w).rounded_r(2).bg(barC)))
                .child(div().h_full().flex_grow(x.d > 0 ? 100 - w : 100))))
            .child(div().w(96).flex_none().text_right().text_size(13).text_color(t.muted).child(words))
            .child(div().w(120).flex_none().text_right().text_size(11).text_color(t.dim).child(`${fmt(x.p)} → ${fmt(x.c)}`));
        })));
    };

    const historyView = () => {
      if (!hist) return card().child(label(this.busy ? "Reading transcripts… the first time takes a few seconds." : this.error ?? "No token history found"));
      const out = [];
      const rd = range;
      const mrow = mf ? rd.models.find((m) => m[0] === mf) : null;
      const tot = mf ? (mrow ? mrow.slice(1, 8) : [0, 0, 0, 0, 0, 0, 0]) : rd.tot;
      const allTok = tokens(tot);
      const prevTok = rd.prev ? (mf ? mrow?.[8] ?? 0 : tokens(rd.prev)) : null;
      out.push(filters());
      if (!allTok) {
        out.push(card().child(label(mf ? `${model(mf)} has no use in this range` : "Nothing in this range")));
      } else {
        const top = mf ? [mf] : rd.models.slice(0, 6).map((m) => m[0]);
        const colorOf = (k) => { const i = top.indexOf(k); return i >= 0 ? PAL[i % PAL.length] : t.dim; };
        const ch = change(allTok, prevTok);
        const start = { day: now - DAY, week: new Date().setHours(0, 0, 0, 0) / 1000 - 6 * DAY, month: new Date().setHours(0, 0, 0, 0) / 1000 - 29 * DAY, all: 0 }[this.range];
        const cands = hist.sessions.filter((s) => s.last >= start && (!mf || s.model === mf)).sort((a, b) => tokens(b.t) - tokens(a.t));
        // The earlier period the change compares with: the same stretch one period back, to this hour.
        const day0 = new Date().setHours(0, 0, 0, 0) / 1000;
        const back = { day: [now - 2 * DAY, now - DAY], week: [day0 - 13 * DAY, now - 7 * DAY], month: [day0 - 29 * DAY - 30 * DAY, now - 30 * DAY] }[this.range];
        const stamp = (ts) => (this.range === "day" ? `${DAYS[new Date(ts * 1000).getDay()]} ${clock(ts)}` : `${new Date(ts * 1000).toDateString().slice(4, 10)}${ts === back[1] ? ` ${clock(ts)}` : ""}`);
        const text = (s, c) => div().text_size(13).text_color(c ?? t.muted).whitespace_nowrap().child(s);
        const piece = (v, name) => h_flex().gap(4).items_baseline().child(div().text_size(13).font_medium().child(v)).child(text(name, t.dim));
        out.push(h_flex().gap(24).items_baseline().flex_wrap()
          .child(h_flex().gap(8).items_baseline().child(div().text_size(20).font_medium().child(fmt(allTok)))
            .child(div().text_size(13).text_color(t.muted).child(`tokens${ch ? "," : ""}`))
            .when(Boolean(ch), (e) => e.child(div().text_size(13).text_color(ch.color).child(ch.text))))
          .child(piece(fmt(tot[0]), "input")).child(piece(fmt(tot[1]), "output")).child(piece(fmt(tot[2] + tot[3]), "cache write")).child(piece(fmt(tot[4]), "cache read"))
          .child(piece(thousands(tot[5]), "requests"))
          .child(div().flex_1())
          .child(h_flex().gap(4).items_baseline().child(div().text_size(15).font_medium().child(`≈${usd(tot[6])}`)).child(text("at list prices", t.dim))));
        out.push(back && prevTok != null ? div().text_size(11).text_color(t.muted).child(`Changes compare with ${stamp(back[0])} – ${stamp(back[1])}, the same stretch one period earlier.`)
          : this.range === "all" ? null : label("No earlier period on record to compare with."));
        out.push(changesCard(rd));
        out.push(modelsCard(rd, top, colorOf, allTok));
        out.push(typesCard(rd, top, colorOf));
        out.push(h_flex().gap(16).items_stretch().child(projectsCard(rd, allTok)).child(sessionsCard(cands)));
      }
      const r = records();
      out.push(calendar(r));
      return v_flex().gap(16).children(out.filter(Boolean));
    };

    const updated = this.busy ? "Updating…" : this.summary?.at ? `updated ${ago(now - this.summary.at)}` : "";
    const hero = headlines(), worthRow = worth(), earlier = earlierBlock();
    const hourCard = subs.length ? lastHour() : null;
    // Every limit in one card: each subscription's week strip and its other limits, then the earlier weeks.
    const limits = subs.length
      ? card().gap(16)
        .child(title("Limits"))
        .children(subs.flatMap((s_, i) => (i ? [divider(), subBlock(s_)] : [subBlock(s_)])))
        .when(Boolean(earlier), (el) => el.child(divider()).child(earlier))
      : card().child(label(this.busy ? "Reading…" : "No subscription has reported its limits yet. Limits appear after an agent runs with the usage statusLine."));
    return v_flex().id("usage-dashboard").track_focus(this.handle).size_full().bg(t.popover).text_color(t.foreground).text_size(13)
      .on_key_down((e, cx) => {
        if (e.key === "escape") { if (this.open) this.open = null; else closeOverlay(props().overlay); cx.notify(); cx.stop_propagation(); }
        else if (["1", "2", "3", "4"].includes(e.key) && !this.open) this.setRange(RANGES[Number(e.key) - 1][0], cx);
      })
      .child(h_flex().flex_none().h(48).px(PAD).gap(8).items_center().border_b(1).border_color(t.border)
        .child(h_flex().gap(8).items_baseline()
          .child(div().text_size(15).font_semibold().child("Usage"))
          .child(label(`Local files only${updated ? ` · ${updated}` : ""}`)))
        .child(div().flex_1())
        .child(iconButton("usage-refresh", "refresh", "Read again", (_e, cx) => this.reload(cx)))
        .child(iconButton("usage-close", "close", "Close", () => closeOverlay(props().overlay))))
      .child(v_flex().id("usage-body").flex_1().min_h(0).overflow_y_scrollbar().px(PAD).py(24).gap(24)
        .on_size_change((size, cx) => {
          const z = Number(settings()?.zoom) || 1, w = size.width / z - 2 * PAD;
          if (Math.abs(w - this.W) > 2) { this.W = w; cx.notify(); }
        })
        .child(hero)
        .when(Boolean(worthRow), (el) => el.child(worthRow))
        .child(limits)
        .when(Boolean(hourCard), (el) => el.child(hourCard))
        // The filter bar: everything under it follows the filters.
        .child(div().h(1).flex_none().bg(t.border))
        .child(historyView())
        .when(Boolean(this.error) && Boolean(hist), (el) => el.child(div().text_size(13).text_color(t.blocked).child(this.error)))
        .child(label("≈ costs: Claude at Anthropic API list prices, OpenCode as OpenCode records or prices it, Antigravity at rough Gemini API prices. A subscription doesn't bill per token; this shows how much work it covered.")));
  }
}
