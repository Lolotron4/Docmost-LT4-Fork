// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// "/"-Menü wie in der Web-Version: Blöcke per Tastatur einfügen.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Extension, type Editor, type Range } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion, { type SuggestionProps } from "@tiptap/suggestion";
import { ReactRenderer } from "@tiptap/react";
import { Group, Paper, ScrollArea, Text, ThemeIcon, UnstyledButton } from "@mantine/core";
import {
  IconBlockquote,
  IconBrandMinecraft,
  IconFlask,
  IconAtom2,
  IconRulerMeasure,
  IconCircuitResistor,
  IconCpu,
  IconTopologyStar3,
  IconArrowsExchange,
  IconCalendarEvent,
  IconColumns2,
  IconColumns3,
  IconColumns,
  IconLayoutNavbar,
  IconMathFunction,
  IconTriangle,
  IconCircle,
  IconFlipVertical,
  IconBrandPython,
  IconBrandJavascript,
  IconBrandHtml5,
  IconLetterC,
  IconBrandCpp,
  IconBrandRust,
  IconMathXDivideY,
  IconStatusChange,
  IconForms,
  IconCircleDot,
  IconSquareCheck,
  IconChalkboard,
  IconAffiliate,
  IconChartBar,
  IconArmchair,
  IconDice5,
  IconCalendarStats,
  IconWriting,
  IconMicrophone,
  IconCards,
  IconPuzzle,
  IconLayoutColumns,
  IconArrowsSort,
  IconHourglassHigh,
  IconChartLine,
  IconTarget,
  IconCalculator,
  IconMathSymbols,
  IconPercentage,
  IconCalendarTime,
  IconLayoutKanban,
  IconCalendar,
  IconCalendarWeek,
  IconCalendarUser,
  IconTimeline,
  IconDatabase,
  IconH1,
  IconH2,
  IconH3,
  IconInfoCircle,
  IconLayoutBottombarCollapse,
  IconList,
  IconListCheck,
  IconListNumbers,
  IconPhoto,
  IconSeparatorHorizontal,
  IconSourceCode,
  IconTable,
  IconTypography,
  type Icon,
} from "@tabler/icons-react";
import { markMathAutoOpen } from "./math-view";
import { DEFAULT_PLOT_SETTINGS, DEFAULT_PLOT_TASK, geometryPreset, mathTaskPreset } from "@docmost/editor-ext";

/** Ereignis, mit dem das "/"-Menü den Bild-Dialog des Editors öffnet. */
export const INSERT_IMAGE_EVENT = "lt4-insert-image";
/** Neue Datenbank als Unterseite anlegen und hier einbetten (detail = Vorlage). */
export const INSERT_BASE_EVENT = "lt4-insert-base";

export interface SlashItem {
  title: string;
  description: string;
  keywords: string[];
  icon: Icon;
  run: (editor: Editor, range: Range) => void;
}

