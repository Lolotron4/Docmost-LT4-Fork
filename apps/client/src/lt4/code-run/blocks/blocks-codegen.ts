// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Blockprogramm (JSON) → JavaScript, ohne sichtbaren Arbeitsbereich. */
import { isBlocklyReady, setupBlockly, workspaceJsonToJs } from "./blocks-setup";

export function blocksToJavaScript(json: string): string {
  if (!isBlocklyReady()) setupBlockly(document.documentElement.lang || navigator.language || "de");
  return workspaceJsonToJs(json);
}
