// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Sprachauswahl des Code-Blocks (Web und LT4-Docs-App, nur relative Importe). */
import type { TFunction } from "i18next";
import type { CodeRunLanguage } from "@docmost/editor-ext";

export const CODE_RUN_LANGUAGE_OPTIONS = (t: TFunction): { value: CodeRunLanguage; label: string }[] => [
  { value: "python", label: "Python" },
  { value: "javascript", label: "JavaScript" },
  { value: "html", label: t("HTML / CSS / JavaScript") },
  { value: "blocks", label: t("Blocks (like Scratch)") },
  { value: "c", label: "C" },
  { value: "cpp", label: "C++" },
  { value: "rust", label: t("Rust (experimental)") },
];
