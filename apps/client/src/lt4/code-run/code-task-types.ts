// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Programmieraufgaben: Schnittstellen zwischen dem (mit der App geteilten)
 * Code-Block und den Teilen, die nur mit Server gehen (Verschlüsseln der
 * versteckten Tests, Abgabe, Prüfen). Die Web-Version reicht sie hinein, die
 * App nicht – dort gibt es nur sichtbare Tests zum Üben.
 */
import type { ReactNode } from "react";
import type {
  CodeRunLanguage,
  CodeRunTask,
  CodeTaskHidden,
  CodeTaskSecret,
} from "@docmost/editor-ext";
import type { CodeTestRun } from "./code-tests";

export type GroupRef = { id: string; name: string };

export interface CodeTaskServerApi {
  /** Versteckte Tests + Musterlösung verschlüsseln */
  seal(secret: CodeTaskSecret): Promise<CodeTaskHidden>;
  /** Versteckte Tests + Musterlösung lesen (nur mit Schreibrecht) */
  unseal(codeId: string, sealed: string): Promise<CodeTaskSecret>;
  loadGroups(): Promise<GroupRef[]>;
}

/** Entschlüsselte Inhalte im Speicher (z. B. direkt nach dem Speichern, bevor die Seite gesichert ist). */
const secretCache = new Map<string, CodeTaskSecret>();

export function rememberSecret(sealed: string, secret: CodeTaskSecret) {
  if (sealed) secretCache.set(sealed, secret);
}

export async function loadSecret(api: CodeTaskServerApi, codeId: string, sealed: string): Promise<CodeTaskSecret> {
  if (!sealed) return { tests: [], solution: "" };
  const cached = secretCache.get(sealed);
  if (cached) return cached;
  const secret = await api.unseal(codeId, sealed);
  secretCache.set(sealed, secret);
  return secret;
}

/** Was der Block der Abgabe-Logik (nur Web) mitgibt. */
export type CodeSubmissionArgs = {
  /** Seite (vom Seiten-Editor gesetzt), null = ohne Server */
  pageId: string | null;
  codeId: string;
  title: string;
  language: CodeRunLanguage;
  task: CodeRunTask;
  /** Bearbeitungsmodus (Code im Dokument) */
  canEdit: boolean;
  /** Aktueller Code der Person (eigene Kopie oder Original) */
  code: string;
  /** Code der Person ersetzen (z. B. vom Server geladen) */
  setCode: (code: string) => void;
  /** Sichtbare Tests laufen lassen; null = abgebrochen */
  runVisibleTests: () => Promise<CodeTestRun[] | null>;
};

export type CodeSubmissionState = {
  /** Abgabe ist hier möglich (Server erreichbar, angemeldet, Abgabe an) */
  active: boolean;
  /** Code gesperrt (abgegeben/bewertet): angezeigt wird lockedCode */
  locked: boolean;
  lockedCode: string | null;
  /** Text für das Schloss-Abzeichen (z. B. "Abgegeben", "Bewertet") */
  lockedLabel?: string;
  /** Ergebnisse der Lehrkraft-Prüfung (zeigt der Block an) */
  checkedResults: CodeTestRun[] | null;
  /** Abgabebereich unter dem Block */
  footer: ReactNode;
  /** Knöpfe in der Kopfzeile (z. B. "Abgaben" für die Lehrkraft) */
  headerActions: ReactNode;
};

export const NO_SUBMISSION: CodeSubmissionState = {
  active: false,
  locked: false,
  lockedCode: null,
  checkedResults: null,
  footer: null,
  headerActions: null,
};

export type UseCodeSubmission = (args: CodeSubmissionArgs) => CodeSubmissionState;
