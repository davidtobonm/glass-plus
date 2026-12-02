// Files for herdr-glass-plus: the focused pane's folder as a tree, git status shown only as the
// color of each name (folders take their contents' color), a filter, arrow keys, a right-click
// menu, and files open in the editor pane (glass-editor) beside the agents.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, Popup, ScrollHandle } from "gpui-base";
import { spaces, panes, focused, exec, watchFolder, theme, window, run, setShared } from "herdr";

// Shared by this mod's copies; its own key, since it asks git for ignored files too.
const scans = globalThis[Symbol.for("glass-files.repoStatus.v1")] ??= new Map();

async function repoStatus(root, on, { after, visiting, urgent, allowInactive }, cx, current) {
  const repo = JSON.stringify([on, root]), now = Date.now();
  for (const [key, scan] of scans) {
    if (scan.pollAt <= now || (!scan.pollAt && scan.task.is_done())) scans.delete(key);
  }
  while (current()) {
    let scan = scans.get(repo);
    const pending = scan && !scan.pollAt && !scan.task.is_done();
    const reusable = scan?.status?.code === 0 && Date.now() < scan.pollAt
      && (scan.started >= after || (!urgent && Date.now() < scan.watchAt));
    if (!reusable && (!pending || (visiting && scan.started !== undefined && scan.started < after))) {
      if (!allowInactive && window()?.active === false) return null;
      const next = {};
      next.task = cx.spawn(async cx => {
        await cx.sleep(25); // Let both listeners for a watch batch join before starting Git.
        if (!allowInactive && window()?.active === false) return;
        next.started = Date.now();
        try {
          next.status = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--no-renames",
            "--untracked-files=normal", "--ignored=traditional"], { cwd: root, on });
        } catch (error) {
          next.error = error;
        } finally {
          const finished = Date.now(), duration = finished - next.started;
          const delay = duration < 500 ? 0 : Math.min(60000, 5 * duration);
          next.watchAt = finished + delay;
          next.pollAt = finished + Math.max(10000, delay);
          if (next.status?.code !== 0 && scans.get(repo) === next) scans.delete(repo);
        }
      });
      scans.set(repo, next);
      scan = next;
    }
    // Resume through our own host task, so another copy's close cannot cancel our follow-up work.
    while (current() && !scan.pollAt && !scan.task.is_done()) await cx.sleep(50);
    if (!current()) return null;
    if (!scan.pollAt) continue; // The scanning copy closed or reloaded.
    return scan;
  }
  return null;
}

// The focused pane's folder. A mod pane (the editor) has none: keep showing the last one.
let lastLocation = null;
function location() {
  const space = spaces().find(s => s.active), f = focused();
  const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
  if (pane?.mod && lastLocation?.space === space?.id) return lastLocation;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return lastLocation = { cwd: pane?.cwd || f?.cwd || space?.folder, on, space: space?.id };
}
const key = () => JSON.stringify(location());
const PER_FOLDER = 500, TOTAL = 5000, FILTER_FILES = 20000, FILTER_ROWS = 300;
const ICON = name => `mods/glass-files/${name}.svg`;

// One monochrome shape per file type: a language's logo where Herdr ships one (icons/, Simple Icons),
// otherwise a Lucide file shape for the kind of content. Logos are filled, so they draw a size smaller.
const LOGO = name => ({ path: `icons/${name}.svg`, logo: true });
const SHAPE = name => ({ path: `mods/glass-files/types/${name}.svg`, logo: false });
const BY_NAME = {
  "package.json": "npm", "package-lock.json": "npm", "pnpm-lock.yaml": "pnpm", "pnpm-workspace.yaml": "pnpm",
  "yarn.lock": "yarn", "bun.lock": "bun", "bun.lockb": "bun", "deno.json": "deno", "deno.jsonc": "deno",
  "dockerfile": "docker", "compose.yaml": "docker", "compose.yml": "docker", "docker-compose.yml": "docker",
  "docker-compose.yaml": "docker", ".dockerignore": "docker", "makefile": "make", "cmakelists.txt": "cmake",
  "cargo.toml": "cargo", "cargo.lock": "cargo", "go.mod": "go", "go.sum": "go", "gemfile": "ruby",
  "gemfile.lock": "ruby", "pyproject.toml": "python", "requirements.txt": "python", "uv.lock": "uv",
  "poetry.lock": "poetry", "composer.json": "composer", "build.gradle": "gradle", "build.gradle.kts": "gradle",
  "pom.xml": "mvn", ".gitignore": "git", ".gitattributes": "git", ".gitmodules": "git",
  "tsconfig.json": "tsc", "biome.json": "biome", "turbo.json": "turbo", "flake.nix": "nix", "flake.lock": "nix",
};
const BY_PREFIX = [["vite.config.", "vite"], ["vitest.config.", "vitest"], ["jest.config.", "jest"], ["next.config.", "next"],
  ["nuxt.config.", "nuxt"], ["astro.config.", "astro"], ["webpack.config.", "webpack"], ["eslint.config.", "eslint"],
  [".eslintrc", "eslint"], [".prettierrc", "prettier"], ["prettier.config.", "prettier"], ["tsconfig.", "tsc"]];
