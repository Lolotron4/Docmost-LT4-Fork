// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Einstellungen des Geometrie-Blocks: Titel, Darstellung (Gitter, Achsen,
 * Höhe, Einheit, Nachkommastellen) und was Lesende dürfen. Konstruiert wird
 * direkt auf der Zeichenfläche. Auch von der LT4-Docs-App genutzt (nur relative Importe).
 */
import { useEffect, useState } from "react";
import { Button, Divider, Group, Modal, NumberInput, SimpleGrid, Stack, Switch, Text, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";
import {
  type GeoSettings,
  type GeoView,
  type GeometryAttributes,
  normalizeGeoSettings,
  normalizeGeoView,
} from "@docmost/editor-ext";

type Props = {
  opened: boolean;
  attrs: GeometryAttributes;
  onClose: () => void;
  onSave: (next: Partial<GeometryAttributes>) => void;
  /** Ungespeicherter Entwurf (falls die Block-Ansicht neu aufgebaut wurde) */
  draft?: Partial<GeometryAttributes>;
  onDraft?: (draft: Partial<GeometryAttributes>) => void;
  /** Aktuell verschobene/gezoomte Ansicht – kann als Standard übernommen werden */
  currentView?: GeoView | null;
};

export default function GeometryEditModal({ opened, attrs: saved, onClose, onSave, draft, onDraft, currentView }: Props) {
  const { t } = useTranslation();
  const [attrs] = useState<GeometryAttributes>(() => ({ ...saved, ...(draft || {}) }));
  const [title, setTitle] = useState(attrs.title || "");
  const [settings, setSettings] = useState<GeoSettings>(() => normalizeGeoSettings(attrs.settings));
  const [useCurrent, setUseCurrent] = useState(false);
  const set = <K extends keyof GeoSettings>(k: K, v: GeoSettings[K]) => setSettings((s) => ({ ...s, [k]: v }));

  useEffect(() => {
    onDraft?.({ title, settings });
  }, [title, settings]);

  const save = () => {
    const next: Partial<GeometryAttributes> = { title: title.trim(), settings: normalizeGeoSettings(settings) };
    if (useCurrent && currentView) next.view = normalizeGeoView(currentView);
    onSave(next);
  };

  return (
    <Modal opened={opened} onClose={onClose} title={t("Geometry settings")} size="lg">
      <Stack gap="sm">
        <TextInput label={t("Title")} placeholder={t("e.g. Constructing a triangle")} value={title} onChange={(e) => setTitle(e.currentTarget.value)} />

        <Divider label={t("Display")} labelPosition="left" />
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          <Switch label={t("Grid")} checked={settings.grid} onChange={(e) => set("grid", e.currentTarget.checked)} />
          <Switch label={t("Coordinate axes")} checked={settings.axes} onChange={(e) => set("axes", e.currentTarget.checked)} />
          <Switch
            label={t("Snap new points to the grid")}
            checked={settings.snap}
            onChange={(e) => set("snap", e.currentTarget.checked)}
          />
          <Switch label={t("Show object list to readers")} checked={settings.showList} onChange={(e) => set("showList", e.currentTarget.checked)} />
        </SimpleGrid>
        <Group grow align="flex-start">
          <NumberInput
            label={t("Height (px)")}
            min={200}
            max={1200}
            step={20}
            value={settings.height}
            onChange={(v) => set("height", Number(v) || 420)}
          />
          <NumberInput
            label={t("Decimal places")}
            min={0}
            max={4}
            value={settings.decimals}
            onChange={(v) => set("decimals", Math.max(0, Math.min(4, Number(v) || 0)))}
          />
          <TextInput
            label={t("Unit")}
            description={t("e.g. cm – shown with lengths and areas")}
            inputWrapperOrder={["label", "input", "description", "error"]}
            value={settings.unit}
            maxLength={10}
            onChange={(e) => set("unit", e.currentTarget.value)}
          />
        </Group>
        {currentView && (
          <Switch
            label={t("Use the current section as the starting view")}
            checked={useCurrent}
            onChange={(e) => setUseCurrent(e.currentTarget.checked)}
          />
        )}

        <Divider label={t("Readers")} labelPosition="left" />
        <Stack gap={8}>
          <Switch
            label={t("Readers may move and zoom the drawing area")}
            checked={settings.explore}
            onChange={(e) => set("explore", e.currentTarget.checked)}
          />
          <Switch
            label={t("Readers may drag points")}
            description={t("Only for themselves – the saved construction stays unchanged.")}
            checked={settings.readersDrag}
            onChange={(e) => set("readersDrag", e.currentTarget.checked)}
          />
          <Switch
            label={t("Readers may construct themselves")}
            description={t("They get the toolbar and can build on your construction. Their additions are only saved on their own device.")}
            checked={settings.readersConstruct}
            onChange={(e) => set("readersConstruct", e.currentTarget.checked)}
          />
          <Switch
            label={t("Play construction step by step")}
            description={t("Readers get a slider that shows the construction one object at a time, in the order it was built.")}
            checked={settings.steps}
            onChange={(e) => set("steps", e.currentTarget.checked)}
          />
        </Stack>

        <Text size="xs" c="dimmed">
          {t("Tip: you construct directly in the drawing area with the toolbar. Ctrl + Z undoes the last step.")}
        </Text>

        <Group justify="flex-end" mt="sm">
          <Button variant="default" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button onClick={save}>{t("Save")}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
