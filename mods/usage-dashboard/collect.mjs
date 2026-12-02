// Token history for the Usage dashboard: Claude Code's transcripts (<config dir>/projects/**/*.jsonl),
// OpenCode's database and Antigravity's conversation databases (agy.mjs). Local files only;
// nothing here talks to the network.
//
//   node collect.mjs '{"state":"<folder>","accounts":["/Users/me/.claude", ...]}'
//
// Each transcript is read once: what was read is kept in <state>/claude-<dir>.json with how
// far each file was read, so later runs only read what was appended. Records stay there after
// Claude Code prunes old transcripts, so "All" keeps the history. Prints one JSON summary.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { antigravity } from "./agy.mjs";

const CACHE_VERSION = 2;

// $ per million tokens: input, output, 5-minute cache write, 1-hour cache write, cache read.
// Anthropic API list prices: the cost of the same tokens on the API, not what a plan bills.
const PRICES = {
  "claude-fable-5-2": [8, 40, 10, 16, 0.2],
  "claude-fable-5-1": [10, 50, 12.5, 20, 0.25],
  "claude-fable-5": [10, 50, 12.5, 20, 1],
  "claude-opus-5-5": [4, 20, 5, 8, 0.2],
  "claude-opus-5": [5, 25, 6.25, 10, 0.5],
  "claude-opus-4": [5, 25, 6.25, 10, 0.5],
  "claude-sonnet-5-5": [2, 10, 2.5, 4, 0.1],
  "claude-sonnet-5": [2, 10, 2.5, 4, 0.2],
  "claude-sonnet-4": [3, 15, 3.75, 6, 0.3],
  "claude-haiku-5-5": [0.1, 0.5, 0.125, 0.2, 0.01],
  "claude-haiku-4": [1, 5, 1.25, 2, 0.1],
};
const FAMILY = { fable: "claude-fable-5-2", opus: "claude-opus-5-5", sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5" };
const priceCache = new Map();
function price(model) {
  if (priceCache.has(model)) return priceCache.get(model);
  let p = PRICES[model];
  if (!p) {
    const prefix = Object.keys(PRICES).filter((k) => model.startsWith(k)).sort((a, b) => b.length - a.length)[0];
    const family = Object.keys(FAMILY).find((f) => model.includes(f));
    p = prefix ? PRICES[prefix] : family ? PRICES[FAMILY[family]] : null;
  }
  priceCache.set(model, p);
  return p;
}

// [key, ts, model#, cwd#, session#, input, output, cacheWrite5m, cacheWrite1h, cacheRead]
function parse(text, f) {
  const index = (list, value) => {
    let i = list.indexOf(value);
    if (i < 0) { i = list.length; list.push(value); }
    return i;
  };
  for (const line of text.split("\n")) {
    if (line.startsWith('{"type":"ai-title"')) {
      try { const j = JSON.parse(line); if (j.sessionId && j.aiTitle) (f.t ??= {})[j.sessionId] = j.aiTitle; } catch { /* half a line */ }
      continue;
    }
    if (!line.includes('"usage"') || !line.includes('"assistant"')) continue;
    let j;
    try { j = JSON.parse(line); } catch { continue; }
    const m = j?.message, u = m?.usage;
    if (j.type !== "assistant" || !u || !m.model || m.model === "<synthetic>") continue;
    const ts = Math.floor(Date.parse(j.timestamp) / 1000);
    if (!(ts > 0)) continue;
    const write = u.cache_creation_input_tokens ?? 0;
    const hour = Math.min(write, u.cache_creation?.ephemeral_1h_input_tokens ?? 0);
    f.r.push([`${m.id ?? ""}:${j.requestId ?? ""}`, ts, index(f.m, m.model), index(f.c, j.cwd ?? ""), index(f.s, j.sessionId ?? ""),
      u.input_tokens ?? 0, u.output_tokens ?? 0, write - hour, hour, u.cache_read_input_tokens ?? 0]);
  }
}

// Reads what was appended since `f.offset`, whole lines only.
function readNew(file, size, f) {
  const fd = fs.openSync(file, "r");
  try {
    const chunk = Buffer.alloc(8 << 20);
    let carry = Buffer.alloc(0), pos = f.offset;
    while (pos < size) {
      const n = fs.readSync(fd, chunk, 0, Math.min(chunk.length, size - pos), pos);
      if (n <= 0) break;
      pos += n;
      const buf = carry.length ? Buffer.concat([carry, chunk.subarray(0, n)]) : chunk.subarray(0, n);
      const end = buf.lastIndexOf(10);
      if (end < 0) { carry = Buffer.from(buf); continue; }
      parse(buf.toString("utf8", 0, end), f);
      // buf starts at f.offset: the carried bytes were never counted.
      f.offset += end + 1;
      carry = Buffer.from(buf.subarray(end + 1));
    }
  } finally { fs.closeSync(fd); }
}

function transcripts(dir, out = []) {
  let names;
  try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const d of names) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) transcripts(p, out);
    else if (d.name.endsWith(".jsonl")) out.push(p);
  }
  return out;
}

