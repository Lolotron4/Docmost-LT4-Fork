// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Sichtbare Vorschau für HTML im Code-Block: abgeschotteter Rahmen, Konsole
 * und Fehler landen in der Ausgabe darunter. Höhe per Griff änderbar.
 * Von Web und LT4-Docs-App genutzt (nur relative Importe).
 */
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { buildHtmlDocument, HTML_SANDBOX, listenHtmlFrame, newHtmlToken, type HtmlEvent } from "./html-runner";
import classes from "./code-run.module.css";

type Props = {
  code: string;
  stdin: string[];
  nonce: number;
  onEvent: (e: HtmlEvent, startedAt: number) => void;
  height?: number;
};

export default function HtmlPreview({ code, stdin, nonce, onEvent, height = 320 }: Props) {
  const { t } = useTranslation();
  const frame = useRef<HTMLIFrameElement>(null);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    const f = frame.current;
    if (!f) return;
    const token = newHtmlToken();
    const started = performance.now();
    const unlisten = listenHtmlFrame(f, token, (e) => onEventRef.current(e, started));
    f.srcdoc = buildHtmlDocument(code, token, stdin);
    return unlisten;
    // Neu laden nur bei einem neuen Lauf
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce]);

  return (
    <div className={classes.preview} data-code-run-interactive style={{ height }}>
      <iframe ref={frame} title={t("Preview")} sandbox={HTML_SANDBOX} className={classes.previewFrame} referrerPolicy="no-referrer" />
    </div>
  );
}