export const SLASH_ITEMS: SlashItem[] = [
  { title: "Text", description: "Normaler Absatz", keywords: ["p", "absatz", "paragraph"], icon: IconTypography,
    run: (e, r) => e.chain().focus().deleteRange(r).setParagraph().run() },
  { title: "Überschrift 1", description: "Große Überschrift", keywords: ["h1", "heading", "titel"], icon: IconH1,
    run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 1 }).run() },
  { title: "Überschrift 2", description: "Mittlere Überschrift", keywords: ["h2", "heading"], icon: IconH2,
    run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 2 }).run() },
  { title: "Überschrift 3", description: "Kleine Überschrift", keywords: ["h3", "heading"], icon: IconH3,
    run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 3 }).run() },
  { title: "Aufzählung", description: "Liste mit Punkten", keywords: ["ul", "bullet", "liste"], icon: IconList,
    run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run() },
  { title: "Nummerierung", description: "Liste mit Zahlen", keywords: ["ol", "numbered", "liste"], icon: IconListNumbers,
    run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run() },
  { title: "Aufgabenliste", description: "Liste zum Abhaken", keywords: ["todo", "task", "checkbox"], icon: IconListCheck,
    run: (e, r) => e.chain().focus().deleteRange(r).toggleTaskList().run() },
  { title: "Infobox", description: "Hervorgehobener Hinweis", keywords: ["callout", "hinweis", "info"], icon: IconInfoCircle,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).toggleCallout({ type: "info" }).run() },
  { title: "Zitat", description: "Zitat einfügen", keywords: ["quote", "blockquote"], icon: IconBlockquote,
    run: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run() },
  { title: "Codeblock", description: "Code mit fester Schrift", keywords: ["code", "pre"], icon: IconSourceCode,
    run: (e, r) => e.chain().focus().deleteRange(r).toggleCodeBlock().run() },
  { title: "Aufklappbarer Bereich", description: "Inhalt zum Auf- und Zuklappen", keywords: ["details", "toggle", "aufklapper"], icon: IconLayoutBottombarCollapse,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).setDetails().run() },
  { title: "Tabelle", description: "Tabelle 3×3", keywords: ["table"], icon: IconTable,
    run: (e, r) => e.chain().focus().deleteRange(r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
  { title: "Bild", description: "Bild vom Gerät einfügen", keywords: ["image", "foto", "picture"], icon: IconPhoto,
    run: (e, r) => {
      e.chain().focus().deleteRange(r).run();
      window.dispatchEvent(new Event(INSERT_IMAGE_EVENT));
    } },
  { title: "Trennlinie", description: "Waagerechte Linie", keywords: ["hr", "divider", "linie"], icon: IconSeparatorHorizontal,
    run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run() },
  { title: "2 Spalten", description: "Inhalt nebeneinander", keywords: ["columns", "spalten", "layout"], icon: IconColumns2,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertColumns({ layout: "two_equal" }).run() },
  { title: "3 Spalten", description: "Drei Spalten nebeneinander", keywords: ["columns", "spalten", "layout"], icon: IconColumns3,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertColumns({ layout: "three_equal" }).run() },
  { title: "4 Spalten", description: "Vier Spalten nebeneinander", keywords: ["columns", "spalten", "layout"], icon: IconColumns,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertColumns({ layout: "four_equal" }).run() },
  { title: "5 Spalten", description: "Fünf Spalten nebeneinander", keywords: ["columns", "spalten", "layout"], icon: IconColumns,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertColumns({ layout: "five_equal" }).run() },
  { title: "Registerkarten", description: "Inhalt in Reitern", keywords: ["tabs", "reiter", "register"], icon: IconLayoutNavbar,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertTabs().run() },
  { title: "Formel", description: "Mathe-Formel im Text (LaTeX)", keywords: ["math", "mathe", "latex", "katex", "inline"], icon: IconMathFunction,
    run: (e, r) => {
      markMathAutoOpen();
      (e.chain().focus().deleteRange(r) as any).setMathInline().run();
    } },
  { title: "Formelblock", description: "Abgesetzte Mathe-Formel (LaTeX)", keywords: ["math", "mathe", "latex", "katex", "gleichung"], icon: IconMathXDivideY,
    run: (e, r) => {
      markMathAutoOpen();
      (e.chain().focus().deleteRange(r) as any).setMathBlock().run();
    } },
  { title: "Datenbank (Tabelle)", description: "Tabelle mit Spalten-Typen, als Unterseite", keywords: ["database", "datenbank", "base", "tabelle"], icon: IconDatabase,
    run: (e, r) => {
      e.chain().focus().deleteRange(r).run();
      window.dispatchEvent(new CustomEvent(INSERT_BASE_EVENT, { detail: "table" }));
    } },
  { title: "Kanban-Board", description: "Karten in Spalten nach Status", keywords: ["kanban", "board", "datenbank", "aufgaben"], icon: IconLayoutKanban,
    run: (e, r) => {
      e.chain().focus().deleteRange(r).run();
      window.dispatchEvent(new CustomEvent(INSERT_BASE_EVENT, { detail: "kanban" }));
    } },
  { title: "Kalender", description: "Einträge im Monatskalender", keywords: ["kalender", "calendar", "termine", "datenbank"], icon: IconCalendar,
    run: (e, r) => {
      e.chain().focus().deleteRange(r).run();
      window.dispatchEvent(new CustomEvent(INSERT_BASE_EVENT, { detail: "calendar" }));
    } },
  { title: "Stundenplan", description: "Wochenraster Tage × Stunden, jede Woche gleich", keywords: ["stundenplan", "timetable", "schule", "woche", "datenbank"], icon: IconCalendarWeek,
    run: (e, r) => {
      e.chain().focus().deleteRange(r).run();
      window.dispatchEvent(new CustomEvent(INSERT_BASE_EVENT, { detail: "timetable" }));
    } },
  { title: "Dienstplan", description: "Schichten pro Tag, Wochen blättern", keywords: ["dienstplan", "schichtplan", "schicht", "roster", "team", "woche", "datenbank"], icon: IconCalendarUser,
    run: (e, r) => {
      e.chain().focus().deleteRange(r).run();
      window.dispatchEvent(new CustomEvent(INSERT_BASE_EVENT, { detail: "roster" }));
    } },
  { title: "Zeitleiste", description: "Projektplan mit Zeiträumen, Meilensteinen und Abhängigkeiten", keywords: ["zeitleiste", "timeline", "gantt", "projektplan", "projekt", "roadmap", "datenbank"], icon: IconTimeline,
    run: (e, r) => {
      e.chain().focus().deleteRange(r).run();
      window.dispatchEvent(new CustomEvent(INSERT_BASE_EVENT, { detail: "timeline" }));
    } },
  { title: "Lückentext", description: "Text mit Lücken zum Ausfüllen", keywords: ["cloze", "lücke", "lückentext", "übung", "quiz", "test"], icon: IconForms,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertCloze().run() },
  { title: "Single Choice", description: "Frage mit einer richtigen Antwort", keywords: ["single choice", "auswahl", "auswahlfrage", "quiz", "frage", "test", "ankreuzen"], icon: IconCircleDot,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertQuiz({ multiple: false }).run() },
  { title: "Multiple Choice", description: "Frage mit mehreren richtigen Antworten", keywords: ["multiple choice", "mehrfachauswahl", "auswahl", "quiz", "frage", "test", "ankreuzen"], icon: IconSquareCheck,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertQuiz({ multiple: true }).run() },
  { title: "Whiteboard", description: "Zeichenfläche zum Skizzieren", keywords: ["whiteboard", "zeichnen", "zeichenfläche", "skizze", "tafel", "draw", "sketch"], icon: IconChalkboard,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertWhiteboard().run() },
  { title: "Mindmap", description: "Ideen sammeln und ordnen", keywords: ["mindmap", "mind map", "ideen", "brainstorming", "ideensammlung", "gedankenkarte", "cluster", "struktur"], icon: IconAffiliate,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertMindmap().run() },
  { title: "Umfrage", description: "Abstimmen lassen, auf Wunsch anonym", keywords: ["poll", "umfrage", "abstimmung", "abstimmen", "vote", "wahl"], icon: IconChartBar,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertPoll({ kind: "single" }).run() },
  { title: "Sitzplan", description: "Sitzplan zum Ziehen, Anwesenheit und Zufallsgruppen", keywords: ["sitzplan", "anwesenheit", "klassenbuch", "fehlzeiten", "klasse", "sitzordnung"], icon: IconArmchair,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertSeating().run() },
  { title: "Zufallsgruppen", description: "Gruppen auslosen oder zufällige Person ziehen", keywords: ["zufallsgruppen", "gruppen", "zufall", "auslosen", "losen", "teams"], icon: IconDice5,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertSeating({ title: "Gruppen", tab: "groups" }).run() },
  { title: "Terminumfrage", description: "Termin finden: Ja/Vielleicht/Nein", keywords: ["termin", "terminumfrage", "datum", "doodle", "umfrage", "treffen"], icon: IconCalendarStats,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertPoll({ kind: "schedule" }).run() },
  { title: "Freitext-Antwort", description: "Offene Frage mit Feedback und Punkten", keywords: ["freitext", "antwort", "aufsatz", "essay", "offene frage", "aufgabe", "feedback", "punkte"], icon: IconWriting,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertFreetext().run() },
  { title: "Sprachaufnahme", description: "Mündliche Antwort aufnehmen (Abgabe auf dem Server)", keywords: ["sprachaufnahme", "audio", "aufnahme", "mikrofon", "mündlich", "aussprache", "sprechen", "voice", "vokabeln"], icon: IconMicrophone,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertVoiceAnswer().run() },
  { title: "Lernkarten", description: "Karteikarten mit Wiederholung nach Lernstand", keywords: ["flashcards", "lernkarten", "karteikarten", "vokabeln", "karteikasten", "lernen"], icon: IconCards,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertFlashcards().run() },
  { title: "Paare zuordnen", description: "Karten passenden Begriffen zuordnen", keywords: ["zuordnen", "zuordnung", "paare", "matching", "ziehen", "übung", "quiz", "test"], icon: IconPuzzle,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertMatching({ kind: "pairs" }).run() },
  { title: "In Gruppen sortieren", description: "Karten in Gruppen einordnen", keywords: ["gruppen", "kategorien", "sortieren", "einordnen", "zuordnen", "übung", "quiz"], icon: IconLayoutColumns,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertMatching({ kind: "categories" }).run() },
  { title: "Reihenfolge", description: "Karten in die richtige Reihenfolge bringen", keywords: ["reihenfolge", "sortieren", "ordnen", "order", "zeitstrahl", "übung", "quiz"], icon: IconArrowsSort,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertMatching({ kind: "order" }).run() },
  { title: "Funktionen zeichnen", description: "Funktionsplotter mit Reglern und Wertetabelle", keywords: ["funktion", "funktionen", "graph", "plotter", "plot", "mathe", "koordinatensystem", "parabel", "gerade", "geogebra"], icon: IconMathFunction,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertPlot().run() },
  { title: "Lineare Funktion mit Reglern", description: "f(x) = mx + b", keywords: ["linear", "gerade", "steigung", "funktion", "schieberegler"], icon: IconChartLine,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertPlot({ title: "Lineare Funktion", functions: [{ id: Math.random().toString(36).slice(2, 10), expr: "f(x) = m x + b", color: "#1c7ed6" }], params: [{ name: "m", value: 0.5, min: -5, max: 5, step: 0.1 }, { name: "b", value: 1, min: -5, max: 5, step: 0.5 }], settings: { ...DEFAULT_PLOT_SETTINGS, extrema: false, yIntercept: true } }).run() },
  { title: "Parabel (Scheitelpunktform)", description: "f(x) = a(x − d)² + c", keywords: ["parabel", "quadratisch", "scheitelpunkt", "funktion", "schieberegler"], icon: IconMathFunction,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertPlot({ title: "Parabel in Scheitelpunktform", functions: [{ id: Math.random().toString(36).slice(2, 10), expr: "f(x) = a(x - d)^2 + c", color: "#e03131" }], params: [{ name: "a", value: 1, min: -3, max: 3, step: 0.1 }, { name: "d", value: 1, min: -5, max: 5, step: 0.5 }, { name: "c", value: -2, min: -5, max: 5, step: 0.5 }] }).run() },
  { title: "Funktionsterm bestimmen", description: "Aufgabe: Term zum Graphen finden", keywords: ["aufgabe", "funktionsterm", "term", "ablesen", "graph", "funktion", "übung"], icon: IconTarget,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertPlot({ title: "Funktionsterm bestimmen", functions: [{ id: Math.random().toString(36).slice(2, 10), expr: "f(x) = 0,5x - 1", color: "#1c7ed6", task: true }], settings: { ...DEFAULT_PLOT_SETTINGS, roots: false, extrema: false, intersections: false }, task: { ...DEFAULT_PLOT_TASK, prompt: "Lies den Graphen ab und gib den Funktionsterm ein." } }).run() },
  { title: "Geometrie", description: "Punkte, Strecken, Kreise, Vielecke und Winkel konstruieren", keywords: ["geometrie", "geometry", "konstruktion", "konstruieren", "zirkel", "lineal", "strecke", "vieleck", "mathe", "geogebra"], icon: IconTriangle,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertGeometry().run() },
  { title: "Dreieck mit Seiten und Winkeln", description: "Ecken ziehen – Längen und Winkel passen sich an", keywords: ["dreieck", "winkelsumme", "seiten", "winkel", "geometrie"], icon: IconTriangle,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertGeometry(geometryPreset("triangle")).run() },
  { title: "Satz des Thales", description: "Punkt auf dem Halbkreis – immer 90°", keywords: ["thales", "thaleskreis", "halbkreis", "rechter winkel", "geometrie"], icon: IconCircle,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertGeometry(geometryPreset("thales")).run() },
  { title: "Achsenspiegelung", description: "Dreieck und sein Spiegelbild an einer Geraden", keywords: ["spiegelung", "achsenspiegelung", "achsensymmetrie", "spiegeln", "geometrie"], icon: IconFlipVertical,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertGeometry(geometryPreset("reflection")).run() },
  { title: "Python ausführen", description: "Python-Code im Gerät ausführen", keywords: ["python", "code", "ausführen", "programmieren", "informatik", "run", "skript", "programm"], icon: IconBrandPython,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertCodeRun({ language: "python" }).run() },
  { title: "JavaScript ausführen", description: "JavaScript-Code ausführen", keywords: ["javascript", "js", "code", "ausführen", "programmieren", "informatik", "run", "skript"], icon: IconBrandJavascript,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertCodeRun({ language: "javascript" }).run() },
  { title: "HTML-Seite mit Vorschau", description: "HTML, CSS und JavaScript mit Live-Vorschau", keywords: ["html", "css", "webseite", "website", "vorschau", "informatik"], icon: IconBrandHtml5,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertCodeRun({ language: "html" }).run() },
  { title: "Blockprogrammierung", description: "Programmieren mit Blöcken wie in Scratch", keywords: ["blöcke", "blocks", "scratch", "blockly", "programmieren", "figur"], icon: IconPuzzle,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertCodeRun({ language: "blocks" }).run() },
  { title: "C ausführen", description: "C-Code übersetzen und ausführen (lädt den Compiler aus dem Netz)", keywords: ["c", "code", "compiler", "programmieren", "informatik"], icon: IconLetterC,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertCodeRun({ language: "c" }).run() },
  { title: "C++ ausführen", description: "C++-Code übersetzen und ausführen (lädt den Compiler aus dem Netz)", keywords: ["c++", "cpp", "code", "compiler", "programmieren"], icon: IconBrandCpp,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertCodeRun({ language: "cpp" }).run() },
  { title: "Rust ausführen", description: "Rust-Code ausführen (experimentell, lädt ca. 55 MB)", keywords: ["rust", "code", "programmieren", "informatik"], icon: IconBrandRust,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertCodeRun({ language: "rust" }).run() },
  { title: "Rechenaufgaben", description: "Aufgaben mit Zufallszahlen, automatisch geprüft", keywords: ["rechenaufgaben", "rechnen", "zufallszahlen", "zufall", "mathe", "aufgabe", "übung", "kopfrechnen"], icon: IconCalculator,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertMathTask().run() },
  { title: "Feste Rechenaufgaben", description: "Für alle gleiche Aufgaben, z. B. 24 · 15", keywords: ["rechenaufgaben", "feste aufgaben", "vorgegeben", "rechnen", "mathe", "aufgabe"], icon: IconCalculator,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertMathTask(mathTaskPreset("fixed")).run() },
  { title: "Kopfrechnen: Plus und Minus", description: "Zweistellige Aufgaben mit Zufallszahlen", keywords: ["kopfrechnen", "plus", "minus", "addition", "subtraktion", "rechenaufgaben"], icon: IconMathSymbols,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertMathTask(mathTaskPreset("addsub")).run() },
  { title: "Einmaleins", description: "Zehn Malaufgaben, neue Zahlen auf Knopfdruck", keywords: ["einmaleins", "1x1", "mal", "multiplikation", "rechenaufgaben"], icon: IconCalculator,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertMathTask(mathTaskPreset("times")).run() },
  { title: "Teilen ohne Rest", description: "Divisionsaufgaben, die immer aufgehen", keywords: ["teilen", "division", "geteilt", "rechenaufgaben"], icon: IconCalculator,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertMathTask(mathTaskPreset("division")).run() },
  { title: "Prozentrechnung", description: "Prozentwerte mit Zufallszahlen", keywords: ["prozent", "prozentrechnung", "rechenaufgaben"], icon: IconPercentage,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertMathTask(mathTaskPreset("percent")).run() },
  { title: "Satz des Pythagoras", description: "Hypotenuse mit Zufallsseiten berechnen", keywords: ["pythagoras", "hypotenuse", "dreieck", "rechenaufgaben"], icon: IconTriangle,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertMathTask(mathTaskPreset("pythagoras")).run() },
  { title: "Reaktionsgleichung", description: "Gleichungen mit Atombilanz und automatischem Ausgleichen", keywords: ["reaktionsgleichung", "chemie", "gleichung", "ausgleichen", "koeffizienten", "reaktion"], icon: IconFlask,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertChemEq().run() },
  { title: "Molekül", description: "Strukturformel mit Summenformel und molarer Masse", keywords: ["molekül", "strukturformel", "skelettformel", "smiles", "chemie", "summenformel"], icon: IconAtom2,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertMolecule().run() },
  { title: "Physik-Formel", description: "Formelrechner mit Einheiten, z. B. F = m · a", keywords: ["physik", "formel", "rechner", "einheiten", "formelrechner"], icon: IconRulerMeasure,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertPhysCalc().run() },
  { title: "Einheiten umrechnen", description: "km/h, kWh, °C, g/cm³ … auch als Aufgabe", keywords: ["einheiten", "umrechnen", "umrechnung", "einheitenrechner", "physik"], icon: IconArrowsExchange,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertPhysCalc({ kind: "convert" }).run() },
  { title: "Schaltungssimulator", description: "Stromkreise mit Quellen, Widerständen, Lampen, Messgeräten und Logik", keywords: ["schaltung", "stromkreis", "elektro", "widerstand", "ohm", "reihenschaltung", "parallelschaltung", "falstad", "lernfeld"], icon: IconCircuitResistor,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertCircuit().run() },
  { title: "Logikschaltung", description: "Logikgatter, 74xx-Bausteine und Wahrheitstabellen", keywords: ["logik", "gatter", "und", "oder", "nand", "wahrheitstabelle", "7408", "7432", "digital"], icon: IconCpu,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertCircuit({ example: "and" }).run() },
  { title: "Netzwerk-Simulator", description: "PCs, Switches und Router verbinden, IP-Adressen einstellen, ping und tracert", keywords: ["netzwerk", "netz", "lernfeld 5", "lf5", "ip", "subnetz", "subnetting", "router", "switch", "ping", "dhcp", "dns", "vlan", "ipv6"], icon: IconTopologyStar3,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertNetwork().run() },
  { title: "Periodensystem", description: "Interaktives Periodensystem mit Details", keywords: ["periodensystem", "elemente", "chemie", "pse", "atom"], icon: IconTable,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertPeriodic().run() },
  { title: "Timer", description: "Countdown für Arbeitsphasen", keywords: ["timer", "countdown", "stoppuhr", "uhr", "zeit", "arbeitsphase"], icon: IconHourglassHigh,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertTimer({ mode: "duration" }).run() },
  { title: "Countdown bis Termin", description: "Zählt bis zu einem Datum herunter", keywords: ["countdown", "termin", "datum", "frist", "abgabe", "deadline", "timer"], icon: IconCalendarTime,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertTimer({ mode: "until" }).run() },
  { title: "Minecraft-Server-Status", description: "Zeigt live, ob ein Minecraft-Server läuft und wer spielt", keywords: ["minecraft", "server", "status", "spieler", "online", "mc", "bedrock", "java", "motd"], icon: IconBrandMinecraft,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertMinecraftStatus().run() },
  { title: "Status", description: "Farbiges Status-Label", keywords: ["status", "label", "badge"], icon: IconStatusChange,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).setStatus().run() },
  { title: "Datum", description: "Datum einfügen", keywords: ["date", "datum", "heute", "kalender"], icon: IconCalendarEvent,
    run: (e, r) => (e.chain().focus().deleteRange(r) as any).insertDate().run() },
];

