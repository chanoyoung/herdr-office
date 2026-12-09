// Notifications in the Office layout (its root's "toast": "office"), Herdr's own and every
// notify(): as Herdr's `toast` draws them, but one whose action goes to an agent (or helper)
// shows that agent's face in place of the level's dot, with a thin bar in the level's color.
// Clicking runs its action (go to the agent) and dismisses it.

import { div, image } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, run, theme } from "herdr";
import { snapshot, hushed } from "./data.js";
import { meter } from "./tokens.js";
import { portrait } from "./buddies.js";
import { castOf } from "./menu.js";

const LEVEL = { error: "blocked", warning: "working", success: "done", info: "accent" };

/** The person (or helper) a notification's action goes to, if it names one. */
function whoseAction(action) {
  const a = action?.args ?? {};
  const keys = [a.terminal, a.agent, a.address].filter(Boolean).map(String);
  const pane = a.pane != null ? String(a.pane) : null;
  if (!keys.length && !pane) return null;
  const snap = snapshot(meter());
  for (const p of snap.people) {
    if (keys.includes(p.address) || (pane && String(p.pane) === pane)) return p;
    for (const h of p.interns ?? []) if (keys.includes(h.address)) return h;
  }
  return null;
}

export default class Toast {
  init(p) {
    this.p = p ?? {};
  }

  render() {
    const t = theme();
    const p = props() ?? this.p;
    const login = /^([a-z0-9][a-z0-9_.-]{0,31}) needs login; run hc machine login \1$/.exec(p.body ?? "");
    const command = login ? `hc machine login ${login[1]}` : null;
    const who = login ? null : whoseAction(p.action);
    // "Done" for a switch of model or effort, not for work (data.js `hush`): gone at once.
    if (who && hushed(who.address) && p.level !== "error" && p.level !== "warning") {
      if (!this.gone) { this.gone = true; closeOverlay(p.overlay); }
      return div();
    }
    // The bar and dot say what the notification is about (done, needs you, an error), not
    // how the agent is doing by now.
    const color = t[LEVEL[p.level] ?? (who ? who.urgent ?? who.status : null) ?? "accent"] ?? t.accent;
    const text = (value) => p.fitHeight
      ? div().child(value)
      : div().truncate().child(typeof value === "string" ? value.split("\n", 1)[0] : value);
    const mark = who ? portrait(castOf(), t, 34, who)
      : p.icon ? image(p.icon).w(18).h(18).flex_none()
      : div().size(8).rounded(4).flex_none().bg(color);
    return h_flex()
      .id("toast")
      .when(p.fitHeight, (el) => el.w_full().min_h(70).flex_none().py(12))
      .when(!p.fitHeight, (el) => el.size_full())
      .relative()
      .pl(who ? 16 : 18).pr(18)
      .gap(12)
      .items_center()
      .bg(t.popover)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(() => {
        if (p.action?.name) run(p.action.name, p.action.args ?? {});
        closeOverlay(p.overlay);
      })
      .child(div().absolute().left(5).top(10).bottom(10).w(3).rounded(2).bg(color))
      .child(mark)
      .child(
        v_flex()
          .flex_1()
          .overflow_hidden()
          .child(text(login ? `${login[1]} needs a login: run` : p.title ?? "").font_semibold().text_size(13).text_color(t.foreground))
          .when(!login && Boolean(p.body), (el) => el.child(text(p.body).text_size(12).text_color(t.muted)))
          .when(Boolean(login), (el) => el.child(h_flex().gap(8).items_center()
            .child(div().flex_1().min_w(0).truncate().tooltip(command).text_size(12).text_color(t.muted).child(command))
            .child(div().id("toast-login-copy").flex_none().px(6).py(3).rounded(4).bg(t.raised)
              .text_size(12).text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover))
              .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(command); this.copied = true; cx.notify(); })
              .child(this.copied ? "Copied" : "Copy")))),
      );
  }
}
