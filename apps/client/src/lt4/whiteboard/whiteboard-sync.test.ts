// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { isNewer, sortElements, WhiteboardSync, type BoardElement } from "./whiteboard-sync";

const el = (id: string, version: number, versionNonce = 1, extra: Partial<BoardElement> = {}): BoardElement => ({
  id,
  version,
  versionNonce,
  index: "a0",
  ...extra,
});

function link(a: Y.Doc, b: Y.Doc) {
  a.on("update", (u: Uint8Array, origin: unknown) => origin !== "remote" && Y.applyUpdate(b, u, "remote"));
  b.on("update", (u: Uint8Array, origin: unknown) => origin !== "remote" && Y.applyUpdate(a, u, "remote"));
}

describe("whiteboard sync", () => {
  it("prefers the higher version, then the lower nonce", () => {
    expect(isNewer(el("a", 2), el("a", 1))).toBe(true);
    expect(isNewer(el("a", 1), el("a", 2))).toBe(false);
    expect(isNewer(el("a", 2, 5), el("a", 2, 9))).toBe(true);
    expect(isNewer(el("a", 2, 9), el("a", 2, 5))).toBe(false);
    expect(isNewer(el("a", 2, 5), el("a", 2, 5))).toBe(false);
    expect(isNewer(el("a", 1), undefined)).toBe(true);
  });

  it("sorts by fractional index, then id", () => {
    const list = sortElements([el("b", 1, 1, { index: "a1" }), el("c", 1, 1, { index: "a0" }), el("a", 1, 1, { index: "a1" })]);
    expect(list.map((e) => e.id)).toEqual(["c", "a", "b"]);
  });

  it("sends own changes to the other side but not back to itself", () => {
    const d1 = new Y.Doc();
    const d2 = new Y.Doc();
    link(d1, d2);
    const s1 = new WhiteboardSync(d1, "board", null);
    const s2 = new WhiteboardSync(d2, "board", null);
    const seen1: BoardElement[][] = [];
    const seen2: BoardElement[][] = [];
    s1.subscribe((c) => seen1.push(c.elements));
    s2.subscribe((c) => seen2.push(c.elements));

    expect(s1.pushLocal([el("r1", 1), el("r2", 1)])).toBe(true);
    expect(seen1).toHaveLength(0);
    expect(seen2).toHaveLength(1);
    expect(s2.getElements().map((e) => e.id)).toEqual(["r1", "r2"]);

    // unveränderte Elemente lösen nichts aus
    expect(s2.pushLocal(s2.getElements())).toBe(false);

    // Löschen kommt als isDeleted an
    s2.pushLocal([el("r1", 2, 1, { isDeleted: true })]);
    expect(s1.getElements(false).map((e) => e.id)).toEqual(["r2"]);
    expect(s1.getElements(true)).toHaveLength(2);
  });

  it("keeps boards apart", () => {
    const d = new Y.Doc();
    const a = new WhiteboardSync(d, "a", null);
    const b = new WhiteboardSync(d, "b", null);
    a.pushLocal([el("x", 1)]);
    expect(b.isEmpty()).toBe(true);
    expect(a.isEmpty()).toBe(false);
  });

  it("lists peers in the same board only", () => {
    const states = new Map<number, Record<string, any>>([
      [1, { user: { name: "Ich" }, lt4wb: { boardId: "a" } }],
      [2, { user: { id: "u2", name: "Lena", color: "#f00" }, lt4wb: { boardId: "a" } }],
      [3, { user: { name: "Tom" }, lt4wb: { boardId: "b" } }],
      [4, { user: { name: "Nur Seite" } }],
    ]);
    const awareness = {
      clientID: 1,
      getLocalState: () => states.get(1)!,
      getStates: () => states,
      setLocalStateField: () => undefined,
      on: () => undefined,
      off: () => undefined,
    };
    const s = new WhiteboardSync(new Y.Doc(), "a", awareness);
    expect(s.getPeers().map((p) => p.name)).toEqual(["Lena"]);
  });
});