const BY_EXT = {
  py: "python", pyi: "python", ipynb: "jupyter", go: "go", rs: "cargo", java: "java", kt: "kotlin", kts: "kotlin",
  scala: "scala", swift: "swift", rb: "ruby", php: "php", lua: "lua", dart: "dart", zig: "zig", ml: "ocaml",
  mli: "ocaml", r: "r", pl: "perl", jl: "julia", hs: "ghci", erl: "erl", ex: "iex", exs: "iex",
  js: "node", mjs: "node", cjs: "node", ts: "tsc", mts: "tsc", cts: "tsc", tsx: "tsc", astro: "astro",
  tf: "terraform", tfvars: "terraform", nix: "nix", prisma: "prisma", sqlite: "sqlite3", db: "sqlite3",
};
const SHAPE_EXT = {
  "file-json": "json jsonc json5 webmanifest",
  "file-cog": "yaml yml toml ini conf cfg properties plist editorconfig",
  "file-text": "md mdx txt rst adoc org pdf log",
  "file-image": "png jpg jpeg gif webp svg ico bmp avif heic tiff icns",
  "file-video": "mp4 mov webm mkv avi",
  "file-audio": "mp3 wav ogg flac m4a aac",
  "file-archive": "zip tar gz tgz bz2 xz 7z rar zst dmg",
  "file-terminal": "sh bash zsh fish ps1 bat cmd",
  "file-spreadsheet": "csv tsv xlsx xls ods numbers",
  "file-lock": "lock pem key crt cer p12",
  "database": "sql",
  "file-type": "ttf otf woff woff2",
};
const SHAPE_BY_EXT = Object.fromEntries(Object.entries(SHAPE_EXT).flatMap(([icon, exts]) => exts.split(" ").map(e => [e, icon])));
function fileIcon(path) {
  const name = path.split("/").pop().toLowerCase();
  if (BY_NAME[name]) return LOGO(BY_NAME[name]);
  for (const [start, icon] of BY_PREFIX) if (name.startsWith(start)) return LOGO(icon);
  if (name === ".env" || name.startsWith(".env.")) return SHAPE("key-round");
  if (/^(readme|changelog|contributing)(\.|$)/.test(name)) return SHAPE("book-open");
  if (/^(license|licence|copying)(\.|$)/.test(name)) return SHAPE("scale");
  const ext = name.includes(".") ? name.split(".").pop() : "";
  if (BY_EXT[ext]) return LOGO(BY_EXT[ext]);
  if (SHAPE_BY_EXT[ext]) return SHAPE(SHAPE_BY_EXT[ext]);
  return ext && ext !== name.slice(1) ? SHAPE("file-code") : { path: ICON("file"), logo: false };
}
const typeIcon = (path, dir, open) => (dir ? { path: open ? "mods/glass-files/types/folder-open.svg" : ICON("folder"), logo: false } : fileIcon(path));
const parentOf = path => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
const join = (a, b) => (a ? `${a}/${b}` : b);

