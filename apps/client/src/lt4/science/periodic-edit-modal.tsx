// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Einstellungen des Periodensystems (Web + App, nur relative Importe). */
import { useState } from "react";
import { Button, Chip, Group, Modal, MultiSelect, Select, Stack, Switch, Text, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";
import {
  ELEMENTS,
  ELEMENT_CATEGORY_LABELS,
  type ElementCategory,
  type PeriodicAttributes,
  type PeriodicColorBy,
  normalizeColorBy,
  normalizeHighlight,
} from "@docmost/editor-ext";

export default function PeriodicEditModal(props: {
  opened: boolean;
  attrs: PeriodicAttributes;
  onClose: () => void;
  onSave: (next: Partial<PeriodicAttributes>) => void;
}) {
  const { t } = useTranslation();
  const { attrs } = props;
  const [title, setTitle] = useState(attrs.title ?? "");
  const [colorBy, setColorBy] = useState<PeriodicColorBy>(normalizeColorBy(attrs.colorBy));
  const [highlight, setHighlight] = useState<string[]>(normalizeHighlight(attrs.highlight));
  const [mainGroupsOnly, setMainGroupsOnly] = useState(!!attrs.mainGroupsOnly);
  const [showMass, setShowMass] = useState(attrs.showMass !== false);
  const [showNames, setShowNames] = useState(!!attrs.showNames);

  const addCategory = (c: ElementCategory) =>
    setHighlight((h) => [...new Set([...h, ...ELEMENTS.filter((e) => e.category === c).map((e) => e.symbol)])]);

  return (
    <Modal opened={props.opened} onClose={props.onClose} size="lg" title={t("Periodic table")} centered>
      <Stack gap="sm">
        <TextInput label={t("Title")} placeholder={t("Periodic table")} value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
        <Select
          label={t("Colouring at the start")}
          value={colorBy}
          onChange={(v) => v && setColorBy(v as PeriodicColorBy)}
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
          data={[
            { value: "category", label: t("Element groups") },
            { value: "state", label: t("State at 20 °C") },
            { value: "en", label: t("Electronegativity") },
            { value: "none", label: t("No colours") },
          ]}
        />
        <MultiSelect
          label={t("Highlight elements")}
          description={t("All other elements are shown faded.")}
          data={ELEMENTS.map((e) => ({ value: e.symbol, label: `${e.symbol} – ${e.name}` }))}
          value={highlight}
          onChange={setHighlight}
          searchable
          clearable
          comboboxProps={{ withinPortal: true }}
          inputWrapperOrder={["label", "input", "description", "error"]}
        />
        <div>
          <Text size="xs" c="dimmed" mb={4}>
            {t("Add a whole group")}
          </Text>
          <Group gap={6}>
            {(Object.keys(ELEMENT_CATEGORY_LABELS) as ElementCategory[]).map((c) => (
              <Chip key={c} size="xs" checked={false} onChange={() => addCategory(c)}>
                {ELEMENT_CATEGORY_LABELS[c]}
              </Chip>
            ))}
          </Group>
        </div>
        <Group gap="lg">
          <Switch label={t("Main groups only")} checked={mainGroupsOnly} onChange={(e) => setMainGroupsOnly(e.currentTarget.checked)} />
          <Switch label={t("Show atomic masses")} checked={showMass} onChange={(e) => setShowMass(e.currentTarget.checked)} />
          <Switch label={t("Show names")} checked={showNames} onChange={(e) => setShowNames(e.currentTarget.checked)} />
        </Group>
        <Group justify="flex-end" mt="xs">
          <Button variant="default" onClick={props.onClose}>
            {t("Cancel")}
          </Button>
          <Button onClick={() => props.onSave({ title: title.trim(), colorBy, highlight, mainGroupsOnly, showMass, showNames })}>
            {t("Save")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
