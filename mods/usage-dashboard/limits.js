// A copy of ../agent-usage/data.js (mods can't import outside their own folder): how each
// agent reports its subscription limits. Keep the two in step when one changes.
// What each agent hands over about its usage, turned into one shape:
//   { key, name, accounts: [{ id, label, plan, ident, at, source, meters, sessions }], note }
//   meter: { key, label, pct (0..100 used, or null), text, reset (seconds, or null), empty (seconds, or null) }
// Only local files the agents write themselves. Nothing here talks to the network.

import { exec, home, readTextFile } from "herdr";
import * as fs from "fs/promises";

export const STATE = () => `${home()}/.local/state/herdr-agent-usage`;
const OPENCODE_DB = () => `${home()}/.local/share/opencode/opencode.db`;

export function span(s) {
  s = Math.max(0, Math.round(s));
  if (s >= 86400) return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.max(1, Math.floor(s / 60))}m`;
}
export const ago = (s) => (s < 60 ? "just now" : `${span(s)} ago`);

// At the pace so far in this window, when would it reach 100 %? Only if before the reset.
function emptyIn(used, len, reset) {
  const elapsed = len - reset;
  if (!(used > 0) || used >= 100 || elapsed < len * 0.1) return null;
  const t = (100 - used) / (used / elapsed);
  return t < reset ? t : null;
}

// ---- Claude Code: the statusLine reports, one file per Herdr terminal.

export async function readClaudeFiles() {
  let names = [];
  try { names = (await fs.readdir(STATE())).filter((n) => /^[A-Za-z0-9]+\.json$/.test(n)); } catch { /* not there yet */ }
  const files = {};
  for (const n of names) {
    try { const j = JSON.parse(await readTextFile(`${STATE()}/${n}`) ?? "null"); if (j) files[n.slice(0, -5)] = j; } catch { /* half written */ }
  }
  return files;
}

const CLAUDE_LIMITS = [["five_hour", "5h", 5 * 3600], ["seven_day", "7d", 7 * 86400]];

export function claudeAccounts(files, openAgents, now) {
  const short = (d) => d.replace(home(), "~");
  const byDir = new Map();
  for (const [terminal, f] of Object.entries(files)) {
    const dir = f.account?.dir ?? `${home()}/.claude`;
    const acc = byDir.get(dir) ?? { id: dir, sessions: [], at: 0, report: null, email: null, plan: null };
    if (f.at > acc.at) { acc.at = f.at; acc.email = f.account?.email ?? acc.email; acc.plan = f.account?.plan ?? acc.plan; }
    if (f.rate_limits && (!acc.report || f.at > acc.report.at)) acc.report = f;
    // A terminal keeps its report after the agent quits: count it only while Claude still runs there.
    const a = openAgents.get(terminal);
    if (a && (a.program?.key ?? "claude") === "claude") acc.sessions.push({ agent: a, pct: f.ctx != null && f.ctx_size ? (f.ctx / f.ctx_size) * 100 : null, tokens: f.ctx });
    byDir.set(dir, acc);
  }
  return [...byDir.values()].sort((a, b) => b.at - a.at).map((acc) => {
    const d = short(acc.id);
    const limits = acc.report?.rate_limits ?? {};
    return {
      id: acc.id,
      label: d === "~/.claude" ? "default" : d.split("/").pop().replace(/^\.?claude[-_]?/, "") || d,
      plan: acc.plan, ident: acc.email ?? d, at: acc.at, source: "statusLine cache", sessions: acc.sessions,
      meters: CLAUDE_LIMITS.map(([key, label, len]) => {
        const l = limits[key];
        if (!l || !(l.resets_at > now)) return { key, label, pct: null, text: l ? "reset" : "no window", reset: null, empty: null };
        const reset = l.resets_at - now;
        return { key, label, pct: l.used_percentage, text: `${Math.round(l.used_percentage)}% used`, reset, empty: emptyIn(l.used_percentage, len, reset), resetsAt: l.resets_at };
      }),
    };
  });
}

// ---- OpenCode: its own database (read-only) and its own cached price catalog.
// Go measures usage in dollars at each model's token prices. The caps aren't stored locally:
// $60 a month, 5h = 20 % and a week = 50 % of it (OpenCode Go docs give the shares). The
// monthly period follows the paid date, which isn't on disk either, so it's the last 30 days.
// A local estimate: OpenCode's own console may count differently.
const GO_CAPS = { fiveHour: 12, week: 30, month: 60 };

const OC_MESSAGES = `
select time_created as t, json_extract(data,'$.providerID') as p, json_extract(data,'$.modelID') as m,
       json_extract(data,'$.cost') as c, json_extract(data,'$.tokens') as k
  from message where json_extract(data,'$.role')='assistant' and time_created > (strftime('%s','now')-31*86400)*1000
   and id not in (select id from session_message) -- newer OpenCode copies old messages into session_message
union all
select time_created, json_extract(data,'$.model.providerID'), json_extract(data,'$.model.id'),
       json_extract(data,'$.cost'), json_extract(data,'$.tokens')
  from session_message where type='assistant' and time_created > (strftime('%s','now')-31*86400)*1000
