// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Blockprogrammierung im Code-Block (ähnlich wie Scratch, eigene Blöcke auf
 * Basis der Bibliothek Blockly, Apache-2.0). Die Blöcke werden zu JavaScript
 * und laufen im selben Worker wie JavaScript-Code. Eine Figur auf der Bühne
 * kann sich bewegen, drehen, zeichnen und sprechen.
 * Wird erst geladen, wenn ein Blockprogramm gebraucht wird (eigener Chunk).
 */
import * as Blockly from "blockly/core";
import "blockly/blocks";
import { javascriptGenerator, Order } from "blockly/javascript";
import * as De from "blockly/msg/de";
import * as En from "blockly/msg/en";

let ready = false;
let localeSet = "";

type L = { de: string; en: string };
const tr = (l: L, lang: string) => (lang === "de" ? l.de : l.en);

const EVENT = "#e6a100";
const MOTION = "#4c97ff";
const PEN = "#0fbd8c";
const LOOKS = "#9966ff";
const SENSE = "#5cb1d6";

const COLORS: [L, string][] = [
  [{ de: "Schwarz", en: "black" }, "#212529"],
  [{ de: "Rot", en: "red" }, "#e03131"],
  [{ de: "Orange", en: "orange" }, "#f76707"],
  [{ de: "Gelb", en: "yellow" }, "#f59f00"],
  [{ de: "Grün", en: "green" }, "#2f9e44"],
  [{ de: "Blau", en: "blue" }, "#1c7ed6"],
  [{ de: "Lila", en: "purple" }, "#7048e8"],
  [{ de: "Pink", en: "pink" }, "#d6336c"],
  [{ de: "Braun", en: "brown" }, "#8d5524"],
  [{ de: "Grau", en: "grey" }, "#868e96"],
];

