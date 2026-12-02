// Antigravity CLI ("agy") per-request token usage reader.
//
// Source: ~/.gemini/antigravity-cli/conversations/<uuid>.db (one SQLite per
// conversation, raw protobuf blobs without a .proto; decoded here by field
// number). Exports antigravity(stateDir) -> null | { files: { agy: f } } with
// f = { m: [models], c: [cwds], s: [session ids], r: [records], t: {sid: title} }
// and record = [key, ts, modelIdx, cwdIdx, sessionIdx, input, output,
//               cacheWrite5m, cacheWrite1h, cacheRead, cost].
//
// Per-db results are cached in <stateDir>/agy-cache.json and a db is only
// re-read when the size+mtime of the db (or its -wal) changed.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const CACHE_VERSION = 1;

// Rough Google API list-price ESTIMATES in $ per million tokens:
// [input, output, cacheRead], keyed by model-id prefix (longest match wins).
// Antigravity does not record a cost, so this is only an approximation.
const PRICES = [
  ['gemini-', [2, 12, 0.2]], // Gemini Pro-class default
];
// Unknown (non-gemini) models cost 0.

function price(model) {
  let best = null;
  for (const [prefix, p] of PRICES) {
    if (model.startsWith(prefix) && (!best || prefix.length > best[0].length)) best = [prefix, p];
  }
  return best ? best[1] : null;
}

function costOf(model, input, output, cacheRead) {
  const p = price(model);
  if (!p) return 0;
  return (input * p[0] + output * p[1] + cacheRead * p[2]) / 1e6;
}

// ---- tiny protobuf reader -------------------------------------------------

// Returns Map<fieldNumber, Array<number|Buffer>>. Varints/fixed are numbers,
// length-delimited are Buffers. Tolerates truncation: returns what parsed so far.
function fields(buf) {
  const out = new Map();
  let i = 0;
  const n = buf.length;
  const varint = () => {
    let r = 0;
    let mul = 1;
    for (let k = 0; k < 10; k++) {
      if (i >= n) throw new RangeError('eof');
      const c = buf[i++];
      r += (c & 0x7f) * mul;
      mul *= 128;
      if (c < 128) return r;
    }
    throw new RangeError('varint');
  };
  const push = (f, v) => {
    const a = out.get(f);
    if (a) a.push(v);
    else out.set(f, [v]);
  };
  try {
    while (i < n) {
      const key = varint();
      const f = Math.floor(key / 8);
      const w = key % 8;
      if (f === 0) break;
      if (w === 0) push(f, varint());
      else if (w === 1) {
        if (i + 8 > n) break;
        push(f, buf.readDoubleLE(i));
        i += 8;
      } else if (w === 5) {
        if (i + 4 > n) break;
        push(f, buf.readUInt32LE(i));
        i += 4;
      } else if (w === 2) {
        const l = varint();
        if (i + l > n) break;
        push(f, buf.subarray(i, i + l));
        i += l;
      } else break;
    }
  } catch {
    /* truncated / half-written row: keep partial result */
  }
  return out;
}

const first = (m, f) => {
  const a = m.get(f);
  return a ? a[0] : undefined;
};
const num = (m, f) => {
  const v = first(m, f);
  return typeof v === 'number' ? v : 0;
};
const sub = (m, f) => {
  const v = first(m, f);
  return Buffer.isBuffer(v) ? fields(v) : null;
};
const str = (m, f) => {
  const v = first(m, f);
  return Buffer.isBuffer(v) ? v.toString('utf8') : '';
};

// ---- sqlite access --------------------------------------------------------

let SQLITE = null;
function sqliteBin() {
  if (SQLITE) return SQLITE;
  SQLITE = fs.existsSync('/usr/bin/sqlite3') ? '/usr/bin/sqlite3' : 'sqlite3';
  return SQLITE;
}

function sql(db, query) {
  return execFileSync(sqliteBin(), ['-readonly', '-separator', '\t', db, query], {
    encoding: 'utf8',
    maxBuffer: 1 << 30,
    stdio: ['ignore', 'pipe', 'ignore'],
    timeout: 30000,
  });
}

const hexBuf = (h) => Buffer.from(h, 'hex');

function sigOf(p) {
  const one = (f) => {
    try {
      const s = fs.statSync(f);
      return `${s.size}:${Math.floor(s.mtimeMs)}`;
    } catch {
      return '-';
    }
  };
  return `${one(p)}|${one(p + '-wal')}`;
}