export function filterSlashItems(query: string): SlashItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return SLASH_ITEMS;
  return SLASH_ITEMS.filter(
    (i) => i.title.toLowerCase().includes(q) || i.keywords.some((k) => k.startsWith(q)),
  );
}

interface ListHandle {
  onKeyDown: (e: KeyboardEvent) => boolean;
}

const SlashList = forwardRef<ListHandle, SuggestionProps<SlashItem>>(function SlashList(props, ref) {
  const [index, setIndex] = useState(0);
  const viewport = useRef<HTMLDivElement>(null);
  useEffect(() => setIndex(0), [props.items]);
  useEffect(() => {
    viewport.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const pick = (i: number) => {
    const item = props.items[i];
    if (item) props.command(item);
  };

  useImperativeHandle(ref, () => ({
    onKeyDown: (e) => {
      const n = props.items.length;
      if (!n) return false;
      if (e.key === "ArrowDown") return setIndex((index + 1) % n), true;
      if (e.key === "ArrowUp") return setIndex((index + n - 1) % n), true;
      if (e.key === "Enter" || e.key === "Tab") return pick(index), true;
      return false;
    },
  }));

  if (!props.items.length) {
    return (
      <Paper shadow="md" p="xs" withBorder w={300}>
        <Text size="sm" c="dimmed">Nichts gefunden</Text>
      </Paper>
    );
  }
  return (
    <Paper shadow="md" p={4} withBorder w={300} className="lt4-slash-menu">
      <ScrollArea.Autosize mah={320} viewportRef={viewport} type="auto">
        {props.items.map((item, i) => (
          <UnstyledButton
            key={item.title}
            data-index={i}
            data-active={i === index || undefined}
            className="lt4-slash-item"
            onMouseEnter={() => setIndex(i)}
            onMouseDown={(e) => {
              e.preventDefault();
              pick(i);
            }}
          >
            <Group gap="sm" wrap="nowrap">
              <ThemeIcon variant="default" size={36} radius="md">
                <item.icon size={18} />
              </ThemeIcon>
              <div>
                <Text size="sm" fw={500}>{item.title}</Text>
                <Text size="xs" c="dimmed">{item.description}</Text>
              </div>
            </Group>
          </UnstyledButton>
        ))}
      </ScrollArea.Autosize>
    </Paper>
  );
});

function place(el: HTMLElement, rect: DOMRect | null | undefined) {
  if (!rect) return;
  const h = el.offsetHeight || 340;
  const below = rect.bottom + 6;
  const top = below + h > window.innerHeight && rect.top - h - 6 > 0 ? rect.top - h - 6 : below;
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - 308));
  el.style.top = `${top}px`;
  el.style.left = `${left}px`;
}

