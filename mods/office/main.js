// Office: every space is a room and every agent works at a desk in it.
// One mod, in roles given by props (copies share one token meter and one record of when
// each agent's status changed):
//   (none) / { view: "sidebar" }   the office (office.js): a window, or the Office layout's sidebar
//   { role: "menu", menu }         its popups (menu.js)
//   { role: "tabs" }               the Office layout's tab bar: the shown room's desks (tabs.js)
//   { role: "status" }             the Office layout's status bar: who needs you, tokens today (status.js)
//   { role: "pane" } / { pane }    a pane's header: who sits there and how they're doing (pane.js)
//   { role: "brand" }              the Office layout's sidebar bar: chips and buttons (brand.js)
//   { role: "find" }               go to a desk: the sidebar bar's search (find.js)
//   { role: "chat", follow }       the agent in focus as a chat, the layout's block beside the terminals (chat.js)
//   { role: "file" }               a file a chat opened, in the side panel beside Files (file.js)
//   { role: "sessions", space }    past Claude Code sessions of a room's folder, to resume or read (sessions.js)
//   { title, body, level, … }      a notification, as the Office layout's "toast" (toast.js)

import { View } from "gpui-kit";
import { props, checking } from "herdr";
import Office from "./office.js";
import Menu from "./menu.js";
import Tabs from "./tabs.js";
import Status from "./status.js";
import Pane from "./pane.js";
import Brand from "./brand.js";
import Toast from "./toast.js";
import Find from "./find.js";
import Chat from "./chat.js";
import Sessions from "./sessions.js";
import FileView from "./file.js";
import { forgetStamps } from "./data.js";

const ROLES = { menu: Menu, tabs: Tabs, status: Status, pane: Pane, brand: Brand, toast: Toast, find: Find, chat: Chat, sessions: Sessions, file: FileView };

// Copies that keep the status record current while they're up: the office, the tab bar and
// the status bar (each goes with its layout slot or window and says goodbye then). When the
// last goes, the record is dropped: what happens meanwhile goes unseen.
let watching = 0;

export default class Main extends View {
  init(p, cx) {
    const pr = props() ?? p ?? {};
    // A pane header gets { pane, terminal } from Herdr, with the layout's props or without; a
    // notification its title, body, level and action (with the layout's "toast": "office").
    const role = pr.role ?? (pr.pane ? "pane" : "level" in pr || "title" in pr ? "toast" : null);
    this.role = new (ROLES[role] ?? Office)();
    this.role.init(pr, cx);
    this.watches = !checking() && (role == null || role === "tabs" || role === "status");
    if (this.watches) watching++;
    // `herdr-app check` draws only the office: the bars are drawn once too, so their mistakes show there.
    this.extra = checking() ? [Tabs, Status, Pane, Brand, Toast, Find, Chat, Sessions, FileView].map((R) => { const r = new R(); r.init({}, cx); return r; }) : [];
  }

  render(cx) {
    for (const r of this.extra.splice(0)) r.render(cx);
    return this.role.render(cx);
  }

  async close(cx) {
    if (this.watches) {
      this.watches = false;
      if (--watching <= 0) { watching = 0; forgetStamps(); }
    }
    await this.role.close?.(cx);
  }
}
