import { getEditorUploadTarget } from "@/features/editor/utils/upload-target";
import {
  IconBlockquote,
  IconCaretRightFilled,
  IconCheckbox,
  IconUserCheck,
  IconCode,
  IconBrandPython,
  IconBrandJavascript,
  IconBrandHtml5,
  IconLetterC,
  IconBrandCpp,
  IconBrandRust,
  IconH1,
  IconH2,
  IconH3,
  IconInfoCircle,
  IconForms,
  IconChalkboard,
  IconAffiliate,
  IconCircleDot,
  IconSquareCheck,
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
  IconBrandMinecraft,
  IconTriangle,
  IconCircle,
  IconFlipVertical,
  IconChartLine,
  IconTarget,
  IconCalendarTime,
  IconLayoutKanban,
  IconLayoutNavbar,
  IconList,
  IconListNumbers,
  IconMath,
  IconMathFunction,
  IconCalculator,
  IconFlask,
  IconScale,
  IconAtom2,
  IconRulerMeasure,
  IconCircuitResistor,
  IconCpu,
  IconTopologyStar3,
  IconArrowsExchange,
  IconMathXDivideY2,
  IconPercentage,
  IconMathSymbols,
  IconMovie,
  IconMusic,
  IconPaperclip,
  IconFileTypePdf,
  IconPhoto,
  IconTable,
  IconTypography,
  IconCursorText,
  IconMenu4,
  IconPageBreak,
  IconCalendar,
  IconCalendarMonth,
  IconCalendarWeek,
  IconCalendarUser,
  IconTimeline,
  IconClock,
  IconClockHour3,
  IconAppWindow,
  IconSitemap,
  IconColumns3,
  IconColumns2,
  IconTag,
  IconTags,
  IconVariable,
  IconMoodSmile,
  IconRotate2,
  IconSuperscript,
  IconSparkles,
} from "@tabler/icons-react";
import {
  CommandProps,
  SlashMenuGroupedItemsType,
} from "@/features/editor/components/slash-menu/types";
import { DEFAULT_PLOT_SETTINGS, DEFAULT_PLOT_TASK, defaultChemEqItem, geometryPreset, mathTaskPreset } from "@docmost/editor-ext";
import type { Editor } from "@tiptap/core";
import { uploadImageAction } from "@/features/editor/components/image/upload-image-action.tsx";
import { uploadVideoAction } from "@/features/editor/components/video/upload-video-action.tsx";
import { uploadAudioAction } from "@/features/editor/components/audio/upload-audio-action.tsx";
import { uploadAttachmentAction } from "@/features/editor/components/attachment/upload-attachment-action.tsx";
import { uploadPdfAction } from "@/features/editor/components/pdf/upload-pdf-action.tsx";
import IconExcalidraw from "@/components/icons/icon-excalidraw";
import IconMermaid from "@/components/icons/icon-mermaid";
import IconDrawio from "@/components/icons/icon-drawio";
import { IconColumns4 } from "@/components/icons/icon-columns-4";
import { IconColumns5 } from "@/components/icons/icon-columns-5";
import i18n from "@/i18n.ts";
import { isBetaBaseForms } from "@/lib/config.ts";
import {
  AirtableIcon,
  FigmaIcon,
  FramerIcon,
  GoogleDriveIcon,
  LoomIcon,
  Microsoft365Icon,
  MiroIcon,
  TypeformIcon,
  VimeoIcon,
  YoutubeIcon,
} from "@/components/icons";
import { insertBaseEmbedBlock } from "@/features/editor/components/base-embed/insert-base-embed";
import { notifications } from "@mantine/notifications";
import { isIntegrationInstalled } from "@/features/integration/utils/installed-integrations";
import { requestMicrosoftPicker } from "@/features/microsoft/atoms/microsoft-atoms";
import { isCloud } from "@/lib/config";
import { isAiAssistantEnabled, openAiMenu } from "@/lt4/ai/ai-open";