export const SlashCommand = Extension.create({
  name: "slashCommand",
  addProseMirrorPlugins() {
    return [
      Suggestion<SlashItem>({
        editor: this.editor,
        pluginKey: new PluginKey("lt4-slash"),
        char: "/",
        startOfLine: false,
        allow: ({ state, range }) => state.doc.resolve(range.from).parent.type.name !== "codeBlock",
        items: ({ query }) => filterSlashItems(query),
        command: ({ editor, range, props }) => props.run(editor, range),
        render: () => {
          let renderer: ReactRenderer<ListHandle, SuggestionProps<SlashItem>> | null = null;
          let box: HTMLDivElement | null = null;
          return {
            onStart: (props) => {
              renderer = new ReactRenderer(SlashList, { props, editor: props.editor });
              box = document.createElement("div");
              box.style.position = "fixed";
              box.style.zIndex = "300";
              box.appendChild(renderer.element);
              document.body.appendChild(box);
              requestAnimationFrame(() => box && place(box, props.clientRect?.()));
            },
            onUpdate: (props) => {
              renderer?.updateProps(props);
              if (box) place(box, props.clientRect?.());
            },
            onKeyDown: ({ event }) => {
              if (event.key === "Escape") {
                box?.remove();
                return true;
              }
              return renderer?.ref?.onKeyDown(event) ?? false;
            },
            onExit: () => {
              box?.remove();
              renderer?.destroy();
              box = null;
              renderer = null;
            },
          };
        },
      }),
    ];
  },
});
