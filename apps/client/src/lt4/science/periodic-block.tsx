// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Interaktives Periodensystem: Färbung nach Kategorie, Zustand oder
 * Elektronegativität, hervorgehobene Elemente, Suche, Detailansicht mit
 * Elektronenkonfiguration und Schalenmodell. Web + App (nur relative Importe).
 */
import { useMemo, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ActionIcon, Group, SegmentedControl, Text, TextInput, Tooltip } from "@mantine/core";
import { IconPencil, IconSearch, IconTable } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  ELEMENTS,
  ELEMENT_CATEGORY_LABELS,
  type ChemElement,
  type ElementCategory,
  type PeriodicAttributes,
  type PeriodicColorBy,
  electronConfig,
  elementGridPosition,
  formatNumber,
  normalizeColorBy,
  normalizeHighlight,
  normalizeChemName,
} from "@docmost/editor-ext";
import PeriodicEditModal from "./periodic-edit-modal";
import { clsx, useEditable } from "./sci-task";
import classes from "./science.module.css";

export const CATEGORY_COLORS: Record<ElementCategory, string> = {
  alkali: "#ffb3a7",
  alkaline: "#ffd8a8",
  transition: "#ffe8a3",
  post: "#c3e6cb",
  metalloid: "#b2e0d9",
  nonmetal: "#a5d8ff",
  halogen: "#d0bfff",
  noble: "#fcc2d7",
  lanthanoid: "#e9d8a6",
  actinoid: "#e6c9a8",
};

const STATE_COLORS = { solid: "#dee2e6", liquid: "#74c0fc", gas: "#ffc9c9" };
const STATE_LABELS = { solid: "fest", liquid: "flüssig", gas: "gasförmig" };

function enColor(en: number | null): string {
  if (en === null) return "#f1f3f5";
  const x = Math.max(0, Math.min(1, (en - 0.7) / (4.0 - 0.7)));
  // gelb → orange → rot
  const h = 55 - x * 55;
  return `hsl(${h}, 90%, ${82 - x * 22}%)`;
}

export function elementColor(el: ChemElement, by: PeriodicColorBy): string {
  if (by === "state") return STATE_COLORS[el.state];
  if (by === "en") return enColor(el.en);
  if (by === "none") return "#f1f3f5";
  return CATEGORY_COLORS[el.category];
}