const CommandGroups: SlashMenuGroupedItemsType = {
  basic: [
    {
      title: "AI assistant",
      description: "Write, summarize or translate with AI",
      searchTerms: ["ai", "ki", "claude", "chatgpt", "gemini", "assistant", "write"],
      icon: IconSparkles,
      disable: () => !isAiAssistantEnabled(),
      command: ({ editor, range }: CommandProps) => {
        editor.chain().focus().deleteRange(range).run();
        openAiMenu();
      },
    },
    {
      title: "Text",
      description: "Just start typing with plain text.",
      searchTerms: ["p", "paragraph"],
      icon: IconTypography,
      command: ({ editor, range }: CommandProps) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .toggleNode("paragraph", "paragraph")
          .run();
      },
    },
    {
      title: "Placeholder text",
      description: "Show an instruction until someone types here.",
      searchTerms: ["placeholder", "instruction", "hint"],
      icon: IconCursorText,
      disable: (editor) => !editor.can().editTemplatePlaceholder?.(),
      command: ({ editor, range }) => {
        editor.chain().deleteRange(range).editTemplatePlaceholder().run();
      },
    },
    {
      title: "Variable",
      description: "Fill in a named field when using this template.",
      searchTerms: ["variable", "field", "prefill"],
      icon: IconVariable,
      disable: (editor) => !editor.can().insertTemplateVariable?.(),
      command: ({ editor, range }) => {
        editor.chain().deleteRange(range).insertTemplateVariable().run();
      },
    },
    {
      title: "To-do list",
      description: "Track tasks with a to-do list.",
      searchTerms: ["todo", "task", "list", "check", "checkbox"],
      icon: IconCheckbox,
      command: ({ editor, range }: CommandProps) => {
        editor.chain().focus().deleteRange(range).toggleTaskList().run();
      },
    },
    {
      // LT4: Checkbox mit zugewiesener Person (erscheint unter "Meine Aufgaben")
      title: "Assign task",
      description: "To-do for a person, with an optional due date.",
      searchTerms: ["aufgabe", "task", "assign", "zuweisen", "todo", "due", "fällig"],
      icon: IconUserCheck,
      command: ({ editor, range }: CommandProps) => {
        const chain = editor.chain().focus().deleteRange(range);
        if (!editor.isActive("taskItem")) chain.toggleTaskList();
        chain.run();
        const { $from } = editor.state.selection;
        const before = $from.parent.textBetween(0, $from.parentOffset, undefined, " ");
        editor.chain().focus().insertContent(before && !before.endsWith(" ") ? " @" : "@").run();
      },
    },
    {
      title: "Heading 1",
      description: "Big section heading.",
      searchTerms: ["title", "big", "large"],
      icon: IconH1,
      command: ({ editor, range }: CommandProps) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setNode("heading", { level: 1 })
          .run();
      },
    },
    {
      title: "Heading 2",
      description: "Medium section heading.",
      searchTerms: ["subtitle", "medium"],
      icon: IconH2,
      command: ({ editor, range }: CommandProps) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setNode("heading", { level: 2 })
          .run();
      },
    },
    {
      title: "Heading 3",
      description: "Small section heading.",
      searchTerms: ["subtitle", "small"],
      icon: IconH3,
      command: ({ editor, range }: CommandProps) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setNode("heading", { level: 3 })
          .run();
      },
    },
    {
      title: "Bullet list",
      description: "Create a simple bullet list.",
      searchTerms: ["unordered", "point", "list"],
      icon: IconList,
      command: ({ editor, range }: CommandProps) => {
        editor.chain().focus().deleteRange(range).toggleBulletList().run();
      },
    },
    {
      title: "Numbered list",
      description: "Create a list with numbering.",
      searchTerms: ["numbered", "ordered", "list", "ol"],
      icon: IconListNumbers,
      command: ({ editor, range }: CommandProps) => {
        editor.chain().focus().deleteRange(range).toggleOrderedList().run();
      },
    },
    {
      title: "Quote",
      description: "Create block quote.",
      searchTerms: ["blockquote", "quotes"],
      icon: IconBlockquote,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).toggleBlockquote().run(),
    },
    {
      title: "Code",
      description: "Insert code snippet.",
      searchTerms: ["codeblock"],
      icon: IconCode,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).toggleCodeBlock().run(),
    },
    {
      title: "Divider",
      description: "Insert horizontal rule divider",
      searchTerms: ["horizontal rule", "hr"],
      icon: IconMenu4,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
    },
    {
      // LT4: Lückentext mit Wortliste, Prüfen und gespeicherten Antworten
      title: "Cloze text",
      description: "Text with gaps to fill in, e.g. for exercises.",
      searchTerms: ["lückentext", "lücke", "cloze", "gap", "fill", "quiz", "übung", "test", "aufgabe"],
      icon: IconForms,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertCloze().run(),
    },
    {
      // LT4: Auswahlfragen (Single/Multiple Choice)
      title: "Single choice",
      description: "Question with one correct answer to tick.",
      searchTerms: ["single choice", "auswahl", "auswahlfrage", "quiz", "frage", "test", "einfachauswahl", "radio", "ankreuzen"],
      icon: IconCircleDot,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertQuiz({ multiple: false }).run(),
    },
    {
      title: "Multiple choice",
      description: "Question with several correct answers to tick.",
      searchTerms: ["multiple choice", "mehrfachauswahl", "auswahl", "auswahlfrage", "quiz", "frage", "test", "checkbox", "ankreuzen"],
      icon: IconSquareCheck,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertQuiz({ multiple: true }).run(),
    },
    {
      // LT4: Umfragen und Abstimmungen
      title: "Poll",
      description: "Let people vote, live results, optionally anonymous.",
      searchTerms: ["poll", "umfrage", "abstimmung", "abstimmen", "vote", "voting", "wahl", "meinung", "survey"],
      icon: IconChartBar,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertPoll({ kind: "single" }).run(),
    },
    {
      // LT4: Sitzplan & Anwesenheit
      title: "Seating plan",
      description: "Seating plan to drag, attendance list and random groups.",
      searchTerms: ["sitzplan", "seating", "anwesenheit", "attendance", "klassenbuch", "fehlzeiten", "klasse", "sitzordnung", "anwesenheitsliste"],
      icon: IconArmchair,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertSeating().run(),
    },
    {
      title: "Random groups",
      description: "Split people into random groups or draw a random person.",
      searchTerms: ["zufallsgruppen", "gruppen", "gruppeneinteilung", "zufall", "random", "groups", "auslosen", "losen", "teams"],
      icon: IconDice5,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertSeating({ title: "Gruppen", tab: "groups" }).run(),
    },
    {
      title: "Date poll",
      description: "Find a date: yes, maybe or no for each date.",
      searchTerms: ["termin", "terminumfrage", "terminfindung", "datum", "doodle", "date poll", "schedule", "umfrage", "treffen"],
      icon: IconCalendarStats,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertPoll({ kind: "schedule" }).run(),
    },
    {
      // LT4: Freitext-Antwort mit Feedback und Punkten
      title: "Free text answer",
      description: "Open question, graded with feedback and points.",
      searchTerms: ["freitext", "free text", "antwort", "aufsatz", "essay", "offene frage", "aufgabe", "abgabe", "feedback", "bewertung", "punkte", "test"],
      icon: IconWriting,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertFreetext().run(),
    },
    {
      // LT4: Sprachaufnahme (mündliche Antwort mit Feedback und Punkten)
      title: "Voice recording",
      description: "Learners record a spoken answer, you listen and grade.",
      searchTerms: ["sprachaufnahme", "audio", "aufnahme", "mikrofon", "mündlich", "aussprache", "sprechen", "vorlesen", "voice", "recording", "speaking", "pronunciation", "sprache", "vokabeln"],
      icon: IconMicrophone,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertVoiceAnswer().run(),
    },
    {
      // LT4: Lernkarten (Karteikarten mit Wiederholung)
      title: "Flashcards",
      description: "Cards to learn with repetition by progress.",
      searchTerms: ["flashcards", "lernkarten", "karteikarten", "vokabeln", "karteikasten", "leitner", "lernen", "cards", "wiederholung"],
      icon: IconCards,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertFlashcards().run(),
    },
    {
      // LT4: Zuordnungs- und Reihenfolge-Aufgaben
      title: "Match pairs",
      description: "Drag cards to the matching terms.",
      searchTerms: ["zuordnen", "zuordnung", "paare", "matching", "drag", "drop", "ziehen", "übung", "quiz", "test"],
      icon: IconPuzzle,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertMatching({ kind: "pairs" }).run(),
    },
    {
      title: "Sort into groups",
      description: "Drag cards into the right groups.",
      searchTerms: ["gruppen", "kategorien", "sortieren", "zuordnen", "einordnen", "categories", "drag", "drop", "übung", "quiz"],
      icon: IconLayoutColumns,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertMatching({ kind: "categories" }).run(),
    },
    {
      title: "Put in order",
      description: "Drag cards into the correct order.",
      searchTerms: ["reihenfolge", "sortieren", "ordnen", "order", "sequence", "drag", "drop", "übung", "quiz", "zeitstrahl"],
      icon: IconArrowsSort,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertMatching({ kind: "order" }).run(),
    },
    {
      // LT4: Timer für Arbeitsphasen und Countdown bis Termin
      title: "Timer",
      description: "Countdown for work phases that everyone sees live.",
      searchTerms: ["timer", "countdown", "stoppuhr", "uhr", "zeit", "arbeitsphase", "wecker", "clock"],
      icon: IconHourglassHigh,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertTimer({ mode: "duration" }).run(),
    },
    {
      // LT4: Minecraft-Server-Status (online, Spieler, MOTD, Version)
      title: "Minecraft server status",
      description: "Shows live whether a Minecraft server is online and who is playing.",
      searchTerms: ["minecraft", "server", "status", "spieler", "online", "mc", "bedrock", "java", "motd", "ping"],
      icon: IconBrandMinecraft,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertMinecraftStatus().run(),
    },
    {
      // LT4: Ausführbarer Code-Block (Python per Pyodide im Browser)
      title: "Run Python code",
      description: "Python code that readers can run and change in the browser.",
      searchTerms: ["python", "code", "ausführen", "programmieren", "informatik", "run", "pyodide", "script", "skript", "programm", "coding"],
      icon: IconBrandPython,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertCodeRun({ language: "python" }).run(),
    },
    {
      title: "Run JavaScript code",
      description: "JavaScript code that readers can run and change in the browser.",
      searchTerms: ["javascript", "js", "code", "ausführen", "programmieren", "informatik", "run", "script", "skript", "programm", "coding"],
      icon: IconBrandJavascript,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertCodeRun({ language: "javascript" }).run(),
    },
    {
      // LT4 v1.30.0: weitere Sprachen im Code-Block (alles im Browser)
      title: "HTML page with preview",
      description: "HTML, CSS and JavaScript with a live preview of the page.",
      searchTerms: ["html", "css", "webseite", "website", "web", "vorschau", "preview", "informatik", "seite", "code"],
      icon: IconBrandHtml5,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertCodeRun({ language: "html" }).run(),
    },
    {
      title: "Block programming",
      description: "Program with blocks like in Scratch, with a sprite that moves and draws.",
      searchTerms: ["blöcke", "blocks", "scratch", "blockly", "blockprogrammierung", "programmieren", "figur", "zeichnen", "grundschule", "informatik"],
      icon: IconPuzzle,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertCodeRun({ language: "blocks" }).run(),
    },
    {
      title: "Run C code",
      description: "C code that is compiled and run in the browser.",
      searchTerms: ["c", "code", "ausführen", "programmieren", "informatik", "compiler", "clang", "run"],
      icon: IconLetterC,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertCodeRun({ language: "c" }).run(),
    },
    {
      title: "Run C++ code",
      description: "C++ code that is compiled and run in the browser.",
      searchTerms: ["c++", "cpp", "code", "ausführen", "programmieren", "informatik", "compiler", "clang", "run"],
      icon: IconBrandCpp,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertCodeRun({ language: "cpp" }).run(),
    },
    {
      title: "Run Rust code",
      description: "Rust code that runs in the browser (experimental, slower).",
      searchTerms: ["rust", "code", "ausführen", "programmieren", "informatik", "run", "miri"],
      icon: IconBrandRust,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertCodeRun({ language: "rust" }).run(),
    },
    {
      // LT4: Funktionen zeichnen (wie ein Funktionsplotter)
      title: "Function graph",
      description: "Plot functions with sliders, special points and a value table.",
      searchTerms: ["funktion", "funktionen", "graph", "plotter", "plot", "zeichnen", "mathe", "koordinatensystem", "parabel", "gerade", "linear", "quadratisch", "function", "geogebra"],
      icon: IconMathFunction,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertPlot().run(),
    },
    {
      title: "Linear function with sliders",
      description: "f(x) = mx + b with sliders for slope and y-intercept.",
      searchTerms: ["linear", "gerade", "steigung", "achsenabschnitt", "mx+b", "funktion", "schieberegler", "slope"],
      icon: IconChartLine,
      command: ({ editor, range }: CommandProps) =>
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertPlot({
            title: "Lineare Funktion",
            functions: [{ id: Math.random().toString(36).slice(2, 10), expr: "f(x) = m x + b", color: "#1c7ed6" }],
            params: [
              { name: "m", value: 0.5, min: -5, max: 5, step: 0.1 },
              { name: "b", value: 1, min: -5, max: 5, step: 0.5 },
            ],
            settings: { ...DEFAULT_PLOT_SETTINGS, extrema: false, yIntercept: true },
          })
          .run(),
    },
    {
      title: "Parabola (vertex form)",
      description: "f(x) = a(x − d)² + c with sliders.",
      searchTerms: ["parabel", "quadratisch", "scheitelpunkt", "scheitelpunktform", "quadratic", "parabola", "funktion", "schieberegler"],
      icon: IconMathFunction,
      command: ({ editor, range }: CommandProps) =>
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertPlot({
            title: "Parabel in Scheitelpunktform",
            functions: [{ id: Math.random().toString(36).slice(2, 10), expr: "f(x) = a(x - d)^2 + c", color: "#e03131" }],
            params: [
              { name: "a", value: 1, min: -3, max: 3, step: 0.1 },
              { name: "d", value: 1, min: -5, max: 5, step: 0.5 },
              { name: "c", value: -2, min: -5, max: 5, step: 0.5 },
            ],
          })
          .run(),
    },
    {
      title: "Find the function term",
      description: "Task: readers see a graph and enter the matching term.",
      searchTerms: ["aufgabe", "funktionsterm", "term", "ablesen", "graph", "funktion", "bestimmen", "test", "übung", "task"],
      icon: IconTarget,
      command: ({ editor, range }: CommandProps) =>
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertPlot({
            title: "Funktionsterm bestimmen",
            functions: [{ id: Math.random().toString(36).slice(2, 10), expr: "f(x) = 0,5x - 1", color: "#1c7ed6", task: true }],
            settings: { ...DEFAULT_PLOT_SETTINGS, roots: false, extrema: false, intersections: false },
            task: { ...DEFAULT_PLOT_TASK, prompt: "Lies den Graphen ab und gib den Funktionsterm ein." },
          })
          .run(),
    },
    {
      // LT4: Geometrie (Konstruktionen wie mit Zirkel und Lineal)
      title: "Geometry",
      description: "Construct points, segments, circles, polygons and angles.",
      searchTerms: ["geometrie", "geometry", "konstruktion", "konstruieren", "zirkel", "lineal", "strecke", "vieleck", "mathe", "geogebra"],
      icon: IconTriangle,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertGeometry().run(),
    },
    {
      title: "Triangle with sides and angles",
      description: "Drag the corners – side lengths and angles update.",
      searchTerms: ["dreieck", "triangle", "winkelsumme", "seiten", "winkel", "geometrie"],
      icon: IconTriangle,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertGeometry(geometryPreset("triangle")).run(),
    },
    {
      title: "Thales' theorem",
      description: "Point on a semicircle – the angle is always 90°.",
      searchTerms: ["thales", "thaleskreis", "halbkreis", "rechter winkel", "geometrie"],
      icon: IconCircle,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertGeometry(geometryPreset("thales")).run(),
    },
    {
      title: "Line reflection",
      description: "A triangle and its mirror image in a line.",
      searchTerms: ["spiegelung", "achsenspiegelung", "achsensymmetrie", "spiegeln", "reflection", "geometrie"],
      icon: IconFlipVertical,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertGeometry(geometryPreset("reflection")).run(),
    },
    {
      // LT4: Rechenaufgaben mit Zufallszahlen (jede Person eigene Zahlen)
      title: "Calculation tasks",
      description: "Tasks with random numbers: everyone gets their own numbers, checked automatically.",
      searchTerms: ["rechenaufgaben", "rechnen", "zufallszahlen", "zufall", "mathe", "aufgabe", "übung", "kopfrechnen", "arithmetic", "random", "calculation", "test"],
      icon: IconCalculator,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertMathTask().run(),
    },
    {
      title: "Fixed calculation tasks",
      description: "Same tasks for everyone, e.g. 24 · 15. Checked automatically.",
      searchTerms: ["rechenaufgaben", "feste aufgaben", "vorgegeben", "rechnen", "mathe", "aufgabe", "übung", "arithmetic"],
      icon: IconListNumbers,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertMathTask(mathTaskPreset("fixed") as any).run(),
    },
    {
      title: "Mental arithmetic: plus and minus",
      description: "Two-digit addition and subtraction with random numbers.",
      searchTerms: ["kopfrechnen", "plus", "minus", "addition", "subtraktion", "rechenaufgaben", "zufallszahlen"],
      icon: IconMathSymbols,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertMathTask(mathTaskPreset("addsub") as any).run(),
    },
    {
      title: "Multiplication tables",
      description: "Ten multiplication tasks, new numbers on request.",
      searchTerms: ["einmaleins", "1x1", "malnehmen", "multiplikation", "mal", "rechenaufgaben", "zufallszahlen"],
      icon: IconCalculator,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertMathTask(mathTaskPreset("times") as any).run(),
    },
    {
      title: "Division without remainder",
      description: "Division tasks that always work out.",
      searchTerms: ["teilen", "division", "geteilt", "ohne rest", "rechenaufgaben", "zufallszahlen"],
      icon: IconMathXDivideY2,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertMathTask(mathTaskPreset("division") as any).run(),
    },
    {
      title: "Percentages",
      description: "Calculate percentages of random amounts.",
      searchTerms: ["prozent", "prozentrechnung", "prozentwert", "percent", "rechenaufgaben", "zufallszahlen"],
      icon: IconPercentage,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertMathTask(mathTaskPreset("percent") as any).run(),
    },
    {
      title: "Pythagorean theorem",
      description: "Calculate the hypotenuse with random side lengths.",
      searchTerms: ["pythagoras", "hypotenuse", "dreieck", "geometrie", "rechenaufgaben", "zufallszahlen"],
      icon: IconTriangle,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertMathTask(mathTaskPreset("pythagoras") as any).run(),
    },
    {
      // LT4: Chemie und Physik (v1.28.0)
      title: "Chemical equation",
      description: "Reaction equations with atom balance, auto-balancing and coefficient tasks.",
      searchTerms: ["reaktionsgleichung", "chemie", "gleichung", "ausgleichen", "koeffizienten", "stöchiometrie", "reaktion", "chemistry", "equation"],
      icon: IconFlask,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertChemEq().run(),
    },
    {
      title: "Balance equations task",
      description: "Readers fill in the coefficients of reaction equations.",
      searchTerms: ["reaktionsgleichung", "ausgleichen", "koeffizienten", "chemie", "aufgabe", "übung", "test"],
      icon: IconScale,
      command: ({ editor, range }: CommandProps) =>
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertChemEq({
            title: "Reaktionsgleichungen ausgleichen",
            prompt: "Trage die fehlenden Koeffizienten ein. Leere Felder zählen als 1.",
            equations: [
              { ...defaultChemEqItem("2 H2 + O2 -> 2 H2O", true), label: "Knallgasreaktion" },
              { ...defaultChemEqItem("CH4 + 2 O2 -> CO2 + 2 H2O", true), label: "Verbrennung von Methan" },
              { ...defaultChemEqItem("4 Fe + 3 O2 -> 2 Fe2O3", true), label: "Rosten von Eisen" },
            ],
          })
          .run(),
    },
    {
      title: "Molecule",
      description: "Structural formula from a name or SMILES, with molecular formula and molar mass.",
      searchTerms: ["molekül", "strukturformel", "skelettformel", "smiles", "chemie", "organisch", "summenformel", "molecule", "structure"],
      icon: IconAtom2,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertMolecule().run(),
    },
    {
      title: "Physics formula",
      description: "Formula calculator with units, e.g. F = m · a. Any quantity can be sought.",
      searchTerms: ["physik", "formel", "rechner", "einheiten", "größen", "formelrechner", "physics", "formula", "units"],
      icon: IconRulerMeasure,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertPhysCalc().run(),
    },
    {
      title: "Unit converter",
      description: "Convert units like km/h, kWh, °C, g/cm³, also as a task.",
      searchTerms: ["einheiten", "umrechnen", "umrechnung", "einheitenrechner", "physik", "units", "convert"],
      icon: IconArrowsExchange,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertPhysCalc({ kind: "convert" }).run(),
    },
    {
      title: "Circuit simulator",
      description: "Build circuits with sources, resistors, lamps, meters and logic gates, with animated current.",
      searchTerms: ["schaltung", "stromkreis", "elektro", "elektrotechnik", "widerstand", "ohm", "reihenschaltung", "parallelschaltung", "logik", "gatter", "falstad", "circuit", "simulator", "lernfeld"],
      icon: IconCircuitResistor,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertCircuit().run(),
    },
    {
      title: "Logic circuit",
      description: "Logic gates, 74xx chips and own chips with truth tables.",
      searchTerms: ["logik", "gatter", "und", "oder", "nand", "wahrheitstabelle", "7408", "7432", "ic", "digital", "logic", "gate"],
      icon: IconCpu,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertCircuit({ example: "and" }).run(),
    },
    {
      title: "Network simulator",
      description: "Connect PCs, switches and routers, set IP addresses and test with ping and traceroute.",
      searchTerms: ["netzwerk", "netz", "lernfeld 5", "lf5", "ip", "ipv4", "ipv6", "subnetz", "subnetting", "router", "switch", "ping", "dhcp", "dns", "vlan", "network", "simulator", "packet", "tracer"],
      icon: IconTopologyStar3,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertNetwork().run(),
    },
    {
      title: "Periodic table",
      description: "Interactive periodic table with details, electron configuration and highlighting.",
      searchTerms: ["periodensystem", "elemente", "chemie", "pse", "atom", "elektronenkonfiguration", "periodic", "elements"],
      icon: IconTable,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertPeriodic().run(),
    },
    {
      title: "Countdown to date",
      description: "Counts down to a date, e.g. a deadline.",
      searchTerms: ["countdown", "termin", "datum", "frist", "abgabe", "deadline", "timer", "bis"],
      icon: IconCalendarTime,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertTimer({ mode: "until" }).run(),
    },
    {
      title: "Page break",
      description: "Insert a page break for printing.",
      searchTerms: ["page", "break", "pagebreak", "print"],
      icon: IconPageBreak,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).setPageBreak().run(),
    },
    {
      title: "Footnote",
      description: "Insert a footnote reference.",
      searchTerms: ["footnote", "reference", "citation", "note"],
      icon: IconSuperscript,
      command: ({ editor, range }: CommandProps) => {
        editor.chain().focus().deleteRange(range).run();
        editor.commands.addFootnote();
      },
    },
    {
      title: "Image",
      description: "Upload any image from your device.",
      searchTerms: ["photo", "picture", "media", "file", "attachment"],
      icon: IconPhoto,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).run();

        const uploadTarget = getEditorUploadTarget(editor);
        if (!uploadTarget) return;

        // upload image
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/*";
        input.multiple = true;
        input.style.display = "none";
        document.body.appendChild(input);
        input.onchange = async () => {
          if (input.files?.length) {
            for (const file of input.files) {
              const pos = editor.view.state.selection.from;

              uploadImageAction(file, editor, pos, uploadTarget);
            }
          }

          input.remove();
        };
        input.click();
      },
    },
    {
      title: "Video",
      description: "Upload any video from your device.",
      searchTerms: ["video", "mp4", "media", "file", "attachment"],
      icon: IconMovie,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).run();

        const uploadTarget = getEditorUploadTarget(editor);
        if (!uploadTarget) return;

        // upload video
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "video/*";
        input.multiple = true;
        input.style.display = "none";
        document.body.appendChild(input);
        input.onchange = async () => {
          if (input.files?.length) {
            for (const file of input.files) {
              const pos = editor.view.state.selection.from;

              uploadVideoAction(file, editor, pos, uploadTarget);
            }
          }

          input.remove();
        };
        input.click();
      },
    },
    {
      title: "Audio",
      description: "Upload any audio from your device.",
      searchTerms: [
        "audio",
        "music",
        "sound",
        "mp3",
        "media",
        "file",
        "attachment",
      ],
      icon: IconMusic,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).run();

        const uploadTarget = getEditorUploadTarget(editor);
        if (!uploadTarget) return;

        // upload audio
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "audio/*";
        input.multiple = true;
        input.style.display = "none";
        document.body.appendChild(input);
        input.onchange = async () => {
          if (input.files?.length) {
            for (const file of input.files) {
              const pos = editor.view.state.selection.from;

              uploadAudioAction(file, editor, pos, uploadTarget);
            }
          }

          input.remove();
        };
        input.click();
      },
    },
    {
      title: "Embed PDF",
      description: "Upload and embed a PDF file.",
      searchTerms: ["pdf", "document", "embed"],
      icon: IconFileTypePdf,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).run();

        const uploadTarget = getEditorUploadTarget(editor);
        if (!uploadTarget) return;

        const input = document.createElement("input");
        input.type = "file";
        input.accept = "application/pdf";
        input.style.display = "none";
        document.body.appendChild(input);
        input.onchange = async () => {
          if (input.files?.length) {
            for (const file of input.files) {
              const pos = editor.view.state.selection.from;

              uploadPdfAction(file, editor, pos, uploadTarget);
            }
          }

          input.remove();
        };
        input.click();
      },
    },
    {
      title: "File attachment",
      description: "Upload any file from your device.",
      searchTerms: ["file", "attachment", "upload", "csv", "zip"],
      icon: IconPaperclip,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).run();

        const uploadTarget = getEditorUploadTarget(editor);
        if (!uploadTarget) return;

        // upload file
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "";
        input.multiple = true;
        input.style.display = "none";
        document.body.appendChild(input);
        input.onchange = async () => {
          if (input.files?.length) {
            for (const file of input.files) {
              const pos = editor.view.state.selection.from;

              uploadAttachmentAction(file, editor, pos, uploadTarget, true);
            }
          }

          input.remove();
        };
        input.click();
      },
    },
    {
      title: "Table",
      description: "Insert a table.",
      searchTerms: ["table", "rows", "columns"],
      icon: IconTable,
      command: ({ editor, range }: CommandProps) =>
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
          .run(),
    },
    {
      title: "Base (Inline)",
      description: "Insert an inline base on this page",
      searchTerms: ["base", "database", "table", "grid", "spreadsheet"],
      icon: IconTable,
      requiresBases: true,
      command: ({ editor, range }: CommandProps) => {
        insertBaseEmbedBlock(editor, { range });
      },
    },
    {
      title: "Kanban",
      description: "Insert a kanban board on this page",
      searchTerms: ["kanban", "board", "cards", "status", "task", "database"],
      icon: IconLayoutKanban,
      requiresBases: true,
      command: ({ editor, range }: CommandProps) => {
        insertBaseEmbedBlock(editor, { range, template: "kanban" });
      },
    },
    {
      title: "Calendar",
      description: "Insert a calendar on this page",
      searchTerms: ["calendar", "schedule", "events", "planner", "database"],
      icon: IconCalendarMonth,
      requiresBases: true,
      command: ({ editor, range }: CommandProps) => {
        insertBaseEmbedBlock(editor, { range, template: "calendar" });
      },
    },
    {
      title: "Timetable",
      description: "Weekly grid of days and lessons, same every week",
      searchTerms: ["timetable", "stundenplan", "school", "schule", "week", "woche", "lessons", "database"],
      icon: IconCalendarWeek,
      requiresBases: true,
      command: ({ editor, range }: CommandProps) => {
        insertBaseEmbedBlock(editor, { range, template: "timetable" });
      },
    },
    {
      title: "Duty roster",
      description: "Shifts per day, browse by week",
      searchTerms: ["roster", "dienstplan", "schichtplan", "shift", "schicht", "team", "week", "database"],
      icon: IconCalendarUser,
      requiresBases: true,
      command: ({ editor, range }: CommandProps) => {
        insertBaseEmbedBlock(editor, { range, template: "roster" });
      },
    },
    {
      title: "Timeline",
      description: "Project plan with periods, milestones and dependencies",
      searchTerms: ["timeline", "zeitleiste", "gantt", "project", "projekt", "projektplan", "roadmap", "plan", "database"],
      icon: IconTimeline,
      requiresBases: true,
      command: ({ editor, range }: CommandProps) => {
        insertBaseEmbedBlock(editor, { range, template: "timeline" });
      },
    },
    {
      title: "Form",
      description: "Insert a form that collects responses into a base",
      searchTerms: ["form", "survey", "questionnaire", "responses", "database"],
      icon: IconForms,
      requiresBases: true,
      disable: () => !isBetaBaseForms(),
      command: ({ editor, range }: CommandProps) => {
        insertBaseEmbedBlock(editor, { range, template: "form" });
      },
    },
    {
      title: "Toggle block",
      description: "Insert collapsible block.",
      searchTerms: ["collapsible", "block", "toggle", "details", "expand"],
      icon: IconCaretRightFilled,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).setDetails().run(),
    },
    {
      title: "Tabs",
      description: "Insert a multi-tab content block.",
      searchTerms: ["tabs", "tabbed", "multi", "panel"],
      icon: IconLayoutNavbar,
      disable: (editor) => !editor.can().insertTabs(),
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertTabs().run(),
    },
    {
      title: "Callout",
      description: "Insert callout notice.",
      searchTerms: [
        "callout",
        "notice",
        "panel",
        "info",
        "warning",
        "success",
        "error",
        "danger",
      ],
      icon: IconInfoCircle,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).toggleCallout().run(),
    },
    {
      title: "Math inline",
      description: "Insert inline math equation.",
      searchTerms: [
        "math",
        "inline",
        "mathinline",
        "inlinemath",
        "inline math",
        "equation",
        "katex",
        "latex",
        "tex",
      ],
      icon: IconMathFunction,
      command: ({ editor, range }: CommandProps) =>
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setMathInline()
          .setNodeSelection(range.from)
          .run(),
    },
    {
      title: "Math block",
      description: "Insert math equation",
      searchTerms: [
        "math",
        "block",
        "mathblock",
        "block math",
        "equation",
        "katex",
        "latex",
        "tex",
      ],
      icon: IconMath,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).setMathBlock().run(),
    },
    {
      title: "Mermaid diagram",
      description: "Insert mermaid diagram",
      searchTerms: ["mermaid", "diagrams", "chart", "uml"],
      icon: IconMermaid,
      command: ({ editor, range }: CommandProps) =>
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setCodeBlock({ language: "mermaid" })
          .insertContent("flowchart LR\n" + "    A --> B")
          .run(),
    },
    {
      title: "Draw.io (diagrams.net)",
      description: "Insert and design Drawio diagrams",
      searchTerms: ["drawio", "diagrams", "charts", "uml", "whiteboard"],
      icon: IconDrawio,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).setDrawio().run(),
    },
    {
      // LT4: Whiteboard, auf dem alle gleichzeitig zeichnen
      title: "Shared whiteboard",
      description: "Draw and sketch together in real time.",
      searchTerms: ["whiteboard", "zeichnen", "zeichenfläche", "skizze", "tafel", "gruppenarbeit", "draw", "sketch", "collaborate", "live", "board"],
      icon: IconChalkboard,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertWhiteboard().run(),
    },
    {
      // LT4: Mindmap, an der alle gleichzeitig Ideen sammeln
      title: "Mind map",
      description: "Collect and organize ideas together in real time.",
      searchTerms: ["mindmap", "mind map", "ideen", "brainstorming", "ideensammlung", "gedankenkarte", "cluster", "struktur", "gruppenarbeit", "live"],
      icon: IconAffiliate,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertMindmap().run(),
    },
    {
      title: "Excalidraw (Whiteboard)",
      description: "Draw and sketch excalidraw diagrams",
      searchTerms: ["diagrams", "draw", "sketch", "whiteboard"],
      icon: IconExcalidraw,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).setExcalidraw().run(),
    },
    {
      title: "Date",
      description: "Pick a date",
      searchTerms: ["Today", "Calendar"],
      icon: IconCalendar,
      command: ({ editor, range }: CommandProps) =>
        editor.chain().focus().deleteRange(range).insertDate().run(),
    },
    {
      title: "Time",
      description: "Insert current time",
      searchTerms: ["time", "now", "clock"],
      icon: IconClock,
      command: ({ editor, range }: CommandProps) => {
        const currentTime = new Date().toLocaleTimeString(i18n.language, {
          hour: "numeric",
          minute: "numeric",
        });

        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertContent(currentTime)
          .run();
      },
    },
    {
      title: "Status",
      description: "Insert inline status badge.",
      searchTerms: ["status", "badge", "label", "lozenge"],
      icon: IconTag,
      command: ({ editor, range }: CommandProps) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setStatus({ text: "", color: "gray" })
          .run();
      },
    },
    {
      title: "Emoji",
      description: "Insert emoji.",
      searchTerms: ["emoji", "icon", "smiley", "emoticon", "symbol", "reaction"],
      icon: IconMoodSmile,
      command: ({ editor, range }: CommandProps) => {
        editor.chain().focus().deleteRange(range).insertContent(":").run();
      },
    },
    {
      title: "Subpages (Child pages)",
      description: "List all subpages of the current page",
      searchTerms: [
        "subpages",
        "child",
        "children",
        "nested",
        "hierarchy",
        "toc",
      ],
      icon: IconSitemap,
      command: ({ editor, range }: CommandProps) => {
        editor.chain().focus().deleteRange(range).insertSubpages().run();
      },
    },
    {
      title: "Recently updated",
      description: "List recently updated pages",
      searchTerms: ["recent pages", "updates", "activity", "recently-updated"],
      icon: IconClockHour3,
      command: ({ editor, range }: CommandProps) => {
        editor.chain().focus().deleteRange(range).insertRecentlyUpdated().run();
      },
    },
    {
      title: "Pages by label",
      description: "List pages that match selected labels.",
      searchTerms: ["tags", "labels", "pages", "content by label"],
      icon: IconTags,
      command: ({ editor, range }) => {
        editor.chain().focus().deleteRange(range).insertItemsByLabel().run();
      },
    },
    {
      title: "Synced block",
      description: "Create a block that stays in sync across pages.",
      searchTerms: [
        "sync",
        "synced",
        "synced block",
        "excerpt",
        "transclusion",
        "reusable",
        "snippet",
      ],
      icon: IconRotate2,
      command: ({ editor, range }: CommandProps) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertTransclusionSource()
          .run();
      },
    },
    {
      title: "2 Columns",
      description: "Split content into two columns.",
      searchTerms: ["columns", "layout", "split", "side"],
      icon: IconColumns2,
      command: ({ editor, range }: CommandProps) =>
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertColumns({ layout: "two_equal" })
          .run(),
    },
    {
      title: "3 Columns",
      description: "Split content into three columns.",
      searchTerms: ["columns", "layout", "split", "triple"],
      icon: IconColumns3,
      command: ({ editor, range }: CommandProps) =>
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertColumns({ layout: "three_equal" })
          .run(),
    },
    {
      title: "4 Columns",
      description: "Split content into four columns.",
      searchTerms: ["columns", "layout", "split"],
      icon: IconColumns4,
      command: ({ editor, range }: CommandProps) =>
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertColumns({ layout: "four_equal" })
          .run(),
    },
    {
      title: "5 Columns",
      description: "Split content into five columns.",
      searchTerms: ["columns", "layout", "split"],
      icon: IconColumns5,
      command: ({ editor, range }: CommandProps) =>
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .insertColumns({ layout: "five_equal" })
          .run(),
    },
    {
      title: "Iframe embed",
      description: "Embed any Iframe",
      searchTerms: ["iframe"],
      icon: IconAppWindow,
      command: ({ editor, range }: CommandProps) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setEmbed({ provider: "iframe" })
          .run();
      },
    },
    {
      title: "Airtable",
      description: "Embed Airtable",
      searchTerms: ["airtable"],
      icon: AirtableIcon,
      command: ({ editor, range }: CommandProps) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setEmbed({ provider: "airtable" })
          .run();
      },
    },
    {
      title: "Loom",
      description: "Embed Loom video",
      searchTerms: ["loom"],
      icon: LoomIcon,
      command: ({ editor, range }: CommandProps) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setEmbed({ provider: "loom" })
          .run();
      },
    },
    {
      title: "Figma",
      description: "Embed Figma files",
      searchTerms: ["figma"],
      icon: FigmaIcon,
      command: ({ editor, range }: CommandProps) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setEmbed({ provider: "figma" })
          .run();
      },
    },
    {
      title: "Typeform",
      description: "Embed Typeform",
      searchTerms: ["typeform"],
      icon: TypeformIcon,
      command: ({ editor, range }: CommandProps) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setEmbed({ provider: "typeform" })
          .run();
      },
    },
    {
      title: "Miro",
      description: "Embed Miro board",
      searchTerms: ["miro"],
      icon: MiroIcon,
      command: ({ editor, range }: CommandProps) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setEmbed({ provider: "miro" })
          .run();
      },
    },
    {
      title: "YouTube",
      description: "Embed YouTube video",
      searchTerms: ["youtube", "yt", "media", "video"],
      icon: YoutubeIcon,
      command: ({ editor, range }: CommandProps) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setEmbed({ provider: "youtube" })
          .run();
      },
    },
    {
      title: "Vimeo",
      description: "Embed Vimeo video",
      searchTerms: ["vimeo"],
      icon: VimeoIcon,
      command: ({ editor, range }: CommandProps) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setEmbed({ provider: "vimeo" })
          .run();
      },
    },
    {
      title: "Framer",
      description: "Embed Framer prototype",
      searchTerms: ["framer"],
      icon: FramerIcon,
      command: ({ editor, range }: CommandProps) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setEmbed({ provider: "framer" })
          .run();
      },
    },
    {
      title: "Google Drive",
      description: "Embed Google Docs, Sheets, Slides or Drive files",
      searchTerms: [
        "google drive",
        "gdrive",
        "google docs",
        "gdocs",
        "google sheets",
        "gsheets",
        "google slides",
        "gslides",
      ],
      icon: GoogleDriveIcon,
      command: ({ editor, range }: CommandProps) => {
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setEmbed({ provider: "gdrive" })
          .run();
      },
    },
    {
      title: "SharePoint file",
      description: "Embed a SharePoint file",
      searchTerms: ["sharepoint", "onedrive", "microsoft", "office", "word", "excel", "powerpoint", "m365"],
      icon: Microsoft365Icon,
      disable: () => isCloud(),
      command: ({ editor, range }: CommandProps) => {
        if (!isIntegrationInstalled("microsoft_365")) {
          notifications.show({
            message: i18n.t("Ask a workspace admin to install the Microsoft 365 integration first"),
            color: "red",
          });
          return;
        }
        const pendingKey = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
        requestMicrosoftPicker(pendingKey);
        editor
          .chain()
          .focus()
          .deleteRange(range)
          .setMicrosoftFile({ items: [], pendingKey })
          .run();
      },
    },
  ],
};

// The editor can turn a typed apostrophe into a smart quote while searching.
const normalizeSearchText = (value: string) =>
  value.toLowerCase().replace(/[‘’]/g, "'");

export const getSuggestionItems = ({
  query,
  editor,
  excludeItems,
}: {
  query: string;
  editor?: Editor;
  excludeItems?: Set<string>;
}): SlashMenuGroupedItemsType => {
  const search = normalizeSearchText(query);
  const containsSearch = (value: string) =>
    normalizeSearchText(value).includes(search);
  const filteredGroups: SlashMenuGroupedItemsType = {};

  const fuzzyMatch = (query: string, target: string) => {
    let queryIndex = 0;
    for (const char of normalizeSearchText(target)) {
      if (query[queryIndex] === char) queryIndex++;
      if (queryIndex === query.length) return true;
    }
    return false;
  };

  for (const [group, items] of Object.entries(CommandGroups)) {
    const filteredItems = items.filter((item) => {
      if (excludeItems?.has(item.title)) return false;
      if (editor && item.disable?.(editor)) return false;
      const translatedTitle = i18n.t(item.title);
      const translatedDescription = i18n.t(item.description);
      return (
        fuzzyMatch(search, item.title) ||
        fuzzyMatch(search, translatedTitle) ||
        containsSearch(item.description) ||
        containsSearch(translatedDescription) ||
        (item.searchTerms &&
          item.searchTerms.some(
            (term: string) =>
              containsSearch(term) || containsSearch(i18n.t(term)),
          ))
      );
    });

    if (filteredItems.length) {
      filteredGroups[group] = filteredItems.sort((a, b) => {
        const aTitle =
          containsSearch(a.title) || containsSearch(i18n.t(a.title)) ? 0 : 1;
        const bTitle =
          containsSearch(b.title) || containsSearch(i18n.t(b.title)) ? 0 : 1;
        return aTitle - bTitle;
      });
    }
  }

  return filteredGroups;
};

export default getSuggestionItems;
