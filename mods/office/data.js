// What the office shows, read from Herdr's live data in one pass:
// rooms (spaces) with their people (agents), each person with the turns they've
// finished and their interns (sub-agents with no pane of their own).

import { agents, spaces, terminals } from "herdr";
import { DEMO, demoSpaces, demoAgents, demoTerminals } from "./demo.js";

export const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };

// A sub-agent's raw word: error counts as blocked; its done is news for its parent, not the person.
const internStatus = (s) => (s === "error" ? "blocked" : s === "done" || !s ? "idle" : s);

/** The most urgent status among people (blocked > done > working > idle), or null. */
export const topStatus = (people) => people.reduce((m, p) => ((RANK[p.status] ?? 0) > (RANK[m] ?? 0) ? p.status : m), null);

export function snapshot(meter = null) {
  const sp = DEMO ? demoSpaces() : spaces();
  const ag = DEMO ? demoAgents() : agents();
  const terms = DEMO ? demoTerminals() : terminals();
  const term = new Map(terms.map((t) => [t.address, t]));
  const tabs = new Map(sp.flatMap((s) => (s.tabs ?? []).map((tab) => [tab.id, tab])));

  const people = ag.map((a) => {
    const tab = tabs.get(a.tab);
    return {
      ...a,
      turn: term.get(a.address)?.turn ?? 0,
      created: term.get(a.address)?.created_ms ?? 0,
      // A tab's clock is a fair guess for its only agent; with several it would mislead.
      since: a.status === "working" && ag.filter((b) => b.tab === a.tab).length === 1 ? tab?.working_since ?? null : null,
      interns: [],
    };
  });
  for (const p of people) p.tokens = DEMO ? p.tokens ?? null : meter?.get(p) ?? null;
  const byAddress = new Map(people.map((p) => [p.address, p]));

  for (const t of terms) {
    if (t.state !== "live" || byAddress.has(t.address) || !t.parent) continue;
    // Hang it under its nearest ancestor that has a desk.
    let up = t.parent;
    for (let i = 0; up && !byAddress.has(up) && i < 8; i++) up = term.get(up)?.parent;
    const boss = byAddress.get(up);
    if (!boss) continue;
    boss.interns.push({
      address: t.address,
      status: internStatus(t.status),
      title: t.name || t.template || t.program?.name || t.address,
      turn: t.turn ?? 0,
      program: t.program ?? null,
      boss: boss.address,
    });
  }

  return { rooms: sp.map((s) => ({ space: s, people: people.filter((p) => p.space === s.id) })), people };
}

export function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}