export default function PeriodicBlock(props: NodeViewProps) {
  const { node, editor, updateAttributes, selected } = props;
  const { t } = useTranslation();
  const attrs = node.attrs as PeriodicAttributes;
  const editing = useEditable(editor);
  const [editOpen, setEditOpen] = useState(false);
  const [colorBy, setColorBy] = useState<PeriodicColorBy>(normalizeColorBy(attrs.colorBy));
  const [active, setActive] = useState<ChemElement | null>(null);
  const [search, setSearch] = useState("");
  const highlight = useMemo(() => new Set(normalizeHighlight(attrs.highlight)), [attrs.highlight]);
  const mainOnly = !!attrs.mainGroupsOnly;

  const matches = useMemo(() => {
    const q = normalizeChemName(search);
    if (!q) return null;
    return new Set(
      ELEMENTS.filter(
        (e) => normalizeChemName(e.name).startsWith(q) || e.symbol.toLowerCase() === q || String(e.z) === q,
      ).map((e) => e.z),
    );
  }, [search]);

  const cells = ELEMENTS.map((el) => {
    const pos = elementGridPosition(el);
    if (mainOnly) {
      if (el.category === "lanthanoid" || el.category === "actinoid") return null;
      if (el.group >= 3 && el.group <= 12) return null;
      const col = el.group <= 2 ? el.group : el.group - 10;
      return { el, col, row: pos.row };
    }
    return { el, col: pos.col, row: pos.row === 9 ? 9 : pos.row === 10 ? 10 : pos.row };
  }).filter(Boolean) as { el: ChemElement; col: number; row: number }[];

  return (
    <NodeViewWrapper className={clsx(classes.wrapper, selected && editing && classes.selected)} contentEditable={false}>
      <Group justify="space-between" wrap="nowrap" className={classes.header}>
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconTable size={18} className={classes.headerIcon} />
          <Text fw={600} truncate>
            {attrs.title || (mainOnly ? t("Periodic table (main groups)") : t("Periodic table"))}
          </Text>
        </Group>
        <Group gap={6} wrap="nowrap" data-sci-interactive>
          <TextInput
            size="xs"
            w={130}
            leftSection={<IconSearch size={12} />}
            placeholder={t("Search")}
            value={search}
            onChange={(e) => setSearch(e.currentTarget.value)}
            aria-label={t("Search element")}
          />
          <SegmentedControl
            size="xs"
            value={colorBy}
            onChange={(v) => setColorBy(v as PeriodicColorBy)}
            data={[
              { value: "category", label: t("Groups") },
              { value: "state", label: t("State") },
              { value: "en", label: "EN" },
            ]}
          />
          {editing && (
            <Tooltip label={t("Edit")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} aria-label={t("Edit")}>
                <IconPencil size={18} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Group>

      <div className={classes.ptScroll} data-sci-interactive>
        <div
          className={clsx(classes.pt, mainOnly && classes.ptMain)}
          style={{ gridTemplateRows: mainOnly ? "repeat(7, auto)" : "repeat(7, auto) 10px auto auto" }}
        >
          {cells.map(({ el, col, row }) => {
            const dim = (matches && !matches.has(el.z)) || (highlight.size > 0 && !highlight.has(el.symbol) && !matches);
            return (
              <button
                type="button"
                key={el.z}
                className={clsx(
                  classes.ptCell,
                  active?.z === el.z && classes.ptCellActive,
                  dim && classes.ptCellDim,
                  highlight.has(el.symbol) && classes.ptCellHl,
                )}
                style={{ gridColumn: col, gridRow: row, background: elementColor(el, colorBy) }}
                title={`${el.name} (${el.z})`}
                onClick={() => setActive((a) => (a?.z === el.z ? null : el))}
              >
                <span className={classes.ptZ}>{el.z}</span>
                <span className={classes.ptSym}>{el.symbol}</span>
                {attrs.showNames && <span className={classes.ptSmall}>{el.name}</span>}
                {attrs.showMass && <span className={classes.ptSmall}>{formatNumber(el.mass, el.massApprox ? 3 : 4)}</span>}
              </button>
            );
          })}
          {!mainOnly && (
            <>
              <div className={classes.ptLabel} style={{ gridColumn: 3, gridRow: 6 }}>
                57–71
              </div>
              <div className={classes.ptLabel} style={{ gridColumn: 3, gridRow: 7 }}>
                89–103
              </div>
            </>
          )}
        </div>
      </div>

      <Legend colorBy={colorBy} />
      {active && <ElementDetail el={active} colorBy={colorBy} />}
      {!active && (
        <Text size="xs" c="dimmed" mt={6}>
          {t("Click an element for details.")}
        </Text>
      )}

      {editOpen && (
        <PeriodicEditModal
          opened={editOpen}
          attrs={attrs}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            updateAttributes(next);
            if (next.colorBy) setColorBy(normalizeColorBy(next.colorBy));
            setEditOpen(false);
          }}
        />
      )}
    </NodeViewWrapper>
  );
}

function Legend({ colorBy }: { colorBy: PeriodicColorBy }) {
  if (colorBy === "none") return null;
  if (colorBy === "en") {
    return (
      <div className={classes.ptLegend}>
        <span>
          <span className={classes.ptSwatch} style={{ background: enColor(0.8) }} />
          niedrig (Cs 0,79)
        </span>
        <span>
          <span className={classes.ptSwatch} style={{ background: enColor(2.3) }} />
          mittel
        </span>
        <span>
          <span className={classes.ptSwatch} style={{ background: enColor(3.98) }} />
          hoch (F 3,98)
        </span>
      </div>
    );
  }
  const entries: [string, string][] =
    colorBy === "state"
      ? (Object.keys(STATE_COLORS) as (keyof typeof STATE_COLORS)[]).map((k) => [STATE_COLORS[k], `${STATE_LABELS[k]} (20 °C)`])
      : (Object.keys(CATEGORY_COLORS) as ElementCategory[]).map((k) => [CATEGORY_COLORS[k], ELEMENT_CATEGORY_LABELS[k]]);
  return (
    <div className={classes.ptLegend}>
      {entries.map(([c, l]) => (
        <span key={l}>
          <span className={classes.ptSwatch} style={{ background: c }} />
          {l}
        </span>
      ))}
    </div>
  );
}