function defineBlocks(lang: string) {
  const t = (de: string, en: string) => tr({ de, en }, lang);
  Blockly.common.defineBlocksWithJsonArray([
    {
      type: "lt4_start",
      message0: t("Wenn %1 angeklickt", "when %1 clicked"),
      args0: [{ type: "field_label", text: "▶" }],
      nextStatement: null,
      colour: EVENT,
      hat: "cap",
      tooltip: t("Hier beginnt das Programm, wenn du auf „Ausführen“ klickst.", "The program starts here when you click “Run”."),
    },
    {
      type: "lt4_say",
      message0: t("sage %1", "say %1"),
      args0: [{ type: "input_value", name: "TEXT" }],
      previousStatement: null,
      nextStatement: null,
      colour: LOOKS,
      tooltip: t("Zeigt den Text in der Ausgabe und als Sprechblase der Figur.", "Shows the text in the output and as a speech bubble."),
    },
    {
      type: "lt4_ask",
      message0: t("frage %1 und warte", "ask %1 and wait"),
      args0: [{ type: "input_value", name: "QUESTION" }],
      output: "String",
      colour: SENSE,
      tooltip: t("Stellt eine Frage und gibt die Antwort zurück.", "Asks a question and returns the answer."),
    },
    {
      type: "lt4_to_number",
      message0: t("%1 als Zahl", "%1 as number"),
      args0: [{ type: "input_value", name: "VALUE" }],
      output: "Number",
      colour: SENSE,
      tooltip: t("Macht aus einer Antwort eine Zahl (z. B. „12“ → 12).", "Turns an answer into a number."),
    },
    {
      type: "lt4_move",
      message0: t("gehe %1 Schritte", "move %1 steps"),
      args0: [{ type: "input_value", name: "STEPS", check: "Number" }],
      previousStatement: null,
      nextStatement: null,
      colour: MOTION,
    },
    {
      type: "lt4_turn",
      message0: t("drehe dich %1 um %2 Grad", "turn %1 %2 degrees"),
      args0: [
        {
          type: "field_dropdown",
          name: "DIR",
          options: [
            [t("↻ nach rechts", "↻ right"), "right"],
            [t("↺ nach links", "↺ left"), "left"],
          ],
        },
        { type: "input_value", name: "DEG", check: "Number" },
      ],
      inputsInline: true,
      previousStatement: null,
      nextStatement: null,
      colour: MOTION,
    },
    {
      type: "lt4_goto",
      message0: t("gehe zu x: %1 y: %2", "go to x: %1 y: %2"),
      args0: [
        { type: "input_value", name: "X", check: "Number" },
        { type: "input_value", name: "Y", check: "Number" },
      ],
      inputsInline: true,
      previousStatement: null,
      nextStatement: null,
      colour: MOTION,
      tooltip: t("Die Mitte der Bühne ist x: 0 y: 0.", "The centre of the stage is x: 0 y: 0."),
    },
    {
      type: "lt4_point",
      message0: t("setze Richtung auf %1 Grad", "point in direction %1"),
      args0: [{ type: "input_value", name: "DEG", check: "Number" }],
      previousStatement: null,
      nextStatement: null,
      colour: MOTION,
      tooltip: t("0 = nach oben, 90 = nach rechts, 180 = nach unten, 270 = nach links", "0 = up, 90 = right, 180 = down, 270 = left"),
    },
    { type: "lt4_x", message0: t("x-Position", "x position"), output: "Number", colour: MOTION },
    { type: "lt4_y", message0: t("y-Position", "y position"), output: "Number", colour: MOTION },
    { type: "lt4_direction", message0: t("Richtung", "direction"), output: "Number", colour: MOTION },
    {
      type: "lt4_pen_down",
      message0: t("Stift runter", "pen down"),
      previousStatement: null,
      nextStatement: null,
      colour: PEN,
      tooltip: t("Ab jetzt zeichnet die Figur, wenn sie sich bewegt.", "From now on the sprite draws when it moves."),
    },
    { type: "lt4_pen_up", message0: t("Stift hoch", "pen up"), previousStatement: null, nextStatement: null, colour: PEN },
    {
      type: "lt4_pen_color",
      message0: t("setze Stiftfarbe auf %1", "set pen colour to %1"),
      args0: [{ type: "field_dropdown", name: "COLOR", options: COLORS.map(([l, v]) => [tr(l, lang), v]) }],
      previousStatement: null,
      nextStatement: null,
      colour: PEN,
    },
    {
      type: "lt4_pen_width",
      message0: t("setze Stiftdicke auf %1", "set pen size to %1"),
      args0: [{ type: "input_value", name: "W", check: "Number" }],
      previousStatement: null,
      nextStatement: null,
      colour: PEN,
    },
    { type: "lt4_clear", message0: t("lösche alles", "erase all"), previousStatement: null, nextStatement: null, colour: PEN },
    {
      type: "lt4_wait",
      message0: t("warte %1 Sekunden", "wait %1 seconds"),
      args0: [{ type: "input_value", name: "S", check: "Number" }],
      previousStatement: null,
      nextStatement: null,
      colour: EVENT,
      tooltip: t("Die Bühne macht eine Pause (beim Abspielen).", "The stage pauses (when playing back)."),
    },
  ]);

  const g = javascriptGenerator as any;
  const val = (b: Blockly.Block, name: string, def = "0") => g.valueToCode(b, name, Order.NONE) || def;
  g.forBlock.lt4_start = () => "";
  g.forBlock.lt4_say = (b: Blockly.Block) => `lt4Say(${val(b, "TEXT", "''")});\n`;
  g.forBlock.lt4_ask = (b: Blockly.Block) => [`lt4Ask(${val(b, "QUESTION", "''")})`, Order.FUNCTION_CALL];
  g.forBlock.lt4_to_number = (b: Blockly.Block) => [`lt4Num(${val(b, "VALUE", "0")})`, Order.FUNCTION_CALL];
  g.forBlock.lt4_move = (b: Blockly.Block) => `lt4Stage.move(${val(b, "STEPS")});\n`;
  g.forBlock.lt4_turn = (b: Blockly.Block) =>
    `lt4Stage.turn(${b.getFieldValue("DIR") === "left" ? "-" : ""}(${val(b, "DEG")}));\n`;
  g.forBlock.lt4_goto = (b: Blockly.Block) => `lt4Stage.goTo(${val(b, "X")}, ${val(b, "Y")});\n`;
  g.forBlock.lt4_point = (b: Blockly.Block) => `lt4Stage.pointTo(${val(b, "DEG", "90")});\n`;
  g.forBlock.lt4_x = () => ["lt4Stage.x()", Order.FUNCTION_CALL];
  g.forBlock.lt4_y = () => ["lt4Stage.y()", Order.FUNCTION_CALL];
  g.forBlock.lt4_direction = () => ["lt4Stage.direction()", Order.FUNCTION_CALL];
  g.forBlock.lt4_pen_down = () => "lt4Stage.penDown();\n";
  g.forBlock.lt4_pen_up = () => "lt4Stage.penUp();\n";
  g.forBlock.lt4_pen_color = (b: Blockly.Block) => `lt4Stage.color(${JSON.stringify(String(b.getFieldValue("COLOR")))});\n`;
  g.forBlock.lt4_pen_width = (b: Blockly.Block) => `lt4Stage.width(${val(b, "W", "2")});\n`;
  g.forBlock.lt4_clear = () => "lt4Stage.clear();\n";
  g.forBlock.lt4_wait = (b: Blockly.Block) => `lt4Stage.wait(${val(b, "S", "1")});\n`;
  // Endlosschleifen: Zeitlimit des Workers greift; Hilfsnamen nicht als Variablen
  g.addReservedWords("lt4Say,lt4Ask,lt4Num,lt4Stage,prompt,console,assert,assertEqual,assertClose");
}