order by 1;`;
const OC_PRICES = `
select m.key as id, json_extract(m.value,'$.cost.text') as cost
  from kv, json_each(json_extract(json_extract(kv.value,'$.body'),'$."opencode-go".models')) m
 where kv.key='models-dev:v3:catalog';`;

async function sql(query) {
  const r = await exec("sqlite3", ["-readonly", "-json", OPENCODE_DB(), query], { timeout: 10_000 });
  if (r.code !== 0) throw new Error(r.stderr);
  return r.stdout.trim() ? JSON.parse(r.stdout) : [];
}

export async function readOpenCode(prices) {
  if ((await exec("test", ["-f", OPENCODE_DB()])).code !== 0) return null;
  if (!prices) {
    prices = {};
    for (const row of await sql(OC_PRICES)) { try { prices[row.id] = JSON.parse(row.cost); } catch { /* skip */ } }
  }
  const rows = (await sql(OC_MESSAGES)).filter((r) => r.p === "opencode-go");
  return { prices, rows };
}

function cost(r, prices) {
  if (r.c > 0) return r.c;
  const k = typeof r.k === "string" ? JSON.parse(r.k) : r.k, p = prices[r.m];
  if (!k || !p) return 0;
  const inP = p.input?.price ?? 0, outP = p.output?.price ?? 0;
  return ((k.input ?? 0) * inP + ((k.output ?? 0) + (k.reasoning ?? 0)) * outP
    + (k.cache?.read ?? 0) * (p.input?.cache?.read ?? inP) + (k.cache?.write ?? 0) * (p.input?.cache?.write ?? inP)) / 1e6;
}

export function openCodeAccount(oc, now) {
  if (!oc) return null;
  const msgs = oc.rows.map((r) => ({ t: r.t / 1000, usd: cost(r, oc.prices) }));
  // 5h: starts at the first use and lasts five hours (OpenCode Go docs).
  let start = null;
  for (const m of msgs) if (start == null || m.t >= start + 5 * 3600) start = m.t;
  const fiveOpen = start != null && now < start + 5 * 3600;
  // Week: resets Monday 00:00 UTC (OpenCode Go docs).
  const d = new Date(now * 1000), monday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)) / 1000;
  const sum = (from) => msgs.filter((m) => m.t >= from).reduce((a, m) => a + m.usd, 0);
  const meter = (key, label, spent, cap, reset, len) => {
    const pct = Math.min(100, (spent / cap) * 100);
    return { key, label, pct, text: `$${spent.toFixed(2)} / $${cap}`, reset, empty: len ? emptyIn(pct, len, reset) : null, resetsAt: reset != null ? Math.round(now + reset) : null };
  };
  const last = msgs.length ? msgs[msgs.length - 1].t : null;
  return {
    id: "opencode-go", label: "Go", plan: null, ident: "~/.local/share/opencode", at: last, source: "local estimate · opencode.db",
    sessions: [],
    meters: [
      fiveOpen ? meter("5h", "5h", sum(start), GO_CAPS.fiveHour, start + 5 * 3600 - now, 5 * 3600)
        : { key: "5h", label: "5h", pct: 0, text: "no window", reset: null, empty: null },
      meter("7d", "7d", sum(monday), GO_CAPS.week, monday + 7 * 86400 - now, 7 * 86400),
      meter("30d", "30d", sum(now - 30 * 86400), GO_CAPS.month, null, null),
    ],
  };
}

// ---- Antigravity CLI: its statusLine (agy-statusline.sh) leaves one file per Herdr terminal
// with the account's weekly quota buckets, as agy reports them.

const AGY_STATE = () => `${STATE()}/antigravity`;
// Gemini = Antigravity's own models; 3P = third-party models (Claude, GPT, ...) routed through it.
const AGY_BUCKETS = [["gemini-5h", "Gemini · 5h", 5 * 3600], ["gemini-weekly", "Gemini · 7d", 7 * 86400],
  ["3p-5h", "Claude & GPT via agy · 5h", 5 * 3600], ["3p-weekly", "Claude & GPT via agy · 7d", 7 * 86400]];

export async function readAntigravity() {
  let names = [];
  try { names = (await fs.readdir(AGY_STATE())).filter((n) => /^[A-Za-z0-9]+\.json$/.test(n)); } catch { return {}; }
  const files = {};
  for (const n of names) {
    try { const j = JSON.parse(await readTextFile(`${AGY_STATE()}/${n}`) ?? "null"); if (j) files[n.slice(0, -5)] = j; } catch { /* half written */ }
  }
  return files;
}

export function antigravityAccount(files, openAgents, now) {
  const list = Object.entries(files);
  if (!list.length) return null;
  const newest = list.reduce((a, b) => (b[1].at > a[1].at ? b : a))[1];
  const latest = list.filter(([, f]) => f.quota).reduce((a, b) => (!a || b[1].at > a[1].at ? b : a), null)?.[1];
  // A terminal keeps its report after agy quits: count it only while agy still runs there.
  const sessions = list.filter(([t]) => openAgents.get(t)?.program?.key === "antigravity").map(([t, f]) => ({
    agent: openAgents.get(t), pct: f.ctx_pct ?? (f.ctx != null && f.ctx_size ? (f.ctx / f.ctx_size) * 100 : null), tokens: f.ctx,
  }));
  const quota = latest?.quota ?? {};
  const known = AGY_BUCKETS.filter(([key]) => quota[key]);
  const extra = Object.keys(quota).filter((k) => !AGY_BUCKETS.some(([key]) => key === k)).map((k) => [k, k, null]);
  const meters = [...known, ...extra].map(([key, label, len]) => {
    const q = quota[key], resetsAt = Date.parse(q.reset_time) / 1000;
    const pct = (1 - (q.remaining_fraction ?? 1)) * 100;
    // A window that hasn't started reports 1970 as its reset.
    if (!(resetsAt > now)) return { key, label, pct: 0, text: "0% used", reset: null, empty: null };
    const reset = resetsAt - now;
    return { key, label, pct, text: `${Math.round(pct)}% used`, reset, empty: len ? emptyIn(pct, len, reset) : null, resetsAt };
  });
  return {
    id: "antigravity", label: "default", plan: newest.plan ?? null, ident: newest.email ?? "~/.gemini/antigravity-cli",
    at: newest.at, source: "agy statusLine cache", sessions, meters,
  };
}
