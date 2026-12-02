// Agent Usage: how much each subscription on this computer has used, by agent and account.
// Data comes from ./data.js (only files the agents write themselves): a section per agent, a
// block per account with its windows, and its open sessions folded under a line you can open.
// Warns once per threshold (80 %, 95 % used) per reset window.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, theme, run, exec, knownAgents, notify, checking } from "herdr";
import { STATE, span, ago, readClaudeFiles, claudeAccounts, readOpenCode, openCodeAccount, readAntigravity, antigravityAccount } from "./data.js";

const EVERY = 300;           // seconds between refreshes (5 min)
const STALE = 30 * 60;       // a report older than this is stale
const THRESHOLDS = [80, 95]; // % used

const local = (a) => !a.address.includes("/");
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

export default class AgentUsage extends View {
  init(_props, cx) {
    this.claudeFiles = {};
    this.oc = null;          // { prices, rows }
    this.agyFiles = {};      // terminal -> agy statusLine report
    this.installed = [];
    this.updated = null;
    if (checking()) return;
    cx.spawn(async (cx) => {
      await exec("mkdir", ["-p", STATE()]);
      await this.reload(cx);
    });
    // glass-plus: refresh on the clock's 5-minute marks (03:20, 03:25…), not on file changes.
    this.slot = Math.floor(Date.now() / (EVERY * 1000));
    cx.timer.every(10_000, (cx) => {
      const slot = Math.floor(Date.now() / (EVERY * 1000));
      if (slot !== this.slot) { this.slot = slot; this.reload(cx); }
    });
    this.loadAgents(cx);
    cx.timer.every(600_000, (cx) => this.loadAgents(cx));
  }

  loadAgents(cx) {
    cx.spawn(async (cx) => {
      try { this.installed = (await knownAgents()).filter((a) => a.installed); } catch { /* retried later */ }
      this.freshPrices = true; // prices refresh with the agent list
      cx.notify();
    });
  }

  async reload(cx) {
    this.claudeFiles = await readClaudeFiles();
    try { this.oc = await readOpenCode(this.freshPrices ? null : this.oc?.prices); this.freshPrices = false; } catch (e) { console.log("opencode:", String(e)); }
    this.agyFiles = await readAntigravity();
    this.updated = new Date();
    this.alert();
    cx.notify();
  }

  // Every provider installed here, in one shape (see data.js).
  providers(now) {
    const open = new Map(agents().filter(local).map((a) => [a.address, a]));
    const prog = (key) => this.installed.find((p) => p.key === key) ?? agents().find((a) => a.program?.key === key)?.program;
    const has = (key) => this.installed.some((p) => p.key === key);
    const list = [];
    let claude = claudeAccounts(this.claudeFiles, open, now);
    list.push({ key: "claude", name: "Claude", program: prog("claude"), accounts: claude,
      note: claude.length ? null : "No data yet: open a Claude Code session in Herdr." });
    if (has("opencode") || this.oc) {
      const acc = openCodeAccount(this.oc, now);
      list.push({ key: "opencode", name: "OpenCode", program: prog("opencode"), accounts: acc ? [acc] : [],
        note: acc ? null : "No opencode.db found." });
    }
    const agy = antigravityAccount(this.agyFiles, open, now);
    if (has("antigravity") || agy) {
      list.push({ key: "antigravity", name: "Antigravity", program: prog("antigravity"), accounts: agy ? [agy] : [],
        note: agy ? null : "No data yet: open agy (Antigravity CLI) once; its statusLine reports the quota." });
    }
    for (const p of this.installed) {
      if (!list.some((x) => x.key === p.key)) list.push({ key: p.key, name: p.name, program: p, accounts: [], note: "no data yet" });
    }
    return list;
  }

