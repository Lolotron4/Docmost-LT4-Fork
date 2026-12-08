// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  buildMindmapTree,
  layoutMindmap,
  mindmapToLines,
  normalizeTopics,
  parseOutline,
  sameTopics,
  type MindmapMeasure,
  type MindmapTopic,
} from "@docmost/editor-ext";
import { YjsMindmapStore } from "./mindmap-yjs-store";
import { AttrMindmapStore } from "./mindmap-store";

const tp = (id: string, parentId: string | null, text = id, order = 0): MindmapTopic => ({ id, parentId, text, order });
const measure: MindmapMeasure = (text) => ({ w: 20 + text.length * 8, h: 30, lines: [text] });

function link(a: Y.Doc, b: Y.Doc) {
  a.on("update", (u: Uint8Array, origin: unknown) => origin !== "remote" && Y.applyUpdate(b, u, "remote"));
  b.on("update", (u: Uint8Array, origin: unknown) => origin !== "remote" && Y.applyUpdate(a, u, "remote"));
}

describe("mindmap tree", () => {
  it("adds a root and hangs orphans and cycles under it", () => {
    const tree = buildMindmapTree([tp("a", "x"), tp("b", "c"), tp("c", "b")]);
    expect(tree.root.topic.id).toBe("root");
    expect(tree.byId.get("a")!.parent!.topic.id).toBe("root");
    // b/c bilden einen Kreis: beide müssen erreichbar sein
    expect(tree.byId.has("b")).toBe(true);
    expect(tree.byId.has("c")).toBe(true);
  });

  it("sorts children by order and colors first-level branches", () => {
    const tree = buildMindmapTree([tp("root", null, "R"), tp("b", "root", "B", 2), tp("a", "root", "A", 1), tp("a1", "a", "A1")]);
    expect(tree.root.children.map((c) => c.topic.id)).toEqual(["a", "b"]);
    expect(tree.byId.get("a1")!.color).toBe(tree.byId.get("a")!.color);
    expect(tree.byId.get("a")!.color).not.toBe(tree.byId.get("b")!.color);
  });

  it("lays out both sides in map layout and hides collapsed children", () => {
    const topics = [tp("root", null, "R"), tp("a", "root", "A", 0), tp("b", "root", "B", 1), tp("b1", "b", "B1")];
    const res = layoutMindmap(buildMindmapTree(topics), "map", measure);
    expect(res.byId.get("a")!.x).toBeGreaterThan(0);
    expect(res.byId.get("b")!.x).toBeLessThan(0);
    const collapsed = layoutMindmap(buildMindmapTree([...topics.slice(0, 2), { ...topics[2], collapsed: true }, topics[3]]), "map", measure);
    expect(collapsed.byId.has("b1")).toBe(false);
    expect(collapsed.byId.get("b")!.hidden).toBe(1);
    const down = layoutMindmap(buildMindmapTree(topics), "down", measure);
    expect(down.byId.get("a")!.y).toBeGreaterThan(0);
  });

  it("converts outlines in both directions", () => {
    const list = parseOutline("Tiere\n  - Hund\n  - Katze\nPflanzen\n\t1. Baum");
    const tree = buildMindmapTree([tp("root", null, "Natur"), ...list]);
    expect(tree.root.children.map((c) => c.topic.text)).toEqual(["Tiere", "Pflanzen"]);
    expect(tree.root.children[0].children.map((c) => c.topic.text)).toEqual(["Hund", "Katze"]);
    expect(mindmapToLines([tp("root", null, "Natur"), ...list])).toEqual([
      "Natur",
      "- Tiere",
      "  - Hund",
      "  - Katze",
      "- Pflanzen",
      "  - Baum",
    ]);
  });

  it("compares snapshots independent of order", () => {
    expect(sameTopics([tp("root", null), tp("a", "root")], [tp("a", "root"), tp("root", null)])).toBe(true);
    expect(normalizeTopics(null)).toHaveLength(1);
  });
});

describe("mindmap stores", () => {
  it("merges concurrent additions from two people", () => {
    const d1 = new Y.Doc();
    const d2 = new Y.Doc();
    link(d1, d2);
    const fallback = () => normalizeTopics([tp("root", null, "Thema")]);
    const s1 = new YjsMindmapStore(d1, "m1", null, fallback);
    const s2 = new YjsMindmapStore(d2, "m1", null, fallback);
    s1.apply([tp("a", "root", "Idee A")]);
    s2.apply([tp("b", "root", "Idee B")]);
    const ids = (s: YjsMindmapStore) => s.getTopics().map((t) => t.id).sort();
    expect(ids(s1)).toEqual(["a", "b", "root"]);
    expect(ids(s2)).toEqual(["a", "b", "root"]);
    // Rückgängig betrifft nur die eigene Änderung
    s1.undo();
    expect(ids(s2)).toEqual(["b", "root"]);
    s1.redo();
    expect(ids(s2)).toEqual(["a", "b", "root"]);
  });

  it("groups typing into one undo step", () => {
    const writes: MindmapTopic[][] = [];
    const s = new AttrMindmapStore(normalizeTopics([tp("root", null, "")]), (t) => writes.push(t));
    const root = s.getTopics()[0];
    s.apply([{ ...root, text: "H" }], [], { mergeKey: "text:root" });
    s.apply([{ ...root, text: "Ha" }], [], { mergeKey: "text:root" });
    s.apply([{ ...root, text: "Hallo" }], [], { mergeKey: "text:root" });
    expect(s.getTopics()[0].text).toBe("Hallo");
    s.undo();
    expect(s.getTopics()[0].text).toBe("");
    expect(s.canUndo()).toBe(false);
    expect(writes.length).toBe(4);
  });
});