function loadCache(file) {
  try {
    const c = JSON.parse(fs.readFileSync(file, "utf8"));
    if (c.v === CACHE_VERSION && c.files) return c;
  } catch { /* first run, or an older cache */ }
  return { v: CACHE_VERSION, files: {} };
}

// A subagent's transcript (<session>/subagents/agent-<id>.jsonl) has its agent type in the
// agent-<id>.meta.json beside it ("implementer", "reviewer"...). The main session is "main".
function agentLabel(file) {
  if (!file.includes(`${path.sep}subagents${path.sep}`)) return "main";
  try { return JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, ".meta.json"), "utf8")).agentType || "subagent"; } catch { return null; }
}

function update(account, state) {
  const cacheFile = path.join(state, `claude-${account.replace(/[^A-Za-z0-9]+/g, "_")}.json`);
  const cache = loadCache(cacheFile);
  let changed = false;
  for (const file of transcripts(path.join(account, "projects"))) {
    let st;
    try { st = fs.statSync(file); } catch { continue; }
    let f = cache.files[file];
    if (f && f.a == null) { const a = agentLabel(file); if (a) { f.a = a; changed = true; } }
    if (f && f.size === st.size && f.mtime === st.mtimeMs) continue;
    // Shorter than what was read: rewritten, so read it again from the start.
    if (!f || st.size < f.offset) f = cache.files[file] = { size: 0, mtime: 0, offset: 0, m: [], c: [], s: [], r: [] };
    readNew(file, st.size, f);
    f.a ??= agentLabel(file) ?? undefined;
    f.size = st.size; f.mtime = st.mtimeMs;
    changed = true;
  }
  if (changed) {
    fs.mkdirSync(state, { recursive: true });
    const tmp = `${cacheFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cache));
    fs.renameSync(tmp, cacheFile);
  }
  return cache;
}

const dayKey = (ts) => {
  const d = new Date(ts * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// tokens: [input, output, cacheWrite5m, cacheWrite1h, cacheRead, requests, cost]
const add = (a, r, cost) => { a[0] += r[5]; a[1] += r[6]; a[2] += r[7]; a[3] += r[8]; a[4] += r[9]; a[5]++; a[6] += cost; };
const zero = () => [0, 0, 0, 0, 0, 0, 0];
const total = (a) => a[0] + a[1] + a[2] + a[3] + a[4];
// A worktree checkout counts as its repo; anything else by its folder name.
function projName(cwd) {
  if (!cwd) return "—";
  const wt = /\/([^/]+)\/\.(?:worktrees|claude\/worktrees)\/[^/]+(\/.*)?$/.exec(cwd);
  return wt ? wt[1] : cwd.split("/").pop() || cwd;
}

// Ranges: the last 24 hours, the 7 and 30 local days including today, and everything. Each is
// compared with the same stretch one period earlier, up to the same point ("prev"). Totals are
// [input, output, cacheWrite5m, cacheWrite1h, cacheRead, requests, cost].
function summarize(account, cache, now) {
  const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
  const day0 = midnight.getTime() / 1000;
  // [start, previous start, previous end]
  const spans = { day: [now - 86400, now - 2 * 86400, now - 86400], week: [day0 - 6 * 86400, day0 - 13 * 86400, now - 7 * 86400],
    month: [day0 - 29 * 86400, day0 - 59 * 86400, now - 30 * 86400], all: [0, null, null] };
  const ranges = Object.fromEntries(Object.keys(spans).map((k) => [k, { tot: zero(), prev: zero(), models: new Map(), prevModels: new Map(), projects: new Map(), prevProjects: {}, sessions: new Set(), prevSessions: new Set(), types: {}, prevTypes: {} }]));
  // Last 7 days against the same stretch a week earlier: tokens by model, by agent type (per model) and by project.
  const trend = { models: {}, types: {}, projects: {}, total: [0, 0] };
  const bump = (obj, key, i, v) => { (obj[key] ??= [0, 0])[i] += v; };
  const daily = new Map(), hourly = new Map(), sessions = new Map(), lastHour = new Map(), seen = new Set();
  const hourFrom = Math.floor((now - 8 * 86400) / 3600);
  // Tokens per hour over ten and a half weeks, for the earlier weeks split at each limit's own reset.
  const hourTok = new Map(), longFrom = Math.floor((now - 75 * 86400) / 3600);
  // The same 75 days by weekday and hour of day (Sunday 00:00 first), per model: {model: [168 tokens]}.
  const hourGrid = {};
  const titles = {};
  let records = 0, unpriced = 0, first = null;
  for (const f of Object.values(cache.files)) Object.assign(titles, f.t ?? {});
  for (const [file, f] of Object.entries(cache.files)) {
    const kind = f.a ?? (file.includes(`${path.sep}subagents${path.sep}`) ? "subagent" : "main");
    for (const r of f.r) {
      if (seen.has(r[0])) continue;
      seen.add(r[0]);
      records++;
      const model = f.m[r[2]], cwd = f.c[r[3]], session = f.s[r[4]], ts = r[1];
      // r[10]: the cost the agent itself recorded (OpenCode); else Anthropic API list prices.
      const p = r[10] == null ? price(model) : null;
      if (r[10] == null && !p) unpriced++;
      const cost = r[10] ?? (p ? (r[5] * p[0] + r[6] * p[1] + r[7] * p[2] + r[8] * p[3] + r[9] * p[4]) / 1e6 : 0);
      const tok = r[5] + r[6] + r[7] + r[8] + r[9];
      if (first == null || ts < first) first = ts;
      for (const [k, [start, prevStart, prevEnd]] of Object.entries(spans)) {
        const g = ranges[k];
        if (ts >= start) {
          add(g.tot, r, cost);
          if (!g.models.has(model)) g.models.set(model, zero());
          add(g.models.get(model), r, cost);
          if (!g.projects.has(cwd)) g.projects.set(cwd, { t: zero(), s: new Set(), m: {} });
          const pr = g.projects.get(cwd);
          add(pr.t, r, cost); pr.s.add(session);
          const pmv = (pr.m[model] ??= [0, 0]);
          pmv[0] += tok; pmv[1] += cost;
          g.sessions.add(session);
          const tv = (g.types[kind] ??= {});
          const tm = (tv[model] ??= [0, 0]);
          tm[0] += tok; tm[1] += cost;
        } else if (prevStart != null && ts >= prevStart && ts < prevEnd) {
          const pv = (g.prevTypes[kind] ??= {});
          pv[model] = (pv[model] ?? 0) + tok;
          const pp = (g.prevProjects[projName(cwd)] ??= {});
          pp[model] = (pp[model] ?? 0) + tok;
          add(g.prev, r, cost);
          g.prevModels.set(model, (g.prevModels.get(model) ?? 0) + tok);
          g.prevSessions.add(session);
        }
      }
      {
        const i = ts >= spans.week[0] ? 0 : ts >= spans.week[1] && ts < spans.week[2] ? 1 : -1;
        if (i >= 0) {
          bump(trend.models, model, i, tok); bump(trend.types, `${kind}\u0000${model}`, i, tok); bump(trend.projects, projName(cwd), i, tok);
          trend.total[i] += tok;
        }
      }
      const d = dayKey(ts);
      let dv = daily.get(d);
      if (!dv) daily.set(d, dv = { tok: 0, cost: 0, reqs: 0, s: new Set(), m: {}, p: {} });
      dv.tok += tok; dv.cost += cost; dv.reqs++; dv.s.add(session); dv.m[model] = (dv.m[model] ?? 0) + tok;
      const pn = projName(cwd), dpm = (dv.p[pn] ??= {});
      dpm[model] = (dpm[model] ?? 0) + tok;
      const h = Math.floor(ts / 3600);
      if (h >= longFrom) {
        hourTok.set(h, (hourTok.get(h) ?? 0) + tok);
        const at = new Date(ts * 1000);
        (hourGrid[model] ??= new Array(168).fill(0))[at.getDay() * 24 + at.getHours()] += tok;
      }
      if (h >= hourFrom) {
        let hv = hourly.get(h);
        if (!hv) hourly.set(h, hv = { tok: 0, cost: 0, reqs: 0, m: {}, pc: {}, pt: {} });
        hv.tok += tok; hv.cost += cost; hv.reqs++; hv.m[model] = (hv.m[model] ?? 0) + tok;
        hv.pc[pn] = (hv.pc[pn] ?? 0) + cost;
        const hpm = (hv.pt[pn] ??= {});
        hpm[model] = (hpm[model] ?? 0) + tok;
      }
      if (ts >= now - 3600) {
        const l = lastHour.get(cwd) ?? { tok: 0, cost: 0, last: 0, s: new Set() };
        l.tok += tok; l.cost += cost; l.last = Math.max(l.last, ts); l.s.add(session);
        lastHour.set(cwd, l);
      }
      let s = sessions.get(session);
      if (!s) sessions.set(session, s = { id: session, cwd, first: ts, last: ts, t: zero(), models: {}, ts: [] });
      s.ts.push(ts);
      if (ts < s.first) s.first = ts;
      if (ts > s.last) { s.last = ts; s.cwd = cwd || s.cwd; }
      add(s.t, r, cost);
      s.models[model] = (s.models[model] ?? 0) + tok;
    }
  }
  const round = (a) => a.map((v, i) => (i === 6 ? Math.round(v * 10000) / 10000 : v));
  // The longest task: the longest stretch of one session whose replies never sat 30 minutes apart.
  let longest = null;
  for (const s of sessions.values()) {
    s.ts.sort((a, b) => a - b);
    let from = s.ts[0], prev = s.ts[0];
    for (const ts of [...s.ts.slice(1), Infinity]) {
      if (ts - prev > 1800) {
        if (!longest || prev - from > longest[0]) longest = [prev - from, s.cwd, from, titles[s.id] ?? null];
        from = ts;
      }
      prev = ts;
    }
  }
  const out = {};
  for (const [k, g] of Object.entries(ranges)) {
    out[k] = {
      tot: round(g.tot),
      prev: spans[k][1] != null && first != null && first <= spans[k][1] ? round(g.prev) : null,
      sessions: g.sessions.size,
      prevSessions: g.prevSessions.size,
      models: [...g.models].map(([m, t]) => [m, ...round(t), g.prevModels.get(m) ?? 0]).sort((a, b) => total(b.slice(1)) - total(a.slice(1))),
      types: g.types,
      prevTypes: spans[k][1] != null && first != null && first <= spans[k][1] ? g.prevTypes : null,
      // {project: {model: tokens}} in the earlier period
      prevProjects: spans[k][1] != null && first != null && first <= spans[k][1] ? g.prevProjects : null,
      projects: [...g.projects].map(([c, v]) => [c, v.s.size, ...round(v.t), Object.fromEntries(Object.entries(v.m).map(([k, x]) => [k, [x[0], Math.round(x[1] * 10000) / 10000]]))]).sort((a, b) => b[8] - a[8]).slice(0, 40),
    };
  }
  const recent = now - 31 * 86400;
  return {
    id: account,
    files: Object.keys(cache.files).length,
    records,
    unpriced,
    first,
    ranges: out,
    trend,
    longest,
    // [YYYY-MM-DD, tokens, cost, requests, sessions, {model: tokens}, {project: {model: tokens}}]
    daily: [...daily].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, v]) => [d, v.tok, Math.round(v.cost * 100) / 100, v.reqs, v.s.size, v.m, v.p]),
    // [epoch hour, tokens, cost, requests, {model: tokens}, {project: cost}, {project: {model: tokens}}] for the last 8 days
    hourly: [...hourly].sort((a, b) => a[0] - b[0]).map(([h, v]) => [h, v.tok, Math.round(v.cost * 10000) / 10000, v.reqs, v.m,
      Object.fromEntries(Object.entries(v.pc).map(([k, c]) => [k, Math.round(c * 10000) / 10000])), v.pt]),
    // [epoch hour, tokens] for the last 75 days, hours with use only
    hourTok: [...hourTok].sort((a, b) => a[0] - b[0]),
    hourGrid,
    // [cwd, tokens, cost, last reply, sessions] in the last hour
    lastHour: [...lastHour].map(([c, v]) => [c, v.tok, Math.round(v.cost * 10000) / 10000, v.last, v.s.size]).sort((a, b) => b[1] - a[1]),
    // Every session with a reply in the last 31 days (the ranges' candidates), with its title.
    sessions: [...sessions.values()].filter((s) => s.last >= recent).sort((a, b) => b.last - a.last).slice(0, 400).map((s) => ({
      id: s.id, title: titles[s.id] ?? null, cwd: s.cwd, first: s.first, last: s.last, t: round(s.t),
      model: Object.entries(s.models).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    })),
  };
}

// OpenCode keeps every reply in its database, with tokens and the cost it charged: read it whole
// each run (a few thousand rows), as one pseudo file in the same record shape.
function openCode() {
  const db = path.join(process.env.HOME, ".local/share/opencode/opencode.db");
  if (!fs.existsSync(db)) return null;
  const q = `
    select m.id, m.time_created t, json_extract(m.data,'$.modelID') model, s.directory cwd, m.session_id sid, s.title title,
           json_extract(m.data,'$.tokens') k, json_extract(m.data,'$.cost') c
      from message m left join session s on s.id = m.session_id
     where json_extract(m.data,'$.role') = 'assistant' and m.id not in (select id from session_message)
    union all
    select m.id, m.time_created, json_extract(m.data,'$.model.id'), coalesce(v.directory, s.directory), m.session_id, coalesce(v.title, s.title),
           json_extract(m.data,'$.tokens'), json_extract(m.data,'$.cost')
      from session_message m left join session_v2 v on v.id = m.session_id left join session s on s.id = m.session_id
     where m.type = 'assistant';`;
  let rows;
  try { rows = JSON.parse(execFileSync("sqlite3", ["-readonly", "-json", db, q], { maxBuffer: 1 << 28 }).toString() || "[]"); }
  catch {
    // Older databases have no session_v2 / session_message.
    try { rows = JSON.parse(execFileSync("sqlite3", ["-readonly", "-json", db, q.split("union all")[0].replace(" and m.id not in (select id from session_message)", "")], { maxBuffer: 1 << 28 }).toString() || "[]"); }
    catch { return null; }
  }
  // A reply OpenCode recorded no cost for is priced from its own model catalog ($ per million).
  const prices = {};
  try {
    const cat = `select m.key id, json_extract(m.value,'$.cost.text') cost from kv,
      json_each(json_extract(json_extract(kv.value,'$.body'),'$."opencode-go".models')) m where kv.key='models-dev:v3:catalog'`;
    for (const row of JSON.parse(execFileSync("sqlite3", ["-readonly", "-json", db, cat]).toString() || "[]")) {
      try { prices[row.id] = JSON.parse(row.cost); } catch { /* not priced */ }
    }
  } catch { /* no catalog */ }
  const estimate = (model, k) => {
    const p = prices[model];
    if (!p) return 0;
    const inP = p.input?.price ?? 0, outP = p.output?.price ?? 0;
    return ((k.input ?? 0) * inP + ((k.output ?? 0) + (k.reasoning ?? 0)) * outP
      + (k.cache?.read ?? 0) * (p.input?.cache?.read ?? inP) + (k.cache?.write ?? 0) * (p.input?.cache?.write ?? inP)) / 1e6;
  };
  const f = { m: [], c: [], s: [], r: [], t: {} };
  const index = (list, value) => { let i = list.indexOf(value); if (i < 0) { i = list.length; list.push(value); } return i; };
  for (const row of rows) {
    let k;
    try { k = typeof row.k === "string" ? JSON.parse(row.k) : row.k; } catch { continue; }
    if (!k || !row.model) continue;
    if (row.title) f.t[row.sid] = row.title;
    f.r.push([`oc:${row.id}`, Math.floor(row.t / 1000), index(f.m, row.model), index(f.c, row.cwd ?? ""), index(f.s, row.sid),
      k.input ?? 0, (k.output ?? 0) + (k.reasoning ?? 0), k.cache?.write ?? 0, 0, k.cache?.read ?? 0, Number(row.c) || estimate(row.model, k)]);
  }
  return f.r.length ? { files: { opencode: f } } : null;
}

const args = JSON.parse(process.argv[2] ?? "{}");
const state = args.state ?? path.join(process.env.HOME, ".local/state/herdr-usage-dashboard");
const now = Math.floor(Date.now() / 1000);
// accounts: one per Claude config folder (the limits' windows and "burning now" read these).
// views: the token history by agent, all of them together first.
const accounts = [], views = [], everything = { files: {} };
for (const dir of [...new Set(args.accounts ?? [path.join(process.env.HOME, ".claude")])]) {
  if (!fs.existsSync(path.join(dir, "projects"))) continue;
  const cache = update(dir, state);
  accounts.push(summarize(dir, cache, now));
  for (const [file, f] of Object.entries(cache.files)) everything.files[file] = f;
}
const claudeOnly = accounts.length === 1 ? accounts[0] : accounts.length ? summarize("claude", everything, now) : null;
if (claudeOnly) views.push({ ...claudeOnly, id: "claude", name: "Claude Code" });
const oc = openCode();
if (oc) {
  views.push({ ...summarize("opencode", oc, now), name: "OpenCode" });
  Object.assign(everything.files, oc.files);
}
let agy = null;
try { agy = antigravity(state); } catch { /* agy's format changed: leave it out */ }
if (agy) {
  views.push({ ...summarize("antigravity", agy, now), name: "Antigravity" });
  Object.assign(everything.files, agy.files);
}
if (views.length > 1) views.unshift({ ...summarize("all", everything, now), name: "All agents" });
// The limits' windows, "burning now" and the earlier weeks read only these parts of an account.
const summary = JSON.stringify({ at: now, accounts: accounts.map((a) => ({ id: a.id, hourly: a.hourly, hourTok: a.hourTok, lastHour: a.lastHour })), views });
fs.mkdirSync(state, { recursive: true });
fs.writeFileSync(path.join(state, "summary.json.tmp"), summary);
fs.renameSync(path.join(state, "summary.json.tmp"), path.join(state, "summary.json"));
process.stdout.write(summary);