  alert() {
    const now = Date.now() / 1000, none = new Map();
    const all = [
      ...claudeAccounts(this.claudeFiles, none, now).map((a) => ["Claude", a]),
      ...[openCodeAccount(this.oc, now)].filter(Boolean).map((a) => ["OpenCode", a]),
      ...[antigravityAccount(this.agyFiles, none, now)].filter(Boolean).map((a) => ["Antigravity", a]),
    ];
    for (const [name, acc] of all) {
      for (const m of acc.meters) {
        if (m.pct == null || m.resetsAt == null) continue;
        const crossed = THRESHOLDS.filter((th) => m.pct >= th);
        if (!crossed.length) continue;
        const ids = crossed.map((th) => `alert:${name}:${acc.id}:${m.key}:${Math.floor(m.resetsAt / 600)}:${th}`);
        if (ids.every((id) => localStorage.getItem(id))) continue;
        ids.forEach((id) => localStorage.setItem(id, "1"));
        notify({
          title: `${name}${acc.label !== "default" ? ` (${acc.label})` : ""}: ${m.label} limit at ${Math.round(m.pct)}% used`,
          body: `Resets in ${span(m.reset)}`,
          level: crossed[crossed.length - 1] >= 95 ? "error" : "warning",
        });
      }
    }
  }

  // ---- shared pieces

  color(t, pct) { return pct == null ? t.muted : pct >= 80 ? t.ansi1 : pct >= 50 ? t.ansi3 : t.ansi2; }

  icon(t, p, size = 16) {
    if (!p?.icon) return div().size(size).flex_none();
    return p.tint ? svg(p.icon).size(size).flex_none().text_color(t.muted) : image(p.icon).size(size).flex_none();
  }

  bar(t, pct, h = 7) {
    const c = this.color(t, pct), v = Math.max(0, Math.min(100, pct ?? 0));
    return h_flex().flex_1().min_w(0).h(h).rounded(h / 2).bg(c + "2e")
      .child(div().h_full().rounded(h / 2).bg(c).flex_grow(v))
      .child(div().h_full().flex_grow(100 - v));
  }

  // An account's open sessions, folded under one line; open or closed is kept per account.
  sessions(t, provider, acc) {
    const key = `open:${provider}:${acc.id}`, open = localStorage.getItem(key) === "1";
    const worst = Math.max(...acc.sessions.map((s) => s.pct ?? 0));
    return v_flex().gap(4)
      .child(h_flex().id(`fold-${provider}-${acc.id}`).gap(6).items_center().text_size(11.5).rounded(4).cursor_pointer()
        .hover((st) => st.bg(t.hover))
        .on_click((_e, cx) => { localStorage.setItem(key, open ? "0" : "1"); cx.notify(); })
        .child(div().w(10).flex_none().text_color(t.dim).child(open ? "▾" : "▸"))
        .child(div().text_color(t.muted).child(`${acc.sessions.length} open session${acc.sessions.length === 1 ? "" : "s"}`))
        .child(div().flex_1())
        .when(!open, (el) => el.child(div().text_color(worst >= 80 ? t.ansi3 : t.dim).child(`context up to ${Math.round(worst)}%`))))
      .when(open, (el) => el.children(acc.sessions.map((s) => this.sessionRow(t, s))));
  }

