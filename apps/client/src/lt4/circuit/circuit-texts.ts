// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Anzeigenamen (Übersetzungsschlüssel) der Bauteile und Werte. */
import type { CircuitElType } from "@docmost/editor-ext";

export const TYPE_LABEL: Record<CircuitElType, string> = {
  wire: "Wire",
  battery: "DC voltage source",
  acsource: "AC voltage source",
  resistor: "Resistor",
  rheostat: "Adjustable resistor",
  lamp: "Lamp",
  switch: "Switch",
  button: "Push button",
  switch2: "Changeover switch",
  diode: "Diode",
  led: "LED",
  capacitor: "Capacitor",
  inductor: "Coil (inductor)",
  fuse: "Fuse",
  ammeter: "Ammeter",
  voltmeter: "Voltmeter",
  wattmeter: "Wattmeter",
  ground: "Ground (0 V)",
  and: "AND gate",
  or: "OR gate",
  not: "NOT gate",
  nand: "NAND gate",
  nor: "NOR gate",
  xor: "XOR gate",
  xnor: "XNOR gate",
  logicin: "Logic input",
  clock: "Clock",
  logicout: "Logic probe",
  display: "Decimal display",
  pin: "Chip pin",
  chip: "Chip",
};

export function propLabel(type: CircuitElType, key: string): string {
  switch (key) {
    case "U":
      return type === "acsource" ? "RMS voltage" : "Voltage";
    case "Ri":
      return "Internal resistance";
    case "f":
      return "Frequency";
    case "R":
      return type === "inductor" ? "Wire resistance" : "Resistance";
    case "Rmin":
      return "Smallest value";
    case "Rmax":
      return "Largest value";
    case "Un":
      return "Rated voltage";
    case "Pn":
      return "Rated power";
    case "Uf":
      return "Forward voltage";
    case "Imax":
      return "Maximum current";
    case "C":
      return "Capacitance";
    case "L":
      return "Inductance";
    case "In":
      return "Rated current";
    case "bits":
      return "Inputs (bits)";
    default:
      return key;
  }
}

export const PALETTE: { group: string; types: CircuitElType[] }[] = [
  { group: "Sources", types: ["battery", "acsource", "ground"] },
  { group: "Loads", types: ["resistor", "rheostat", "lamp", "led", "diode"] },
  { group: "Switches", types: ["switch", "button", "switch2", "fuse"] },
  { group: "Energy storage", types: ["capacitor", "inductor"] },
  { group: "Measuring devices", types: ["ammeter", "voltmeter", "wattmeter"] },
  {
    group: "Logic",
    types: [
      "logicin",
      "clock",
      "logicout",
      "display",
      "and",
      "or",
      "not",
      "nand",
      "nor",
      "xor",
      "xnor",
      "pin",
    ],
  },
];

export const EXAMPLE_LABEL: Record<string, string> = {
  series: "Series circuit",
  parallel: "Parallel circuit",
  led: "LED with series resistor",
  rc: "Charging a capacitor",
  staircase: "Two-way switching",
  power: "Measuring power",
  and: "AND gate",
  binary: "Binary to decimal",
  halfadder: "Half adder",
  chip7408: "7408 with power supply",
  empty: "Empty",
};

export const LED_COLOR_LABEL = ["Red", "Green", "Yellow", "Blue", "White"];

export const UNIT_CHOICES: Record<string, string[]> = {
  U: ["V", "mV", "kV"],
  I: ["A", "mA", "µA"],
  P: ["W", "mW", "kW"],
  R: ["Ω", "kΩ", "MΩ"],
};
