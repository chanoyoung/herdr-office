// A file the chat was asked to open, in the layout's side panel beside Files and Changes
// (props { role: "file" }: the third child of the "panel-body" stack). Herdr's own Files mod
// can't be told to open a file, so this shows one in its place, read-only, the same way.
// Which file is the shared `office.file` ({ path, line, at }), set by `showFile`.

import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { theme, run, shared, setShared, layout } from "herdr";
import { Dock } from "./dock.js";

const KEY = "office.file";

function find(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

/** Whether this layout's side panel has a place for a file. */
export const hasFilePanel = () => Boolean(find(find(layout(), "panel-body"), "file"));

/** Opens a file in the side panel. */
export function showFile(path, line = null) {
  setShared(KEY, { path, line, at: Date.now() });
  run("layout.select", { stack: "panel-body", child: "file" });
  run("layout.show", { id: "panel" });
}

export default class FileView {
  init() {
    this.dock = new Dock();
    this.at = null;
  }

  close() { this.dock.release(); }

  render(cx) {
    const t = theme();
    const want = shared(KEY) ?? null;
    // A file asked for since the last one shown: read after this render (reading notifies).
    if (want?.path && want.at !== this.at) {
      this.at = want.at;
      cx.timer.after(0, (cx) => this.dock.file(want.path, cx, want.line ?? null));
    }
    const body = this.dock.render(t, { fill: true, shut: () => run("layout.select", { stack: "panel-body", child: "files" }) });
    return v_flex().id("office-file").size_full().min_h(0).bg(t.background)
      .child(body ?? div().p(14).text_size(12).text_color(t.dim).child("A file you click in a chat opens here."));
  }
}
