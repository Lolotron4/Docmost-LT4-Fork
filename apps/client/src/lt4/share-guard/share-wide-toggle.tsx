// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Breitmodus auf geteilten Seiten: Standard aus den Freigabe-Einstellungen,
// Gäste können ihn im Browser umschalten (localStorage pro Freigabe).
import { useCallback, useEffect, useState } from "react";
import { ActionIcon, Tooltip } from "@mantine/core";
import { IconArrowsHorizontal, IconArrowsMinimize } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";

const STORAGE_PREFIX = "lt4-share-wide:";

function readStored(shareKey: string | undefined): boolean | null {
  if (!shareKey) return null;
  try {
    const v = localStorage.getItem(STORAGE_PREFIX + shareKey);
    return v === null ? null : v === "1";
  } catch {
    return null;
  }
}

/** Aktueller Breitmodus + Umschalten (merkt sich die Wahl des Gastes). */
export function useShareWide(
  shareKey: string | undefined,
  defaultWide: boolean,
) {
  const [stored, setStored] = useState<boolean | null>(() =>
    readStored(shareKey),
  );
  useEffect(() => setStored(readStored(shareKey)), [shareKey]);

  const wide = stored ?? defaultWide;
  const toggle = useCallback(() => {
    const next = !wide;
    setStored(next);
    try {
      if (shareKey) {
        if (next === defaultWide) localStorage.removeItem(STORAGE_PREFIX + shareKey);
        else localStorage.setItem(STORAGE_PREFIX + shareKey, next ? "1" : "0");
      }
    } catch {
      // privater Modus o. ä.: nur für diese Sitzung
    }
  }, [wide, shareKey, defaultWide]);

  return { wide, toggle };
}

export function ShareWideToggle({
  wide,
  onToggle,
  className,
}: {
  wide: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const label = wide ? t("Normal width") : t("Full width");
  return (
    <Tooltip label={label} withArrow>
      <ActionIcon
        variant="subtle"
        className={className}
        size="md"
        onClick={onToggle}
        aria-label={label}
        aria-pressed={wide}
      >
        {wide ? (
          <IconArrowsMinimize size={18} stroke={1.75} />
        ) : (
          <IconArrowsHorizontal size={18} stroke={1.75} />
        )}
      </ActionIcon>
    </Tooltip>
  );
}
