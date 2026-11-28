// Office: every space is a room and every agent works at a desk in it.
// One mod, in roles given by props (copies share one token meter and one record of when
// each agent's status changed):
//   (none) / { view: "sidebar" }   the office (office.js): a window, or the Office layout's sidebar
//   { role: "menu", menu }         its popups (menu.js)
//   { role: "tabs" }               the Office layout's tab bar: the shown room's desks (tabs.js)

import { View } from "gpui-kit";
import { props, checking } from "herdr";
import Office from "./office.js";
import Menu from "./menu.js";
import Tabs from "./tabs.js";

const ROLES = { menu: Menu, tabs: Tabs };

export default class Main extends View {
  init(p, cx) {
    const pr = props() ?? p ?? {};
    const role = pr.role;
    this.role = new (ROLES[role] ?? Office)();
    this.role.init(pr, cx);
    // `herdr-app check` draws only the office: the tab bar is drawn once too, so its mistakes show there.
    this.extra = checking() ? [Tabs].map((R) => { const r = new R(); r.init({}, cx); return r; }) : [];
  }

  render(cx) {
    for (const r of this.extra.splice(0)) r.render(cx);
    return this.role.render(cx);
  }
}