async function directory(path, on) {
  const windowsDirectory = async () => {
    const r = await exec("powershell", ["-NoProfile", "-Command", "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); & { param($p) @(Get-ChildItem -LiteralPath $p -Force -ErrorAction Stop | Where-Object Name -ne '.git' | Select-Object -First 501 | ForEach-Object { @{ name=$_.Name; dir=($_.PSIsContainer -and (-not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -or -not $_.LinkType -or ($_.Target -and [IO.Directory]::Exists(([IO.Path]::Combine([IO.Path]::GetDirectoryName($_.FullName), $_.Target[0])))))) } }) | ConvertTo-Json -Compress } '" + path.replace(/['‘’‚‛]/g, "$&$&") + "'"], { on });
    if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
    const result = JSON.parse(r.stdout || "[]");
    return Array.isArray(result) ? result : [result];
  };
  if (!on && window()?.platform === "windows") return windowsDirectory();
  const script = 'n=0; for p in "$1"/* "$1"/.[!.]* "$1"/..?*; do [ -e "$p" ] || [ -L "$p" ] || continue; name=${p##*/}; [ "$name" = .git ] && continue; if [ -d "$p" ]; then kind=d; else kind=f; fi; printf "%s\\0%s\\0" "$kind" "$name"; n=$((n+1)); [ "$n" -gt 500 ] && break; done; test -d "$1"';
  let r;
  try { r = await exec("sh", ["-c", script, "files", path], { on }); }
  catch (e) {
    if (on && String(e).includes("cannot start sh: program not found")) return windowsDirectory();
    throw e;
  }
  if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
  const fields = r.stdout.split("\0"), out = [];
  for (let i = 0; i + 1 < fields.length; i += 2) out.push({ name: fields[i + 1], dir: fields[i] === "d" });
  return out;
}

// Every file under root, for the filter: git's list (tracked + untracked, not ignored), else find.
async function allFiles(root, on) {
  const git = await exec("git", ["ls-files", "-co", "--exclude-standard", "-z"], { cwd: root, on }).catch(() => null);
  if (git?.code === 0) return git.stdout.split("\0").filter(Boolean).slice(0, FILTER_FILES);
  const r = await exec("sh", ["-c", `find . -type f -not -path '*/.git/*' -not -path '*/node_modules/*' 2>/dev/null | head -${FILTER_FILES}`], { cwd: root, on });
  return r.stdout.split("\n").filter(Boolean).map(p => p.replace(/^\.\//, ""));
}

// Git status as one word per path. A folder takes the kind of everything changed inside it,
// or "modified" when that mixes kinds; a conflict anywhere wins. Ignored files don't count.
const merge = (a, b) => (!a ? b : a === b ? a : a === "conflict" || b === "conflict" ? "conflict" : "modified");
function parseStatus(stdout, top) {
  const files = {}, trees = {}, folders = {};
  for (const entry of stdout.split("\0").filter(Boolean).slice(0, TOTAL * 4)) {
    const xy = entry.slice(0, 2);
    let path = entry.slice(3);
    const kind = xy === "!!" ? "ignored" : xy === "??" || (xy.includes("A") && xy !== "AA") ? "new"
      : xy.includes("U") || xy === "DD" || xy === "AA" ? "conflict" : xy.includes("D") ? "deleted" : "modified";
    // A whole untracked or ignored folder comes as "dir/".
    if (path.endsWith("/")) { path = path.slice(0, -1); trees[`${top}/${path}`] = kind; }
    else files[`${top}/${path}`] = kind;
    if (kind === "ignored") continue;
    for (let p = parentOf(path); p; p = parentOf(p)) folders[`${top}/${p}`] = merge(folders[`${top}/${p}`], kind);
  }
  return { files, trees, folders };
}

export default class Files extends View {
  init(_props, cx) {
    this.saved = new Map();
    this.entries = new Map(); this.folders = new Set(); this.pending = new Set();
    this.git = { files: {}, trees: {}, folders: {} };
    this.handle = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.filter = InputState.new({ placeholder: "Filter files" });
    this.filter.on("change", (_e, cx) => { this.sel = null; this.loadAll(cx); cx.notify(); });
    this.filter.on("submit", (_e, cx) => { const first = this.visible?.[0]; if (first && !first.dir) this.open(first.path, cx); });
    this.name = InputState.new({});
    this.name.on("submit", (_e, cx) => this.finishEdit(cx));
    this.menu = null;   // the row whose right-click menu is open ({path: ""} for the folder itself)
    this.edit = null;   // {mode: "file" | "folder" | "rename", parent, path}: the name being typed
    this.refresh(cx);
    cx.timer.every(500, cx => this.refreshIfDue(cx));
  }

  async close() { this.scroll.release(); }

  refreshIfDue(cx) {
    const active = window()?.active !== false, context = this.context;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    if (!context) return;
    if (refocused && (context.dirtyAt || !context.watch)) context.catchUp = true;
    if (!active || this.loading) return;
    const now = Date.now();
    if (context.catchUp || (context.dirtyAt && now >= context.watchAt) || now >= context.pollAt) this.refresh(cx);
  }

  watch(root, context, cx) {
    if (context.on || context.watch?.root === root) return;
    context.watch?.pending?.cancel();
    const watch = { root };
    context.watch = watch;
    cx.spawn(async cx => {
      try {
        while (this.context === context && context.watch === watch) {
          watch.pending = watchFolder(root);
          const paths = await watch.pending;
          if (paths.length && context.watch === watch && this.current(context)) {
            context.dirtyAt = Date.now() + 1;
            this.refreshIfDue(cx);
          }
        }
      } catch {
        if (context.watch === watch) context.watch = null;
      }
    });
  }

  current(context) {
    return this.context === context && key() === context.key;
  }

  async loadFolder(path, context) {
    const { on, cwd: root } = context;
    let entries;
    try { entries = await directory(path ? `${root}/${path}` : root, on); }
    catch (e) { if (!path) throw e; entries = []; } // A folder that's gone: only git's deleted files show in it.
    if (!this.current(context) || (path && !this.folders.has(path))) return;
    const used = [...this.entries.entries()].filter(([p]) => p !== path).reduce((n, [, e]) => n + e.length, 0);
    this.entries.set(path, entries.slice(0, Math.max(0, Math.min(PER_FOLDER, TOTAL - used))));
    if (entries.length > PER_FOLDER || used + entries.length > TOTAL) this.limited = true;
  }

  refresh(cx) {
    const { cwd, on } = location(), next = key();
    const visiting = next !== this.context?.key;
    if (visiting) {
      if (this.context) {
        this.saved.set(this.context.key, { folders: this.folders, sel: this.sel });
        this.context.watch?.pending?.cancel();
      }
      const saved = this.saved.get(next);
      this.context = { key: next, cwd, on, dirtyAt: 0 }; this.root = cwd; this.on = on; this.entries = new Map(); this.folders = new Set(saved?.folders);
      this.pending = new Set(); this.git = { files: {}, trees: {}, folders: {} }; this.error = null; this.limited = false;
      this.sel = saved?.sel ?? null; this.menu = null; this.edit = null; this.all = null; this.notice = null;
      this.loading = false;
    }
    const context = this.context;
    const now = Date.now();
    if (!cwd) {
      context.catchUp = false;
      context.dirtyAt = 0;
      context.pollAt = now + 10000;
      return;
    }
    if (this.loading) return;
    if (context.catchUp && !context.dirtyAt) context.dirtyAt = now + 1;
    const request = {
      after: visiting ? now + 1 : context.dirtyAt || (context.lastStatus ?? -1) + 1,
      visiting,
      urgent: visiting || context.catchUp,
      allowInactive: visiting,
    };
    context.catchUp = false;
    context.pollAt = context.watchAt = now + 10000;
    this.loading = true;
    this.limited = false;
    cx.spawn(async cx => {
      try {
        this.watch(cwd, context, cx);
        const dirtyAtListing = context.dirtyAt;
        for (const path of ["", ...this.folders]) {
          if (!this.current(context)) return;
          await this.loadFolder(path, context);
        }
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }).catch(() => null);
        if (!this.current(context)) return;
        let git = { files: {}, trees: {}, folders: {} };
        let covered = dirtyAtListing;
        if (top?.code === 0) {
          const root = top.stdout.trim();
          const scan = await repoStatus(root, on, request, cx, () => this.context === context);
          if (!scan || !this.current(context)) return;
          const { status, started, pollAt, watchAt } = scan;
          context.lastStatus = started;
          context.pollAt = pollAt;
          context.watchAt = watchAt;
          covered = Math.min(dirtyAtListing, started);
          if (request.urgent && request.after > started) context.catchUp = true;
          if (status?.code === 0) git = parseStatus(status.stdout, root);
        } else {
          context.watchAt = Date.now();
        }
        if (!this.current(context)) return;
        if (context.dirtyAt <= covered) context.dirtyAt = 0;
        this.git = git; this.error = null;
        this.all = null;
        if (this.filter.value().trim()) this.loadAll(cx);
      } catch (e) { if (this.current(context)) this.error = String(e); }
      finally {
        if (this.context === context) this.loading = false;
        cx.notify();
      }
    });
  }

  // The file list the filter searches: read once per refresh, and only while filtering.
  loadAll(cx) {
    if (this.all || this.loadingAll || !this.filter.value().trim() || !this.root) return;
    const context = this.context;
    this.loadingAll = true;
    cx.spawn(async cx => {
      try { const all = await allFiles(context.cwd, context.on); if (this.current(context)) this.all = all; }
      catch (e) { if (this.current(context)) this.error = String(e); }
      finally { this.loadingAll = false; cx.notify(); }
    });
  }

  toggle(path, cx, open = !this.folders.has(path)) {
    if (!open) {
      for (const folder of [...this.folders]) if (folder === path || folder.startsWith(path + "/")) {
        this.folders.delete(folder);
        this.entries.delete(folder);
      }
    } else if (!this.folders.has(path)) {
      this.folders.add(path);
      if (!this.entries.has(path) && !this.pending.has(path)) {
        const context = this.context;
        this.pending.add(path);
        cx.spawn(async cx => {
          try { await this.loadFolder(path, context); }
          catch (e) { if (this.current(context)) this.error = String(e); }
          finally { if (this.context === context) this.pending.delete(path); cx.notify(); }
        });
      }
    }
    cx.notify();
  }

  // Opens a file in this tab's editor pane, splitting one off beside the agent when there's none.
  open(path, cx) {
    const tab = focused()?.tab ?? spaces().find(s => s.active)?.tabs?.find(t => t.active)?.id;
    if (!tab || !this.root) return;
    if (!panes().some(p => p.mod === "glass-editor" && p.tab === tab)) {
      const agent = panes().find(p => p.tab === tab && !p.mod && p.focused) ?? panes().find(p => p.tab === tab && !p.mod);
      run("pane.split", { direction: "right", ...(agent ? { pane: agent.pane } : {}), mod: "glass-editor", props: { tab } });
    }
    setShared("glass-editor.open", { tab, path: `${this.root}/${path}`, on: this.on ?? null, at: Date.now() });
    this.sel = path;
    cx.notify();
  }

  activate(row, cx) {
    this.sel = row.path;
    if (row.deleted && !row.dir) { cx.notify(); return; }
    if (row.dir) this.toggle(row.path, cx);
    else this.open(row.path, cx);
  }

  // ---- what each name looks like
  kind(path, dir) {
    const full = `${this.root}/${path}`, g = this.git;
    if (g.files[full]) return g.files[full];
    if (g.trees[full]) return g.trees[full];
    for (let p = parentOf(full); p; p = parentOf(p)) if (g.trees[p]) return g.trees[p];
    return dir ? g.folders[full] ?? null : null;
  }

  color(kind, t) {
    return kind === "modified" ? t.ansi3 : kind === "new" ? t.ansi2 : kind === "deleted" || kind === "conflict" ? t.ansi1
      : kind === "ignored" ? t.dim : t.foreground;
  }

  // A folder's entries, with git's deleted files (and the folders they were in) put back.
  listing(prefix) {
    const list = [...(this.entries.get(prefix) ?? [])], names = new Set(list.map(e => e.name));
    const base = prefix ? `${this.root}/${prefix}/` : `${this.root}/`;
    for (const [full, kind] of Object.entries(this.git.files)) {
      if (kind !== "deleted" || !full.startsWith(base)) continue;
      const rest = full.slice(base.length), name = rest.split("/")[0];
      if (names.has(name)) continue;
      names.add(name);
      list.push({ name, dir: rest.includes("/"), deleted: true });
    }
    return list.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
  }

  // ---- the right-click menu and what it does
  async sh(script, args) {
    const r = await exec("sh", ["-c", script, "files", ...args], { on: this.on });
    if (r.code !== 0) throw new Error((r.stderr || "That didn't work").trim().split("\n").pop());
  }

  changed(cx) {
    if (this.context) { this.context.catchUp = true; this.context.dirtyAt = Date.now() + 1; }
    this.all = null;
    setShared("glass-files.changed", Date.now());
    this.refresh(cx);
  }

  operate(cx, work) {
    this.menu = null;
    this.notice = null;
    cx.spawn(async cx => {
      try { await work(cx); this.changed(cx); }
      catch (e) { this.notice = String(e?.message ?? e); }
      cx.notify();
    });
    cx.notify();
  }

  startEdit(mode, row, cx) {
    const parent = mode === "rename" ? parentOf(row.path) : row.dir ? row.path : parentOf(row.path);
    this.menu = null;
    this.notice = null;
    this.edit = { mode, parent, path: row.path };
    if (mode !== "rename" && parent) this.toggle(parent, cx, true);
    const name = mode === "rename" ? row.path.split("/").pop() : "";
    this.name.set_value(name);
    const dot = name.lastIndexOf(".");
    this.name.set_selected_range({ start: 0, end: dot > 0 && !row.dir ? dot : name.length });
    this.name.focus();
    cx.notify();
  }

  finishEdit(cx) {
    const edit = this.edit, name = this.name.value().trim();
    this.edit = null;
    this.handle.focus();
    if (!edit || !name || name.includes("/") || name === "." || name === "..") { cx.notify(); return; }
    const target = join(edit.parent, name), full = `${this.root}/${target}`;
    const taken = '{ [ -e "$1" ] || [ -L "$1" ]; } && { echo "${1##*/} already exists" >&2; exit 1; }; ';
    if (edit.mode === "rename") {
      if (target === edit.path) { cx.notify(); return; }
      const from = edit.path;
      this.operate(cx, async () => {
        await this.sh('{ [ -e "$2" ] || [ -L "$2" ]; } && { echo "${2##*/} already exists" >&2; exit 1; }; mv -n "$1" "$2"', [`${this.root}/${from}`, full]);
        for (const f of [...this.folders]) if (f === from || f.startsWith(from + "/")) { this.folders.delete(f); this.folders.add(target + f.slice(from.length)); }
        this.sel = target;
      });
    } else if (edit.mode === "folder") {
      this.operate(cx, async () => { await this.sh(taken + 'mkdir -p "$1"', [full]); this.sel = target; });
    } else {
      this.operate(cx, async cx => { await this.sh(taken + 'set -C; : > "$1"', [full]); this.open(target, cx); });
    }
  }

  duplicate(row, cx) {
    const name = row.path.split("/").pop(), dot = row.dir ? -1 : name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
    const names = Array.from({ length: 20 }, (_, i) => `${this.root}/${join(parentOf(row.path), `${stem} copy${i ? ` ${i + 1}` : ""}${ext}`)}`);
    this.operate(cx, () => this.sh('src=$1; shift; for t in "$@"; do if [ ! -e "$t" ] && [ ! -L "$t" ]; then exec cp -R "$src" "$t"; fi; done; echo "No free name for the copy" >&2; exit 1',
      [`${this.root}/${row.path}`, ...names]));
  }

  trash(row, cx) {
    this.operate(cx, async () => {
      await this.sh('exec /usr/bin/trash "$1"', [`${this.root}/${row.path}`]);
      if (this.sel === row.path) this.sel = null;
    });
  }

  menuItems(row) {
    const local = !this.on && window()?.platform !== "windows", items = [];
    const item = (id, label, action) => items.push({ id, label, action });
    const gap = () => items.push(null);
    const done = cx => { this.menu = null; cx.notify(); };
    if (!row.deleted) {
      if (row.path && !row.dir) item("open", "Open", cx => { this.menu = null; this.open(row.path, cx); });
      item("new-file", "New file", cx => this.startEdit("file", row, cx));
      item("new-folder", "New folder", cx => this.startEdit("folder", row, cx));
      if (row.path) {
        gap();
        item("rename", "Rename", cx => this.startEdit("rename", row, cx));
        item("duplicate", "Duplicate", cx => this.duplicate(row, cx));
      }
      gap();
    }
    item("copy-path", "Copy path", cx => { cx.write_to_clipboard(row.path ? `${this.root}/${row.path}` : this.root); done(cx); });
    if (row.path) item("copy-relative", "Copy relative path", cx => { cx.write_to_clipboard(row.path); done(cx); });
    if (local && !row.deleted) {
      item("reveal", "Reveal in Finder", cx => { exec("open", ["-R", row.path ? `${this.root}/${row.path}` : this.root]); done(cx); });
      if (row.path) { gap(); item("trash", "Move to Trash", cx => this.trash(row, cx)); }
    }
    return items;
  }

  menuSurface(row, t) {
    return v_flex().id("files-menu").min_w(190).p(4).gap(1).rounded(10).bg(t.popover).border_1().border_color(t.border).shadow_lg()
      .text_size(12.5)
      .on_mouse_down_out((_e, cx) => { this.menu = null; cx.notify(); })
      .children(this.menuItems(row).map((it, i) => it
        ? div().id(`files-menu-${it.id}`).h(26).px(10).flex().items_center().rounded(6).cursor_pointer()
          .text_color(it.id === "trash" ? t.blocked : t.foreground).hover(s => s.bg(t.hover))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => it.action(cx))
          .child(it.label)
        : div().id(`files-menu-gap-${i}`).h(1).my(3).mx(6).bg(t.border)));
  }

  // ---- rows
  editRow(depth, t) {
    return h_flex().id("files-edit").h(28).flex_none().pl(8 + depth * 18 + 19).pr(8).gap(7).items_center()
      .on_key_down((e, cx) => { if (e.key === "escape") { this.edit = null; this.handle.focus(); cx.stop_propagation(); cx.notify(); } })
      .on_mouse_down_out((_e, cx) => { if (this.edit) { this.edit = null; cx.notify(); } })
      .child(svg(ICON(this.edit.mode === "folder" ? "folder" : "file")).size(14).flex_none().text_color(t.muted))
      .child(div().flex_1().min_w(0).child(Input.new(this.name).h(22).px(6).rounded(6).bg(t.hover).border_1().border_color(t.border).text_size(13)));
  }

  row(item, depth, label, t) {
    const { path, dir, deleted } = item;
    const kind = deleted ? "deleted" : this.kind(path, dir), open = dir && this.folders.has(path);
    const selected = this.sel === path, menu = this.menu?.path === path && this.menu !== this.rootRow;
    const el = h_flex().id(`file-${path}`).h(28).flex_none().pl(8 + depth * 18).pr(8).gap(7).items_center().rounded(7).cursor_pointer()
      .bg(selected || menu ? t.selected : "#00000000").hover(s => s.bg(selected ? t.selected : t.hover))
      .on_mouse_down("left", () => this.handle.focus())
      .on_click((_e, cx) => this.activate(item, cx))
      .on_mouse_down("right", (_e, cx) => { this.sel = path; this.menu = item; this.handle.focus(); cx.stop_propagation(); cx.notify(); })
      .child(dir ? svg(ICON(`chevron-${open ? "down" : "right"}`)).size(12).flex_none().text_color(t.dim) : div().w(12).flex_none())
      .child((icon => div().size(14).flex_none().flex().items_center().justify_center()
        .child(svg(icon.path).size(icon.logo ? 12 : 14).text_color(kind === "ignored" ? t.dim : t.muted)))(typeIcon(path, dir, open)))
      .child(div().flex_1().min_w(0).truncate().text_color(this.color(kind, t)).when(kind === "deleted" && !dir, el => el.line_through())
        .child(label ?? path.split("/").pop()))
      .when(Boolean(item.hint), el => el.child(div().flex_shrink().min_w(0).max_w(160).truncate().text_size(11.5).text_color(t.dim).child(item.hint)));
    return menu ? Popup.new(`files-menu-at-${path}`, el).anchor("top_left").content(this.menuSurface(item, t)) : el;
  }

  tree(prefix, depth, out, t) {
    if (out.length >= TOTAL || depth > 40) return out;
    if (this.edit && this.edit.mode !== "rename" && this.edit.parent === prefix) out.push({ el: this.editRow(depth, t) });
    for (const entry of this.listing(prefix)) {
      if (out.length >= TOTAL) break;
      const path = join(prefix, entry.name), item = { path, dir: entry.dir, deleted: entry.deleted };
      if (this.edit?.mode === "rename" && this.edit.path === path) out.push({ el: this.editRow(depth, t) });
      else out.push({ item, el: this.row(item, depth, null, t) });
      if (entry.dir && this.folders.has(path)) this.tree(path, depth + 1, out, t);
    }
    return out;
  }

  // Filter: every word has to be in the path; files whose name has them come first.
  matches(t) {
    const words = this.filter.value().toLowerCase().split(/\s+/).filter(Boolean);
    if (!this.all) return [];
    const hits = [];
    for (const path of this.all) {
      const low = path.toLowerCase();
      if (!words.every(w => low.includes(w))) continue;
      const name = low.slice(low.lastIndexOf("/") + 1);
      hits.push([words.every(w => name.includes(w)) ? 0 : 1, path.length, path]);
      if (hits.length > 5000) break;
    }
    hits.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return hits.slice(0, FILTER_ROWS).map(([, , path]) => {
      const item = { path, dir: false, hint: parentOf(path) };
      return { item, el: this.row(item, 0, path.split("/").pop(), t) };
    });
  }

  // ---- keys
  key(e, cx) {
    if (this.edit) return;
    const rows = this.visible ?? [], at = rows.findIndex(r => r.path === this.sel), row = rows[at];
    const move = i => { const r = rows[Math.max(0, Math.min(rows.length - 1, i))]; if (r) { this.sel = r.path; this.scrollTo = r.path; } };
    switch (e.keystroke) {
      case "down": move(at + 1); break;
      case "up": move(at < 0 ? rows.length - 1 : at - 1); break;
      case "home": move(0); break;
      case "end": move(rows.length - 1); break;
      case "right": if (row?.dir) { if (!this.folders.has(row.path)) this.toggle(row.path, cx, true); else move(at + 1); } break;
      case "left":
        if (row?.dir && this.folders.has(row.path)) this.toggle(row.path, cx, false);
        else if (row && parentOf(row.path)) { this.sel = parentOf(row.path); this.scrollTo = this.sel; }
        break;
      case "enter": if (row) this.activate(row, cx); break;
      case "escape": if (this.menu) this.menu = null; else if (this.filter.value()) this.filter.set_value(""); else return; break;
      case "cmd-f": this.filter.focus(); break;
      case "f2": if (row?.path && !row.deleted) this.startEdit("rename", row, cx); break;
      case "cmd-backspace": if (row?.path && !row.deleted && !this.on) this.trash(row, cx); break;
      default: return;
    }
    cx.stop_propagation();
    cx.notify();
  }

  render(cx) {
    if (key() !== this.context?.key) this.refresh(cx);
    else this.refreshIfDue(cx);
    const t = theme(), filtering = Boolean(this.filter.value().trim());
    const out = filtering ? this.matches(t) : this.tree("", 0, [], t);
    this.visible = out.filter(r => r.item).map(r => r.item);
    if (this.scrollTo != null) {
      const i = out.findIndex(r => r.item?.path === this.scrollTo);
      if (i >= 0) this.scroll.scroll_to_item(i);
      this.scrollTo = null;
    }
    this.rootRow ??= { path: "", dir: true };
    return v_flex().id("files").track_focus(this.handle).size_full().min_h(0).rounded(10).overflow_hidden().bg(t.background).border_1().border_color(t.border).text_color(t.foreground).text_size(13)
      .on_key_down((e, cx) => this.key(e, cx))
      .child(h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .child(div().font_semibold().child("Files"))
        .child(div().flex_1().min_w(0).truncate().text_right().text_size(12).text_color(t.dim).child(this.root?.split(/[\\/]/).pop() ?? "")))
      .child(h_flex().flex_none().px(8).pt(8).pb(4)
        .child(div().flex_1().child(Input.new(this.filter).h(28).px(8).rounded(8).bg(t.hover).border_1().border_color(t.border).text_size(12.5))))
      .when(Boolean(this.notice), el => el.child(h_flex().flex_none().mx(8).my(4).px(10).py(6).gap(8).rounded(8).bg(t.raised).text_size(12)
        .child(div().size(6).flex_none().rounded_full().bg(t.blocked))
        .child(div().flex_1().min_w(0).child(this.notice))
        .child(div().id("files-notice-close").cursor_pointer().text_color(t.dim).on_click((_e, cx) => { this.notice = null; cx.notify(); }).child("×"))))
      .child(v_flex().id("files-tree").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll).px(6).pb(6)
        // Right-click on empty space: the folder itself.
        .on_mouse_down("right", (_e, cx) => { this.sel = null; this.menu = this.rootRow; this.handle.focus(); cx.notify(); })
        .children(out.map(r => r.el))
        .when(this.menu === this.rootRow, el => el.child(Popup.new("files-menu-root", div().h(1).w_full()).anchor("top_left").content(this.menuSurface(this.rootRow, t))))
        .when(!out.length || Boolean(this.error), el => el.child(div().p(8).text_size(12).text_color(t.dim).child(this.error
          || (filtering ? (this.all ? "No matching files" : "Searching…") : this.loading ? "Loading files…" : this.root ? "No files" : "No folder"))))
        .when(filtering && out.length >= FILTER_ROWS, el => el.child(div().p(8).text_size(11).text_color(t.dim).child(`First ${FILTER_ROWS} matches · type more to narrow`)))
        .when(this.limited && !filtering, el => el.child(div().p(8).text_size(11).text_color(t.dim).child("File list limited to 500 entries per folder and 5,000 total"))));
  }
}