function ShellModel({ el }: { el: ChemElement }) {
  const cfg = electronConfig(el.z);
  const shells = cfg.shells;
  const size = 104;
  const c = size / 2;
  const step = (c - 10) / Math.max(shells.length, 1);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={classes.shellSvg} aria-label="Schalenmodell">
      <circle cx={c} cy={c} r={7} fill="var(--mantine-color-red-filled)" />
      <text x={c} y={c + 3} textAnchor="middle" fontSize="8" fill="#fff">
        {el.z}+
      </text>
      {shells.map((n, i) => {
        const r = 10 + step * (i + 1) - step / 3;
        return (
          <g key={i}>
            <circle cx={c} cy={c} r={r} fill="none" stroke="var(--mantine-color-gray-5)" strokeWidth={0.8} />
            {Array.from({ length: n }, (_, k) => {
              const a = (2 * Math.PI * k) / n - Math.PI / 2;
              return <circle key={k} cx={c + r * Math.cos(a)} cy={c + r * Math.sin(a)} r={n > 18 ? 1.3 : 2} fill="var(--mantine-color-blue-filled)" />;
            })}
          </g>
        );
      })}
    </svg>
  );
}

function ElementDetail({ el, colorBy }: { el: ChemElement; colorBy: PeriodicColorBy }) {
  const { t } = useTranslation();
  const cfg = electronConfig(el.z);
  const main = el.category !== "lanthanoid" && el.category !== "actinoid" && (el.group <= 2 || el.group >= 13);
  return (
    <div className={classes.ptDetail}>
      <div className={classes.ptBig} style={{ background: elementColor(el, colorBy === "none" ? "category" : colorBy) }}>
        <span style={{ fontSize: 11 }}>{el.z}</span>
        <span style={{ fontSize: 30, fontWeight: 700, lineHeight: 1 }}>{el.symbol}</span>
        <span style={{ fontSize: 10 }}>{formatNumber(el.mass, 6)}</span>
      </div>
      <div style={{ flex: "1 1 220px", minWidth: 0 }}>
        <Text fw={700} size="lg">
          {el.name}
        </Text>
        <Text size="sm">
          {ELEMENT_CATEGORY_LABELS[el.category]} · {t("Period (periodic table)")} {el.period}
          {main ? ` · ${el.group <= 2 ? el.group : el.group - 10}. ${t("main group")}` : el.category === "transition" ? ` · ${t("Group")} ${el.group}` : ""}
        </Text>
        <Text size="sm">
          {t("Atomic mass")}: {el.massApprox ? `[${el.mass}]` : formatNumber(el.mass, 6)} u · {t("State at 20 °C")}: {STATE_LABELS[el.state]}
        </Text>
        <Text size="sm">
          {t("Electronegativity")}: {el.en === null ? "–" : formatNumber(el.en, 3)}
          {main && ` · ${t("Valence electrons")}: ${cfg.valence}`}
        </Text>
        <Text size="sm">
          {t("Electron configuration")}: {cfg.short}
        </Text>
        <Text size="sm">
          {t("Shells")}: {cfg.shells.map((n, i) => `${"KLMNOPQ"[i]}${n}`).join(" ")}
        </Text>
        {el.massApprox && (
          <Text size="xs" c="dimmed">
            {t("Radioactive, no stable isotopes; mass number of the longest-lived isotope.")}
          </Text>
        )}
      </div>
      <ShellModel el={el} />
    </div>
  );
}