  sessionRow(t, s) {
    const a = s.agent;
    const label = a.pane_name ?? (/^\d+$/.test(a.tab_name) ? a.title : a.tab_name) ?? a.address;
    return h_flex().id(`s-${a.address}`).gap(8).items_center().text_size(11.5).rounded(4)
      .cursor_pointer().hover((st) => st.bg(t.hover))
      .on_click(() => run("agent.focus", { terminal: a.address }))
      .child(div().w(22).flex_none().text_color(t.dim).child("ctx"))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(`${a.space_name} · ${label}`))
      .child(div().w(50).flex_none().child(this.bar(t, s.pct, 5)))
      .child(div().w(38).flex_none().flex().justify_end().text_color(s.pct >= 80 ? t.ansi3 : t.foreground)
        .child(s.pct == null ? "—" : `${Math.round(s.pct)}%`));
  }

  footLine(t, acc, now) {
    const age = acc.at ? now - acc.at : null, stale = acc.source.endsWith("statusLine cache") && age > STALE;
    return div().text_size(11).text_color(stale ? t.ansi3 : t.dim)
      .child(stale ? `stale ~${span(age)} ago · ${acc.source}` : `${acc.source} · ${acc.at ? `last activity ${ago(age)}` : "no activity"}`);
  }

  // ---- a section per agent, a block per account

  sections(t, providers, now) {
    return providers.map((p) => v_flex().id(`a-${p.key}`).px(14).py(12).gap(10).border_b(1).border_color(t.border)
      .child(h_flex().gap(8).items_center()
        .child(this.icon(t, p.program))
        .child(div().text_size(14).font_semibold().child(p.name))
        .child(div().flex_1())
        .child(div().text_size(11.5).text_color(t.dim).child(p.accounts.length ? plural(p.accounts.length, "account") : "")))
      .when(Boolean(p.note), (el) => el.child(div().text_size(11.5).text_color(t.dim).child(p.note)))
      .children(p.accounts.map((acc) => {
        const stale = acc.source.endsWith("statusLine cache") && now - acc.at > STALE;
        return v_flex().id(`a-${p.key}-${acc.id}`).gap(6)
          .child(h_flex().gap(6).items_center().text_size(13)
            .child(div().font_semibold().child(acc.label))
            .when(Boolean(acc.plan), (el) => el.child(div().text_color(t.muted).child(`· ${acc.plan}`)))
            .child(div().flex_1())
            .child(div().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(acc.ident)))
          .children(acc.meters.flatMap((m) => {
            const row = v_flex().gap(4).when(stale, (el) => el.opacity(0.55))
              .child(h_flex().gap(8).items_center().text_size(12)
                .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(m.label))
                .child(div().flex_none().text_color(this.color(t, m.pct)).child(m.text))
                .when(m.reset != null, (el) => el.child(div().flex_none().text_color(t.dim).child(`↻ ${span(m.reset)}`))))
              .when(m.pct != null, (el) => el.child(h_flex().w_full().child(this.bar(t, m.pct, 6))));
            return m.empty != null && !stale
              ? [row, div().text_size(11.5).text_color(t.ansi1).child(`⚠ full in ~${span(m.empty)}`)] : [row];
          }))
          .when(acc.sessions.length > 0, (el) => el.child(this.sessions(t, p.key, acc)))
          .child(this.footLine(t, acc, now));
      })));
  }

  // ---- frame

  render() {
    const t = theme(), now = Date.now() / 1000;
    const providers = this.providers(now);
    const accounts = providers.reduce((n, p) => n + p.accounts.length, 0);
    const body = this.sections(t, providers, now);

    return v_flex().id("agent-usage").size_full().min_h(0).rounded(10).overflow_hidden()
      .bg(t.background).border_1().border_color(t.border).text_color(t.foreground)
      .child(h_flex().px(14).py(10).gap(6).items_center().min_w(0).border_b(1).border_color(t.border)
        .child(div().flex_none().text_size(14).font_semibold().child("Agent Usage"))
        .child(div().flex_none().px(5).rounded(5).border_1().border_color(t.border).text_size(10.5).text_color(t.muted).child(plural(accounts, "account")))
        .child(div().flex_1().min_w(0)))
      .child(v_flex().id("usage-body").flex_1().min_h(0).overflow_y_scrollbar()
        .children(providers.length ? body : [div().p(14).text_size(12).text_color(t.dim).child("No agent with usage data yet.")]))
      .child(h_flex().px(14).py(8).gap(8).items_center().border_t(1).border_color(t.border).text_size(11.5)
        .child(div().flex_1().min_w(0).truncate().text_color(t.dim)
          .child(`Updated ${this.updated ? this.updated.toTimeString().slice(0, 5) : "—"} · every ${EVERY / 60} min`))
        // glass-plus: the full Usage dashboard (history, cost, sessions) as a large dialog.
        .child(div().id("details").flex_none().px(10).py(4).rounded(6).bg(t.raised).border_1().border_color(t.border).cursor_pointer()
          .hover((s) => s.bg(t.hover))
          .on_click(() => run("mod.open", { name: "usage-dashboard" }))
          .child("Details")));
  }
}
