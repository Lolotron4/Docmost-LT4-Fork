// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Seiteninfos auf geteilten Seiten: erstellt, zuletzt bearbeitet, Wörter.
import { useMemo } from "react";
import { Tooltip } from "@mantine/core";
import { useTranslation } from "react-i18next";
import styles from "@/features/public-space/components/docs/docs.module.css";

/** Zählt Wörter im ProseMirror-JSON (wie die Statistik im Editor: Leerraum trennt). */
export function countWords(doc: any): number {
  const parts: string[] = [];
  const walk = (node: any) => {
    if (!node || typeof node !== "object") return;
    if (typeof node.text === "string") parts.push(node.text);
    if (Array.isArray(node.content)) {
      for (const child of node.content) walk(child);
      // Blöcke trennen, damit Wörter am Absatzende nicht verkleben
      parts.push(" ");
    }
  };
  walk(doc);
  const text = parts.join("").trim();
  if (!text) return 0;
  return text.split(/\s+/).filter(Boolean).length;
}

function formatDate(value: string | Date, lang: string) {
  return new Date(value).toLocaleDateString(lang, { dateStyle: "medium" });
}

function formatDateTime(value: string | Date, lang: string) {
  return new Date(value).toLocaleString(lang, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function SharePageInfo({
  createdAt,
  updatedAt,
  content,
}: {
  createdAt?: string | Date;
  updatedAt?: string | Date;
  content: any;
}) {
  const { t, i18n } = useTranslation();
  const words = useMemo(() => countWords(content), [content]);
  const items: { key: string; label: string; title?: string }[] = [];
  if (createdAt) {
    items.push({
      key: "created",
      label: t("Created {{date}}", { date: formatDate(createdAt, i18n.language) }),
      title: formatDateTime(createdAt, i18n.language),
    });
  }
  if (updatedAt) {
    items.push({
      key: "updated",
      label: t("Last edited {{date}}", {
        date: formatDate(updatedAt, i18n.language),
      }),
      title: formatDateTime(updatedAt, i18n.language),
    });
  }
  items.push({
    key: "words",
    label: t("{{count}} words", { count: words }),
  });

  return (
    <div className={styles.byline} data-lt4-page-info="true">
      {items.map((item, i) => (
        <span key={item.key} style={{ display: "contents" }}>
          {i > 0 && (
            <span className={styles.bylineDot} aria-hidden>
              •
            </span>
          )}
          {item.title ? (
            <Tooltip label={item.title} withArrow openDelay={300}>
              <span>{item.label}</span>
            </Tooltip>
          ) : (
            <span>{item.label}</span>
          )}
        </span>
      ))}
    </div>
  );
}
