// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Notenschlüssel eines Bereichs bearbeiten (gilt für alle, die die Übersicht sehen).
import { useEffect, useState } from "react";
import {
  ActionIcon,
  Button,
  Group,
  Modal,
  NumberInput,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { IconPlus, IconTrash } from "@tabler/icons-react";
import { notifications } from "@mantine/notifications";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { GradeScaleStep, gradeOverviewKey, saveGradeScale } from "./grades-service";

/** Vorlagen für den Schnellstart. */
const PRESETS: { label: string; scale: GradeScaleStep[] }[] = [
  {
    label: "1–6",
    scale: [
      { label: "1", min: 85 },
      { label: "2", min: 70 },
      { label: "3", min: 55 },
      { label: "4", min: 40 },
      { label: "5", min: 20 },
      { label: "6", min: 0 },
    ],
  },
  {
    label: "15–0",
    scale: [
      { label: "15", min: 95 },
      { label: "14", min: 90 },
      { label: "13", min: 85 },
      { label: "12", min: 80 },
      { label: "11", min: 75 },
      { label: "10", min: 70 },
      { label: "9", min: 65 },
      { label: "8", min: 60 },
      { label: "7", min: 55 },
      { label: "6", min: 50 },
      { label: "5", min: 45 },
      { label: "4", min: 40 },
      { label: "3", min: 33 },
      { label: "2", min: 27 },
      { label: "1", min: 20 },
      { label: "0", min: 0 },
    ],
  },
  {
    label: "A–F",
    scale: [
      { label: "A", min: 90 },
      { label: "B", min: 80 },
      { label: "C", min: 70 },
      { label: "D", min: 60 },
      { label: "F", min: 0 },
    ],
  },
  {
    label: "✓ / ✗",
    scale: [
      { label: "✓", min: 50 },
      { label: "✗", min: 0 },
    ],
  },
];

type Props = {
  opened: boolean;
  onClose: () => void;
  spaceId: string;
  scale: GradeScaleStep[];
  isDefault: boolean;
};

export default function GradeScaleModal({ opened, onClose, spaceId, scale, isDefault }: Props) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [steps, setSteps] = useState<GradeScaleStep[]>(scale);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (opened) setSteps(scale);
  }, [opened, scale]);

  const update = (i: number, patch: Partial<GradeScaleStep>) =>
    setSteps((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const save = async (value: GradeScaleStep[] | null) => {
    setSaving(true);
    try {
      await saveGradeScale(spaceId, value);
      await queryClient.invalidateQueries({ queryKey: gradeOverviewKey(spaceId) });
      notifications.show({ message: t("Grading scale saved") });
      onClose();
    } catch {
      notifications.show({ message: t("Could not save the grading scale"), color: "red" });
    } finally {
      setSaving(false);
    }
  };

  const valid = steps.length > 0 && steps.every((s) => s.label.trim() && s.min >= 0 && s.min <= 100);

  return (
    <Modal opened={opened} onClose={onClose} title={t("Grading scale")} size="md">
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          {t("From which percentage of the points a grade is given. Applies to this space for everyone who sees the grade overview.")}
        </Text>
        <Group gap="xs">
          <Text size="sm">{t("Templates")}:</Text>
          {PRESETS.map((p) => (
            <Button key={p.label} size="compact-xs" variant="light" onClick={() => setSteps(p.scale)}>
              {p.label}
            </Button>
          ))}
        </Group>
        {[...steps]
          .map((s, i) => ({ s, i }))
          .sort((a, b) => b.s.min - a.s.min)
          .map(({ s, i }) => (
            <Group key={i} gap="xs" wrap="nowrap">
              <TextInput
                aria-label={t("Grade")}
                w={90}
                value={s.label}
                maxLength={20}
                onChange={(e) => update(i, { label: e.currentTarget.value })}
              />
              <Text size="sm">{t("from")}</Text>
              <NumberInput
                aria-label={t("Percent")}
                w={110}
                min={0}
                max={100}
                decimalScale={1}
                suffix=" %"
                value={s.min}
                onChange={(v) => update(i, { min: Number(v) || 0 })}
              />
              <ActionIcon
                variant="subtle"
                color="red"
                aria-label={t("Delete")}
                onClick={() => setSteps((x) => x.filter((_, j) => j !== i))}
                disabled={steps.length <= 1}
              >
                <IconTrash size={16} />
              </ActionIcon>
            </Group>
          ))}
        <Button
          variant="subtle"
          size="compact-sm"
          leftSection={<IconPlus size={14} />}
          onClick={() => setSteps((s) => [...s, { label: "", min: 0 }])}
          style={{ alignSelf: "flex-start" }}
        >
          {t("Add grade")}
        </Button>
        <Group justify="space-between" mt="sm">
          <Button variant="subtle" color="gray" onClick={() => save(null)} disabled={saving || isDefault}>
            {t("Reset to default")}
          </Button>
          <Group gap="xs">
            <Button variant="default" onClick={onClose}>
              {t("Cancel")}
            </Button>
            <Button onClick={() => save(steps)} loading={saving} disabled={!valid}>
              {t("Save")}
            </Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  );
}
