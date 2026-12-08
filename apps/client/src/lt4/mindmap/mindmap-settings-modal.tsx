// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Einstellungen des Mindmap-Blocks: Titel, Anordnung, Höhe und Punkte aus
 * einer Gliederung übernehmen. Nur relative Importe (auch Client-App).
 */
import { useState } from "react";
import { Button, Group, Modal, NumberInput, SegmentedControl, Stack, Text, Textarea, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";
import {
  MINDMAP_MAX_HEIGHT,
  MINDMAP_MIN_HEIGHT,
  normalizeLayout,
  type MindmapAttributes,
  type MindmapLayout,
} from "@docmost/editor-ext";

type Props = {
  opened: boolean;
  onClose: () => void;
  attrs: MindmapAttributes;
  inFullscreen: boolean;
  onSave: (patch: Partial<MindmapAttributes>) => void;
  /** Gliederung unter dem ausgewählten Punkt (sonst zentrales Thema) einfügen; liefert Anzahl */
  onAddOutline: (text: string) => number;
  selectedText: string | null;
};

export default function MindmapSettingsModal({ opened, onClose, attrs, inFullscreen, onSave, onAddOutline, selectedText }: Props) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(attrs.title || "");
  const [layout, setLayout] = useState<MindmapLayout>(normalizeLayout(attrs.layout));
  const [height, setHeight] = useState<number>(attrs.height || 440);
  const [outline, setOutline] = useState("");

  const save = () => {
    const outlineText = outline.trim();
    onSave({
      title: title.trim(),
      layout,
      height: Math.min(MINDMAP_MAX_HEIGHT, Math.max(MINDMAP_MIN_HEIGHT, Math.round(height || 440))),
    });
    if (outlineText) onAddOutline(outlineText);
    onClose();
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("Mind map settings")}
      size="lg"
      withinPortal={!inFullscreen}
      data-mindmap-portal
    >
      <Stack gap="md">
        <TextInput
          label={t("Title")}
          description={t("Shown above the mind map. Optional.")}
          value={title}
          onChange={(e) => setTitle(e.currentTarget.value)}
          data-autofocus
        />
        <div>
          <Text size="sm" fw={500} mb={4}>
            {t("Layout")}
          </Text>
          <SegmentedControl
            fullWidth
            value={layout}
            onChange={(v) => setLayout(v as MindmapLayout)}
            data={[
              { value: "map", label: t("Mind map (both sides)") },
              { value: "right", label: t("To the right") },
              { value: "down", label: t("Org chart (downwards)") },
            ]}
          />
        </div>
        <NumberInput
          label={t("Height in the document (pixels)")}
          min={MINDMAP_MIN_HEIGHT}
          max={MINDMAP_MAX_HEIGHT}
          step={20}
          value={height}
          onChange={(v) => setHeight(Number(v) || 440)}
        />
        <Textarea
          label={t("Add ideas from an outline")}
          description={
            selectedText
              ? t("One idea per line, indent for sub-ideas. Added below “{{name}}”.", { name: selectedText })
              : t("One idea per line, indent for sub-ideas. Added below the central topic.")
          }
          placeholder={"Tiere\n  Säugetiere\n    Hund\n    Katze\n  Vögel\nPflanzen"}
          autosize
          minRows={4}
          maxRows={12}
          value={outline}
          onChange={(e) => setOutline(e.currentTarget.value)}
          styles={{ input: { fontFamily: "var(--mantine-font-family-monospace)" } }}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button onClick={save}>{t("Save")}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