/** Blockly einmal einrichten (Sprache der Blöcke: Deutsch oder Englisch). */
export function setupBlockly(uiLang: string) {
  const lang = uiLang.toLowerCase().startsWith("de") ? "de" : "en";
  if (localeSet !== lang) {
    Blockly.setLocale((lang === "de" ? De : En) as any);
    localeSet = lang;
    // Blockdefinitionen hängen an der Sprache: neu definieren
    defineBlocks(lang);
  }
  ready = true;
  return lang;
}

export function isBlocklyReady() {
  return ready;
}

export function toolbox(lang: string): Blockly.utils.toolbox.ToolboxDefinition {
  const t = (de: string, en: string) => (lang === "de" ? de : en);
  const num = (n: number) => ({ shadow: { type: "math_number", fields: { NUM: n } } });
  const txt = (s: string) => ({ shadow: { type: "text", fields: { TEXT: s } } });
  return {
    kind: "categoryToolbox",
    contents: [
      {
        kind: "category",
        name: t("Ereignisse", "Events"),
        colour: EVENT,
        contents: [
          { kind: "block", type: "lt4_start" },
          { kind: "block", type: "lt4_wait", inputs: { S: num(1) } },
        ],
      },
      {
        kind: "category",
        name: t("Bewegung", "Motion"),
        colour: MOTION,
        contents: [
          { kind: "block", type: "lt4_move", inputs: { STEPS: num(10) } },
          { kind: "block", type: "lt4_turn", fields: { DIR: "right" }, inputs: { DEG: num(15) } },
          { kind: "block", type: "lt4_turn", fields: { DIR: "left" }, inputs: { DEG: num(15) } },
          { kind: "block", type: "lt4_goto", inputs: { X: num(0), Y: num(0) } },
          { kind: "block", type: "lt4_point", inputs: { DEG: num(90) } },
          { kind: "block", type: "lt4_x" },
          { kind: "block", type: "lt4_y" },
          { kind: "block", type: "lt4_direction" },
        ],
      },
      {
        kind: "category",
        name: t("Stift", "Pen"),
        colour: PEN,
        contents: [
          { kind: "block", type: "lt4_pen_down" },
          { kind: "block", type: "lt4_pen_up" },
          { kind: "block", type: "lt4_pen_color" },
          { kind: "block", type: "lt4_pen_width", inputs: { W: num(3) } },
          { kind: "block", type: "lt4_clear" },
        ],
      },
      {
        kind: "category",
        name: t("Sagen & Fragen", "Say & ask"),
        colour: LOOKS,
        contents: [
          { kind: "block", type: "lt4_say", inputs: { TEXT: txt(t("Hallo!", "Hello!")) } },
          { kind: "block", type: "lt4_ask", inputs: { QUESTION: txt(t("Wie heißt du?", "What's your name?")) } },
          { kind: "block", type: "lt4_to_number" },
        ],
      },
      {
        kind: "category",
        name: t("Steuerung", "Control"),
        colour: "#ffab19",
        contents: [
          { kind: "block", type: "controls_repeat_ext", inputs: { TIMES: num(10) } },
          { kind: "block", type: "controls_whileUntil" },
          { kind: "block", type: "controls_for", inputs: { FROM: num(1), TO: num(10), BY: num(1) } },
          { kind: "block", type: "controls_forEach" },
          { kind: "block", type: "controls_if" },
          { kind: "block", type: "controls_if", extraState: { hasElse: true } },
          { kind: "block", type: "controls_flow_statements" },
        ],
      },
      {
        kind: "category",
        name: t("Operatoren", "Operators"),
        colour: "#59c059",
        contents: [
          { kind: "block", type: "math_number" },
          { kind: "block", type: "math_arithmetic", inputs: { A: num(1), B: num(1) } },
          { kind: "block", type: "math_modulo", inputs: { DIVIDEND: num(10), DIVISOR: num(3) } },
          { kind: "block", type: "math_random_int", inputs: { FROM: num(1), TO: num(10) } },
          { kind: "block", type: "math_round" },
          { kind: "block", type: "math_single" },
          { kind: "block", type: "math_number_property" },
          { kind: "block", type: "logic_compare" },
          { kind: "block", type: "logic_operation" },
          { kind: "block", type: "logic_negate" },
          { kind: "block", type: "logic_boolean" },
          { kind: "block", type: "text" },
          { kind: "block", type: "text_join" },
          { kind: "block", type: "text_length" },
          { kind: "block", type: "text_isEmpty" },
        ],
      },
      { kind: "category", name: t("Variablen", "Variables"), colour: "#ff8c1a", custom: "VARIABLE" },
      {
        kind: "category",
        name: t("Listen", "Lists"),
        colour: "#ff661a",
        contents: [
          { kind: "block", type: "lists_create_with" },
          { kind: "block", type: "lists_create_with", extraState: { itemCount: 0 } },
          { kind: "block", type: "lists_length" },
          { kind: "block", type: "lists_getIndex" },
          { kind: "block", type: "lists_setIndex" },
          { kind: "block", type: "lists_indexOf" },
        ],
      },
      { kind: "category", name: t("Eigene Blöcke", "My blocks"), colour: "#ff6680", custom: "PROCEDURE" },
    ],
  } as any;
}

/** Hilfen am Anfang jedes übersetzten Blockprogramms */
const PRELUDE = [
  "const lt4Say = (v) => { console.log(v); if (lt4Stage) lt4Stage.say(v); };",
  "const lt4Ask = (q) => { const a = prompt(q); return a === null || a === undefined ? '' : String(a); };",
  "const lt4Num = (v) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : 0; };",
  "",
].join("\n");

/** Gespeichertes Blockprogramm (JSON) zu JavaScript. */
export function workspaceJsonToJs(json: string): string {
  let data: any;
  try {
    data = JSON.parse(json || "{}");
  } catch {
    throw new Error("Das Blockprogramm konnte nicht gelesen werden.");
  }
  const ws = new Blockly.Workspace();
  try {
    Blockly.serialization.workspaces.load(data, ws);
    const code = javascriptGenerator.workspaceToCode(ws);
    return PRELUDE + code;
  } finally {
    ws.dispose();
  }
}

export { Blockly };