// Parse one conversation db -> { cwd, rows: [[gi, ts, model, in, out, cw, cr]], untimed }
function readDb(p) {
  const text = sql(
    p,
    "select 'T', 0, hex(data) from trajectory_metadata_blob where id='main';" +
      "select 'S', idx, hex(metadata) from steps where metadata is not null;" +
      "select 'G', idx, hex(data) from gen_metadata order by idx;",
  );
  let cwd = '';
  let start = 0;
  const stepTs = new Map(); // gen idx -> earliest created seconds
  const gens = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    const a = line.indexOf('\t');
    const b = line.indexOf('\t', a + 1);
    if (a < 0 || b < 0) continue;
    const tag = line.slice(0, a);
    const idx = Number(line.slice(a + 1, b));
    const hex = line.slice(b + 1);
    try {
      if (tag === 'T') {
        const t = fields(hexBuf(hex));
        const ws = sub(t, 1);
        let uri = ws ? str(ws, 1) : '';
        if (!uri) uri = str(t, 7);
        if (uri) {
          uri = uri.replace(/^file:\/\//, '');
          try {
            uri = decodeURIComponent(uri);
          } catch {
            /* keep raw */
          }
          cwd = uri;
        }
        const ts = sub(t, 2);
        if (ts) start = num(ts, 1);
      } else if (tag === 'S') {
        const m = fields(hexBuf(hex));
        const created = sub(m, 1);
        const link = sub(m, 20);
        if (!created || !link) continue;
        const ts = num(created, 1);
        const g = first(link, 3);
        if (!ts || typeof g !== 'number') continue;
        const prev = stepTs.get(g);
        if (prev === undefined || ts < prev) stepTs.set(g, ts);
      } else if (tag === 'G') {
        const d = fields(hexBuf(hex));
        const meta = sub(d, 1);
        if (!meta) continue;
        const u = sub(meta, 4);
        if (!u) continue; // pending row without usage
        if (!num(u, 2) && !num(u, 3) && !num(u, 4) && !num(u, 5)) continue; // empty usage
        gens.push({
          gi: idx,
          model: str(meta, 19) || str(meta, 21) || 'unknown',
          input: num(u, 2),
          output: num(u, 3),
          cw: num(u, 4),
          cr: num(u, 5),
        });
      }
    } catch {
      /* skip bad row */
    }
  }
  gens.sort((x, y) => x.gi - y.gi);
  const rows = [];
  let lastTs = 0;
  let untimed = 0;
  for (const g of gens) {
    let ts = stepTs.get(g.gi) || 0;
    if (ts) lastTs = ts;
    else {
      ts = lastTs || start; // nearest earlier gen, else conversation start
      untimed++;
    }
    rows.push([g.gi, ts, g.model, g.input, g.output, g.cw, g.cr]);
  }
  // Leading untimed gens (before any timed one) fall back to the conversation
  // start; if that is missing too, use the first known ts of the db.
  const firstKnown = rows.find((r) => r[1])?.[1] || 0;
  for (const r of rows) if (!r[1]) r[1] = firstKnown;
  return { cwd, rows, untimed };
}

// ---- public ---------------------------------------------------------------

export function antigravity(stateDir) {
  const root = path.join(os.homedir(), '.gemini', 'antigravity-cli');
  const dir = path.join(root, 'conversations');
  let names;
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith('.db'));
  } catch {
    return null;
  }
  if (!names.length) return null;

  const cachePath = stateDir ? path.join(stateDir, 'agy-cache.json') : null;
  let cache = { v: CACHE_VERSION, dbs: {} };
  if (cachePath) {
    try {
      const c = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
      if (c && c.v === CACHE_VERSION && c.dbs) cache = c;
    } catch {
      /* no/invalid cache */
    }
  }

  let dirty = false;
  const dbs = {};
  for (const name of names) {
    const sid = name.slice(0, -3);
    const p = path.join(dir, name);
    const sig = sigOf(p);
    const hit = cache.dbs[sid];
    if (hit && hit.sig === sig) {
      dbs[sid] = hit;
      continue;
    }
    try {
      const r = readDb(p);
      dbs[sid] = { sig, cwd: r.cwd, rows: r.rows, untimed: r.untimed };
      dirty = true;
    } catch {
      if (hit) dbs[sid] = hit; // keep stale data rather than dropping it
    }
  }
  if (Object.keys(dbs).length !== Object.keys(cache.dbs).length) dirty = true;
  if (cachePath && dirty) {
    try {
      fs.mkdirSync(stateDir, { recursive: true });
      const tmp = cachePath + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify({ v: CACHE_VERSION, dbs }));
      fs.renameSync(tmp, cachePath);
    } catch {
      /* cache is best effort */
    }
  }

  const f = { m: [], c: [], s: [], r: [], t: {} };
  const mIdx = new Map();
  const cIdx = new Map();
  const intern = (map, arr, v) => {
    let i = map.get(v);
    if (i === undefined) {
      i = arr.length;
      arr.push(v);
      map.set(v, i);
    }
    return i;
  };

  for (const [sid, d] of Object.entries(dbs)) {
    if (!d.rows.length) continue;
    const si = f.s.length;
    f.s.push(sid);
    const ci = intern(cIdx, f.c, d.cwd || '');
    for (const [gi, ts, model, input, output, cw, cr] of d.rows) {
      const mi = intern(mIdx, f.m, model);
      f.r.push([
        `agy:${sid}:${gi}`,
        ts,
        mi,
        ci,
        si,
        input,
        output,
        cw,
        0,
        cr,
        costOf(model, input, output, cr),
      ]);
    }
  }
  if (!f.r.length) return null;

  // Conversation titles (cheap, optional).
  try {
    const out = sql(
      path.join(root, 'conversation_summaries.db'),
      'select conversation_id, replace(replace(title, char(9), " "), char(10), " ") from conversation_summaries where title != ""',
    );
    const have = new Set(f.s);
    for (const line of out.split('\n')) {
      const k = line.indexOf('\t');
      if (k < 0) continue;
      const id = line.slice(0, k);
      if (have.has(id)) f.t[id] = line.slice(k + 1);
    }
  } catch {
    /* titles are optional */
  }

  return { files: { agy: f } };
}
