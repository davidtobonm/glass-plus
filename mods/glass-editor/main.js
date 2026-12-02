// An editor pane beside the agents: files open in tabs, change and save them.
//
// The Files panel (glass-files) opens it with pane.split {mod: "glass-editor", props: {tab}}
// and asks for files through shared "glass-editor.open" = {tab, path, on, at}; the copy whose
// props name that tab opens them. A save writes only if the file is still what was read
// (writeTextFile's expected text), so a change made on disk meanwhile is never overwritten
// silently: the bar offers Reload or Overwrite. Files on another machine open read-only
// (Herdr writes files on this computer only), as do binary files.
import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, Editor, EditorState, InputState, Input } from "gpui-base";
import { props, shared, theme, settings, readTextFile, writeTextFile, nextCommand, checking, home, window } from "herdr";

const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", cjs: "js", toml: "yaml", yml: "yaml", jsonc: "json",
  svelte: "html", vue: "html", htm: "html", markdown: "md", zsh: "sh", bash: "sh" };
const ICON = (name) => `mods/glass-editor/${name}.svg`;
const short = (p) => p.replace(home(), "~");
const base = (p) => p.split("/").pop();

// Keys live in the app's keymap but only apply inside this mod (its key contexts).
const KEYS = globalThis[Symbol.for("glass-editor.keys")] ??= { bound: false };
function bindKeys(cx) {
  if (KEYS.bound) return;
  KEYS.bound = true;
  cx.bind_keys([
    { keystroke: "cmd-s", action: "glass-editor-save", context: "GlassEditor" },
    { keystroke: "cmd-f", action: "glass-editor-find", context: "GlassEditor" },
    { keystroke: "cmd-w", action: "glass-editor-close", context: "GlassEditor" },
    { keystroke: "cmd-g", action: "glass-editor-next", context: "GlassEditor" },
    { keystroke: "cmd-shift-g", action: "glass-editor-prev", context: "GlassEditor" },
    { keystroke: "escape", action: "glass-editor-find-close", context: "GlassEditorFind" },
  ]);
}

// The file's own indent: tabs, or the smallest run of leading spaces.
function indent(text) {
  let tabs = 0, spaces = 0, min = 8;
  for (const line of text.slice(0, 200_000).split("\n", 4000)) {
    if (line.startsWith("\t")) tabs++;
    else {
      const n = /^ +(?=\S)/.exec(line)?.[0].length;
      if (n) { spaces++; if (n >= 2 && n < min) min = n; }
    }
  }
  return tabs > spaces ? { tab_size: 4, hard_tabs: true } : { tab_size: spaces ? min : 2, hard_tabs: false };
}

