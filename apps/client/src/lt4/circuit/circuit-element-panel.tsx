// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Eigenschaften des ausgewählten Bauteils (Werte, Kennzeichen). Web + App. */
import { useEffect, useState } from "react";
import { Group, Select, Switch, Text, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";
import {
  type CircuitChipDef,
  type CircuitElement,
  CIRCUIT_TYPES,
  elValue,
  formatSI,
  LED_COLORS,
  parseSI,
} from "@docmost/editor-ext";
import { LED_COLOR_LABEL, TYPE_LABEL, propLabel } from "./circuit-texts";
import classes from "./circuit.module.css";

const HIDDEN_PROPS = new Set(["closed", "pos", "on", "color", "mode"]);

function ValueField(props: {
  label: string;
  unit: string;
  value: number;
  onCommit: (v: number) => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(formatSI(props.value, props.unit, 4));
  const [error, setError] = useState(false);
  useEffect(() => {
    setText(formatSI(props.value, props.unit, 4));
    setError(false);
  }, [props.value, props.unit]);
  const commit = () => {
    const v = parseSI(text, props.unit);
    if (v === null) {
      setError(true);
      return;
    }
    setError(false);
    if (v !== props.value) props.onCommit(v);
  };
  return (
    <TextInput
      size="xs"
      w={150}
      label={t(props.label)}
      value={text}
      error={error ? t("e.g. 4,7 k{{unit}}", { unit: props.unit }) : undefined}
      onChange={(e) => setText(e.currentTarget.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        }
      }}
      autoComplete="off"
      spellCheck={false}
    />
  );
}

export default function CircuitElementPanel(props: {
  el: CircuitElement;
  label: string;
  /** Lehrkraft (Block bearbeiten): darf Werte für Lesende ausblenden */
  teacher: boolean;
  chipDef: CircuitChipDef | null;
  onChange: (el: CircuitElement) => void;
}) {
  const { t } = useTranslation();
  const { el } = props;
  const def = CIRCUIT_TYPES[el.type];
  const [label, setLabel] = useState(el.label ?? "");
  useEffect(() => setLabel(el.label ?? ""), [el.id, el.label]);
  const setV = (key: string, v: number) =>
    props.onChange({ ...el, v: { ...el.v, [key]: v } });
  if (el.type === "wire") {
    return (
      <div className={classes.panel}>
        <Text size="sm" c="dimmed">
          {t("Wire")} – {t("drag the end points to change it, Del deletes it.")}
        </Text>
      </div>
    );
  }
  return (
    <div className={classes.panel}>
      <Group gap="md" align="flex-end" wrap="wrap">
        <Text size="sm" fw={600} mb={6}>
          {t(TYPE_LABEL[el.type])}
          {el.type === "chip" && props.chipDef ? ` ${props.chipDef.name}` : ""}
        </Text>
        {def.prefix && (
          <TextInput
            size="xs"
            w={90}
            label={el.type === "pin" ? t("Pin name") : t("Label")}
            placeholder={props.label}
            value={label}
            maxLength={20}
            onChange={(e) => setLabel(e.currentTarget.value)}
            onBlur={() => {
              const next = label.trim();
              if (next !== (el.label ?? ""))
                props.onChange({ ...el, label: next || undefined });
            }}
          />
        )}
        {def.props
          .filter((p) => !HIDDEN_PROPS.has(p.key))
          .map((p) => (
            <ValueField
              key={p.key}
              label={propLabel(el.type, p.key)}
              unit={p.unit}
              value={elValue(el, p.key)}
              onCommit={(v) => setV(p.key, v)}
            />
          ))}
        {el.type === "display" && (
          <Select
            size="xs"
            w={150}
            label={t("Display as")}
            value={String(Math.round(elValue(el, "mode")))}
            data={[
              { value: "0", label: t("Decimal") },
              { value: "1", label: t("Hexadecimal") },
              { value: "2", label: t("BCD (4 bits per digit)") },
            ]}
            onChange={(v) => v !== null && setV("mode", Number(v))}
            allowDeselect={false}
            comboboxProps={{ withinPortal: true }}
          />
        )}
        {el.type === "led" && (
          <Select
            size="xs"
            w={120}
            label={t("Colour")}
            value={String(Math.round(elValue(el, "color")))}
            data={LED_COLORS.map((c, i) => ({
              value: String(i),
              label: t(LED_COLOR_LABEL[i] ?? c.name),
            }))}
            onChange={(v) => {
              if (v === null) return;
              const i = Number(v);
              props.onChange({
                ...el,
                v: { ...el.v, color: i, Uf: LED_COLORS[i].uf },
              });
            }}
            allowDeselect={false}
            comboboxProps={{ withinPortal: true }}
          />
        )}
        {props.teacher && def.props.some((p) => p.main) && (
          <Switch
            size="xs"
            mb={6}
            label={t("Hide value from readers")}
            checked={!!el.hideValue}
            onChange={(e) =>
              props.onChange({
                ...el,
                hideValue: e.currentTarget.checked || undefined,
              })
            }
          />
        )}
      </Group>
      {el.type === "chip" && props.chipDef?.description && (
        <Text size="xs" c="dimmed" mt={4}>
          {t(props.chipDef.description)}
        </Text>
      )}
      {el.type === "pin" && (
        <Text size="xs" c="dimmed" mt={4}>
          {t(
            "Pins mark the connections of an own chip. Pins with the symbol on the left (inputs) become the left side of the chip from the top, the others the right side from the bottom.",
          )}
        </Text>
      )}
    </div>
  );
}
