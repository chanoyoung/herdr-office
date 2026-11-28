// Office: every space is a room and every agent works at a desk in it.
// One mod, in roles given by props:
//   (none) / { view: "sidebar" }   the office (office.js): a window, or the Office layout's sidebar
//   { role: "menu", menu }         its popups (menu.js)

import { View } from "gpui-kit";
import { props } from "herdr";
import Office from "./office.js";
import Menu from "./menu.js";

export default class Main extends View {
  init(p, cx) {
    const pr = props() ?? p ?? {};
    this.role = pr.role === "menu" ? new Menu() : new Office();
    this.role.init(pr, cx);
  }

  render(cx) {
    return this.role.render(cx);
  }
}