export default class GlassEditor extends View {
  init(_props, cx) {
    this.files = [];
    this.active = -1;
    this.notice = null;
    this.handle = cx.focus_handle();
    this.query = InputState.new({ placeholder: "Find" });
    this.replacement = InputState.new({ placeholder: "Replace" });
    this.find = { open: false, matches: [], index: -1 };
    this.query.on("change", (_e, cx) => { this.search(true); cx.notify(); });
    this.query.on("submit", (e, cx) => { this.step(e.shift ? -1 : 1); cx.notify(); });
    this.replacement.on("submit", (_e, cx) => { this.replaceOne(); cx.notify(); });
    // A request older than this copy is one an earlier editor in this tab already handled.
    this.seen = Date.now() - 10_000;
    if (checking()) return;
    bindKeys(cx);
    cx.spawn(async (cx) => {
      for (const f of JSON.parse(localStorage.getItem("files") ?? "[]")) this.open(f.path, f.on, cx, false);
    });
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "focus") this.current()?.state?.focus();
        cx.notify();
      }
    });
    cx.timer.every(2000, (cx) => this.checkDisk(cx));
  }

  async close() { for (const f of this.files) f.state?.release(); }

  current() { return this.files[this.active] ?? null; }

  remember() { localStorage.setItem("files", JSON.stringify(this.files.map((f) => ({ path: f.path, on: f.on })))); }

  open(path, on, cx, focus = true) {
    const at = this.files.findIndex((f) => f.path === path && f.on === on);
    if (at >= 0) { this.activate(at, cx); return; }
    const f = { path, on: on ?? null, name: base(path), state: null, saved: null, dirty: false, readonly: Boolean(on), error: null, conflict: null };
    this.files.push(f);
    this.active = this.files.length - 1;
    this.remember();
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(path, { on: f.on });
        if (text === null) f.error = "This file no longer exists";
        else if (text.includes("\0")) f.error = "Binary file · not shown";
        else this.load(f, text, focus);
      } catch { f.error = "Can't open this file here (over 1 MB, or unreadable)"; }
      cx.notify();
    });
    cx.notify();
  }

  load(f, text, focus) {
    const t = theme(), font = settings(), ext = f.name.includes(".") ? f.name.split(".").pop().toLowerCase() : f.name.toLowerCase();
    f.saved = text;
    f.state = EditorState.new({
      language: LANG[ext] ?? ext, value: text, readonly: f.readonly, ...indent(text),
      font_family: font.font_family, font_size: font.font_size,
      syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 },
    });
    f.state.on("change", (_e, cx) => {
      const dirty = f.state.value() !== f.saved;
      if (dirty !== f.dirty) { f.dirty = dirty; cx.notify(); }
      if (this.find.open && f === this.current()) { this.search(false); cx.notify(); }
    });
    if (focus && f === this.current()) f.state.focus();
  }

  activate(i, cx) {
    this.active = i;
    this.notice = null;
    if (this.find.open) this.search(false);
    this.current()?.state?.focus();
    cx.notify();
  }

  closeFile(i, cx, discard = false) {
    const f = this.files[i];
    if (!f) return;
    if (f.dirty && !discard) { this.activate(i, cx); this.notice = { kind: "discard", file: f }; cx.notify(); return; }
    f.state?.release();
    this.files.splice(i, 1);
    this.active = Math.min(this.active >= i ? this.active - 1 : this.active, this.files.length - 1);
    if (this.active < 0 && this.files.length) this.active = 0;
    this.notice = null;
    this.remember();
    this.current()?.state?.focus();
    cx.notify();
  }

  save(cx, overwrite = false, closeAfter = false) {
    const f = this.current();
    if (!f?.state || f.readonly) return;
    const text = f.state.value();
    cx.spawn(async (cx) => {
      try {
        await writeTextFile(f.path, text, overwrite ? f.conflict?.disk ?? null : f.saved);
        f.saved = text;
        f.dirty = f.state.value() !== text;
        f.conflict = null;
        this.notice = { kind: "saved", file: f, at: Date.now() };
        if (closeAfter && !f.dirty) this.closeFile(this.files.indexOf(f), cx);
      } catch (e) {
        // Stale: someone changed (or removed) it since it was read.
        let disk = null;
        try { disk = await readTextFile(f.path); } catch { /* unreadable now */ }
        if (disk === text) { f.saved = text; f.dirty = false; f.conflict = null; }
        else f.conflict = { disk, error: String(e?.message ?? e) };
      }
      cx.notify();
    });
  }

  reload(cx) {
    const f = this.current();
    if (!f?.state || f.conflict?.disk == null) return;
    f.state.set_value(f.conflict.disk);
    f.saved = f.conflict.disk;
    f.dirty = false;
    f.conflict = null;
    cx.notify();
  }

  // The shown file changed on disk: take it in when nothing here is unsaved, else say so.
  checkDisk(cx) {
    const f = this.current();
    if (!f?.state || this.checking || window()?.active === false) return;
    this.checking = true;
    cx.spawn(async (cx) => {
      try {
        const disk = await readTextFile(f.path, { on: f.on });
        if (disk === f.saved || (f.conflict && f.conflict.disk === disk)) return;
        if (disk !== null && !f.dirty) {
          const at = f.state.selected_range();
          f.state.set_value(disk);
          f.saved = disk;
          f.state.set_selected_range({ start: Math.min(at.start, disk.length), end: Math.min(at.start, disk.length) });
        } else f.conflict = { disk };
        cx.notify();
      } catch { /* too large or unreadable now: leave it */ }
      finally { this.checking = false; }
    });
  }

  openFind(cx) {
    const f = this.current();
    if (!f?.state) return;
    const text = f.state.value(), sel = f.state.selected_range();
    const picked = text.slice(sel.start, sel.end);
    if (picked && !picked.includes("\n")) this.query.set_value(picked);
    this.find.open = true;
    this.search(false);
    this.query.focus();
    const q = this.query.value();
    this.query.set_selected_range({ start: 0, end: q.length });
    cx.notify();
  }

  closeFind(cx) {
    this.find = { open: false, matches: [], index: -1 };
    this.current()?.state?.focus();
    cx.notify();
  }

  // Case-insensitive matches; `jump` selects the first one at or after the cursor.
  search(jump) {
    const f = this.current(), q = this.query.value().toLowerCase();
    this.find.matches = [];
    this.find.index = -1;
    if (!f?.state || !q) return;
    const hay = f.state.value().toLowerCase();
    for (let i = hay.indexOf(q); i >= 0 && this.find.matches.length < 10_000; i = hay.indexOf(q, i + q.length)) this.find.matches.push(i);
    if (!this.find.matches.length) return;
    const from = f.state.selected_range().start;
    const next = this.find.matches.findIndex((m) => m >= from);
    this.find.index = next >= 0 ? next : 0;
    if (jump) this.select();
  }

  select() {
    const f = this.current(), m = this.find.matches[this.find.index];
    if (f?.state && m != null) f.state.set_selected_range({ start: m, end: m + this.query.value().length });
  }

  step(by) {
    const n = this.find.matches.length;
    if (!n) return;
    const f = this.current(), sel = f.state.selected_range();
    const at = this.find.matches[this.find.index];
    // From the selected match; after an edit, from the cursor.
    if (at !== sel.start) {
      let i = -1;
      if (by > 0) i = this.find.matches.findIndex((m) => m >= sel.end);
      else for (let k = n - 1; k >= 0 && i < 0; k--) if (this.find.matches[k] < sel.start) i = k;
      this.find.index = i >= 0 ? i : by > 0 ? 0 : n - 1;
    } else this.find.index = (this.find.index + by + n) % n;
    this.select();
  }

  replaceOne() {
    const f = this.current();
    if (!f?.state || f.readonly || !this.find.matches.length) return;
    const sel = f.state.selected_range(), q = this.query.value();
    if (this.find.matches[this.find.index] === sel.start && sel.end - sel.start === q.length) f.state.replace(this.replacement.value());
    this.search(false);
    this.step(1);
  }

  replaceAll() {
    const f = this.current(), q = this.query.value();
    if (!f?.state || f.readonly || !q || !this.find.matches.length) return;
    const text = f.state.value(), r = this.replacement.value();
    let out = "", last = 0;
    for (const m of this.find.matches) { out += text.slice(last, m) + r; last = m + q.length; }
    out += text.slice(last);
    // One selection-wide replace keeps it one undo step.
    f.state.set_selected_range({ start: 0, end: text.length });
    f.state.replace(out);
    this.search(false);
  }

  // Files the Files panel asked this tab's editor to open.
  takeRequests(cx) {
    const req = shared("glass-editor.open");
    if (!req || req.at <= this.seen || req.tab !== props()?.tab) return;
    this.seen = req.at;
    cx.spawn(async (cx) => { this.open(req.path, req.on ?? null, cx); });
  }

  render(cx) {
    if (!checking()) this.takeRequests(cx);
    const t = theme(), f = this.current();
    const button = (id, text, action, strong) => div().id(id).px(8).h(22).flex().items_center().rounded(6).text_size(12).cursor_pointer()
      .bg(strong ? t.selected : "#00000000").text_color(strong ? t.foreground : t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(action).child(text);
    const tab = (file, i) => {
      const on = i === this.active;
      return h_flex().id(`file-${i}`).h(26).pl(10).pr(4).gap(6).flex_none().items_center().rounded(8).text_size(12.5)
        .bg(on ? t.raised : "#00000000").border_1().border_color(on ? t.border : "#00000000")
        .text_color(on ? t.foreground : t.muted).hover((s) => s.bg(t.hover)).cursor_pointer()
        .tooltip(short(file.path))
        .on_click((_e, cx) => this.activate(i, cx))
        .on_mouse_down("middle", (_e, cx) => this.closeFile(i, cx))
        .child(div().max_w(180).truncate().child(file.name))
        .child(div().id(`close-${i}`).size(16).flex().items_center().justify_center().rounded(4)
          .hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => { cx.stop_propagation(); this.closeFile(i, cx); })
          .child(file.dirty ? div().size(7).rounded_full().bg(t.foreground) : svg(ICON("close")).size(11).text_color(t.dim)));
    };
    const bar = (color, text, actions) => h_flex().flex_none().h(34).px(12).gap(8).items_center().border_b(1).border_color(t.border)
      .bg(t.raised).text_size(12)
      .child(div().size(7).flex_none().rounded_full().bg(color))
      .child(div().flex_1().min_w(0).truncate().child(text)).children(actions);

    let banner = null;
    if (f?.conflict) {
      banner = f.conflict.disk === null
        ? bar(t.blocked, `${f.name} was deleted on disk`, [button("ed-create", "Save anyway", (_e, cx) => this.save(cx, true), true)])
        : bar(t.working, f.dirty ? `${f.name} changed on disk since you opened it` : `${f.name} changed on disk`, [
          button("ed-reload", "Reload", (_e, cx) => this.reload(cx)),
          ...(f.dirty ? [button("ed-overwrite", "Overwrite", (_e, cx) => this.save(cx, true), true)] : []),
        ]);
    } else if (this.notice?.kind === "discard" && this.notice.file === f) {
      banner = bar(t.working, `Close ${f.name} without saving?`, [
        button("ed-cancel", "Cancel", (_e, cx) => { this.notice = null; cx.notify(); }),
        button("ed-discard", "Discard", (_e, cx) => this.closeFile(this.active, cx, true)),
        button("ed-save-close", "Save", (_e, cx) => this.save(cx, false, true), true),
      ]);
    }

    const findBar = this.find.open && f?.state ? h_flex().id("ed-find").key_context("GlassEditorFind").flex_none().h(38).px(10).gap(6).items_center()
      .border_b(1).border_color(t.border)
      .on_action("glass-editor-find-close", (_e, cx) => this.closeFind(cx))
      .child(div().w(220).child(Input.new(this.query).h(26).px(8).rounded(7).bg(t.hover).border_1().border_color(t.border).text_size(12.5)))
      .child(div().w(64).flex_none().text_size(11.5).text_color(this.query.value() && !this.find.matches.length ? t.blocked : t.dim)
        .child(this.find.matches.length ? `${this.find.index + 1} of ${this.find.matches.length}` : this.query.value() ? "No results" : ""))
      .child(button("ed-prev", "↑", (_e, cx) => { this.step(-1); cx.notify(); }))
      .child(button("ed-next", "↓", (_e, cx) => { this.step(1); cx.notify(); }))
      .when(!f.readonly, (el) => el
        .child(div().w(180).child(Input.new(this.replacement).h(26).px(8).rounded(7).bg(t.hover).border_1().border_color(t.border).text_size(12.5)))
        .child(button("ed-replace", "Replace", (_e, cx) => { this.replaceOne(); cx.notify(); }))
        .child(button("ed-replace-all", "All", (_e, cx) => { this.replaceAll(); cx.notify(); })))
      .child(div().flex_1())
      .child(div().id("ed-find-close").size(22).flex().items_center().justify_center().rounded(6).cursor_pointer().text_color(t.dim)
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => this.closeFind(cx)).child(svg(ICON("close")).size(12))) : null;

    let where = "";
    if (f?.state) {
      const text = f.state.value(), at = f.state.selected_range().start;
      const before = text.slice(0, at), line = (before.match(/\n/g)?.length ?? 0) + 1;
      where = `Ln ${line}, Col ${at - before.lastIndexOf("\n")}`;
    }
    const saved = this.notice?.kind === "saved" && this.notice.file === f && Date.now() - this.notice.at < 4000;
    const status = f ? h_flex().flex_none().h(26).px(12).gap(12).items_center().border_t(1).border_color(t.border).text_size(11.5).text_color(t.dim)
      .child(div().flex_1().min_w(0).truncate().child(f.on ? `${f.on}:${f.path}` : short(f.path)))
      .when(Boolean(f.state), (el) => el.child(div().child(where)))
      .child(div().child((f.name.includes(".") ? f.name.split(".").pop() : "text").toLowerCase()))
      .child(div().text_color(f.readonly ? t.dim : f.dirty ? t.working : saved ? t.done : t.dim)
        .child(f.readonly ? (f.on ? "read-only · remote" : "read-only") : f.dirty ? "unsaved · ⌘S" : saved ? "saved" : "")) : null;

    return v_flex().id("glass-editor").key_context("GlassEditor").track_focus(this.handle).size_full().min_h(0).bg(t.background).text_color(t.foreground)
      .on_action("glass-editor-save", (_e, cx) => this.save(cx))
      .on_action("glass-editor-find", (_e, cx) => this.openFind(cx))
      .on_action("glass-editor-close", (_e, cx) => this.closeFile(this.active, cx))
      .on_action("glass-editor-next", (_e, cx) => { if (!this.find.open) this.openFind(cx); else { this.step(1); cx.notify(); } })
      .on_action("glass-editor-prev", (_e, cx) => { this.step(-1); cx.notify(); })
      .child(h_flex().id("ed-tabs").flex_none().h(38).px(8).gap(3).items_center().overflow_x_scroll().border_b(1).border_color(t.border)
        .children(this.files.map(tab))
        .when(!this.files.length, (el) => el.child(div().px(4).text_size(12).text_color(t.dim).child("Editor"))))
      .when(Boolean(banner), (el) => el.child(banner))
      .when(Boolean(findBar), (el) => el.child(findBar))
      .child(!f
        ? v_flex().flex_1().items_center().justify_center().gap(6).text_color(t.dim).text_size(12.5)
          .child(svg(ICON("file")).size(22)).child("No file open").child(div().text_size(11.5).child("Click a file in Files to edit it here"))
        : f.state
          ? Editor.new(f.state).font_family(settings().font_family).text_size(settings().font_size).flex_1().min_h(0)
          : div().flex_1().p(14).text_size(12.5).text_color(t.dim).child(f.error ?? "Opening…"))
      .when(Boolean(status), (el) => el.child(status));
  }
}
