// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Arbeitsbereich für Blockprogramme (Blockly). Speichert das Programm als
 * JSON-Text – genau wie der Code der anderen Sprachen im Attribut "code".
 * Lädt Blockly erst, wenn der Bereich zu sehen ist.
 * Von Web und LT4-Docs-App genutzt (nur relative Importe).
 */
import { useEffect, useRef, useState } from "react";
import { Loader, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import classes from "../code-run.module.css";

type Props = {
  value: string;
  onChange?: (json: string) => void;
  readOnly?: boolean;
  height?: number | string;
  onFocusChange?: (focused: boolean) => void;
  ariaLabel?: string;
};

export default function BlocksEditor({ value, onChange, readOnly, height = 420, onFocusChange, ariaLabel }: Props) {
  const { t, i18n } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const wsRef = useRef<any>(null);
  const modRef = useRef<typeof import("./blocks-setup") | null>(null);
  const lastJson = useRef(value);
  const loading = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const lang = (i18n.language || "de").toLowerCase().startsWith("de") ? "de" : "en";

  const load = (m: typeof import("./blocks-setup"), ws: any, json: string) => {
    loading.current = true;
    try {
      ws.clear();
      if (json && json.trim()) m.Blockly.serialization.workspaces.load(JSON.parse(json), ws);
      setError("");
    } catch (e: any) {
      setError(t("The block program could not be read."));
    } finally {
      loading.current = false;
    }
  };

  useEffect(() => {
    let disposed = false;
    let ro: ResizeObserver | null = null;
    import("./blocks-setup").then(
      (m) => {
        if (disposed || !host.current) return;
        modRef.current = m;
        const l = m.setupBlockly(lang);
        const ws = m.Blockly.inject(host.current, {
          toolbox: readOnly ? undefined : m.toolbox(l),
          readOnly: !!readOnly,
          renderer: "zelos",
          // Ohne Mülleimer/Zoom-Knöpfe: deren Bilder kämen sonst von einem fremden Server.
          // Löschen: Block zurück in die Liste ziehen oder Entf.
          trashcan: false,
          sounds: false,
          media: "data:,",
          zoom: { controls: false, wheel: false, pinch: true, startScale: 0.75, maxScale: 2, minScale: 0.3 },
          move: { scrollbars: true, drag: true, wheel: false },
          grid: { spacing: 24, length: 2, colour: "#dee2e6", snap: false },
        });
        wsRef.current = ws;
        // Lose Blöcke (ohne „Wenn ▶ angeklickt“ darüber) laufen nicht: blass zeigen
        const markLoose = () => {
          for (const b of ws.getAllBlocks(false)) {
            const r = b.getSvgRoot?.();
            if (r && b.getParent()) r.style.opacity = "";
          }
          for (const top of ws.getTopBlocks(false)) {
            const loose = top.type !== "lt4_start" && !top.type.startsWith("procedures_def");
            const root = top.getSvgRoot?.();
            if (root) root.style.opacity = loose ? "0.5" : "";
          }
        };
        load(m, ws, value);
        markLoose();
        lastJson.current = value;
        ws.addChangeListener((e: any) => {
          if (!e.isUiEvent) markLoose();
          if (e.isUiEvent || loading.current) return;
          if (e.type === m.Blockly.Events.FINISHED_LOADING) return;
          const json = JSON.stringify(m.Blockly.serialization.workspaces.save(ws));
          if (json !== lastJson.current) {
            lastJson.current = json;
            onChangeRef.current?.(json);
          }
        });
        ro = new ResizeObserver(() => m.Blockly.svgResize(ws));
        ro.observe(host.current);
        setState("ready");
      },
      (e) => {
        if (disposed) return;
        setError(String(e?.message ?? e));
        setState("error");
      },
    );
    return () => {
      disposed = true;
      ro?.disconnect();
      wsRef.current?.dispose();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnly, lang]);

  // Änderungen von außen (andere Person, Zurücksetzen, abgegebene Fassung)
  useEffect(() => {
    const ws = wsRef.current;
    const m = modRef.current;
    if (!ws || !m || value === lastJson.current) return;
    lastJson.current = value;
    load(m, ws, value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div className={classes.blocksWrap} data-code-run-interactive>
      <div
        ref={host}
        className={classes.blocksHost}
        style={{ height }}
        aria-label={ariaLabel}
        onFocus={() => onFocusChange?.(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onFocusChange?.(false);
        }}
      />
      {state === "loading" && (
        <div className={classes.blocksOverlay}>
          <Loader size="sm" />
          <Text size="sm" c="dimmed">
            {t("Loading blocks…")}
          </Text>
        </div>
      )}
      {error && (
        <Text size="xs" c="red" mt={4}>
          {error}
        </Text>
      )}
    </div>
  );
}
