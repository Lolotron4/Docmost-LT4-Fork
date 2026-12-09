// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Aktuelle Schaltung als eigenen Baustein in der Bibliothek speichern. Web + App. */
import { useMemo, useState } from "react";
import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Modal,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useTranslation } from "react-i18next";
import { IconArrowDown, IconArrowUp } from "@tabler/icons-react";
import {
  type CircuitChipDef,
  type CircuitElement,
  BUILTIN_CHIPS,
  customChipPins,
} from "@docmost/editor-ext";
import type { ChipLibraryApi, ChipLibraryItem } from "./circuit-block";

export default function ChipSaveModal(props: {
  opened: boolean;
  elements: CircuitElement[];
  chips: Record<string, CircuitChipDef>;
  library: ChipLibraryApi;
  /** vorhandenen Baustein ändern statt neu anlegen */
  existing?: ChipLibraryItem;
  onClose: () => void;
  onSaved: (def: CircuitChipDef) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(props.existing?.name ?? "");
  const [description, setDescription] = useState(
    props.existing?.description ?? "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Pin-Reihenfolge: gespeicherte Reihenfolge oder automatisch nach Lage
  const [order, setOrder] = useState<string[] | undefined>(() => {
    const saved = props.existing?.definition.pinOrder;
    return saved?.length ? saved : undefined;
  });
  const pins = useMemo(
    () => customChipPins(props.elements, order),
    [props.elements, order],
  );
  const move = (k: number, d: -1 | 1) => {
    const ids = pins.map((p) => p.id);
    const j = k + d;
    if (j < 0 || j >= ids.length) return;
    [ids[k], ids[j]] = [ids[j], ids[k]];
    setOrder(ids);
  };
  // DIP-Ansicht: links 1…n/2 von oben, rechts weiter von unten
  // ungerade Anzahl: das Gehäuse bekommt einen freien Pin (rechts oben)
  const total = pins.length + (pins.length % 2);
  const half = total / 2;
  const rows = Array.from({ length: half }, (_, r) => ({ l: r, r: total - 1 - r }));
  const dupes = pins
    .map((p) => p.label)
    .filter((l, i, all) => all.indexOf(l) !== i);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      // verwendete eigene Bausteine mitnehmen
      const used: Record<string, CircuitChipDef> = {};
      for (const el of props.elements) {
        if (
          el.type !== "chip" ||
          !el.chip ||
          BUILTIN_CHIPS.some((b) => b.id === el.chip)
        )
          continue;
        const def = props.chips[el.chip];
        if (def) used[def.id] = def;
      }
      // Ein Baustein darf sich nicht selbst enthalten
      if (props.existing) delete used[props.existing.definition.id];
      const input = {
        name: name.trim(),
        description: description.trim(),
        definition: {
          elements: props.elements,
          chips: used,
          ...(order ? { pinOrder: pins.map((p) => p.id) } : {}),
        },
      };
      const def =
        props.existing && props.library.update
          ? await props.library.update({ id: props.existing.id, ...input })
          : await props.library.save(input);
      props.onSaved(def);
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || t("Could not save"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      opened={props.opened}
      onClose={props.onClose}
      title={props.existing ? t("Save chip") : t("Save as chip")}
      size="md"
    >
      <Stack gap="sm">
        <TextInput
          label={t("Name")}
          placeholder={t("e.g. Half adder")}
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.currentTarget.value)}
          data-autofocus
        />
        <TextInput
          label={t("Description")}
          value={description}
          maxLength={200}
          onChange={(e) => setDescription(e.currentTarget.value)}
        />
        <div>
          <Group justify="space-between" mb={4}>
            <Text size="sm" fw={500}>
              {t("Pins ({{count}})", { count: pins.length })}
            </Text>
            {order && (
              <Button
                size="compact-xs"
                variant="subtle"
                onClick={() => setOrder(undefined)}
              >
                {t("Automatic order")}
              </Button>
            )}
          </Group>
          <Group align="flex-start" gap="lg" wrap="nowrap">
            <Stack gap={2} style={{ minWidth: 150 }}>
              {pins.map((p, k) => (
                <Group key={p.id} gap={4} wrap="nowrap">
                  <Text size="sm" w={24} ta="right" c="dimmed">
                    {k + 1}
                  </Text>
                  <Text size="sm" fw={500} style={{ flex: 1 }}>
                    {p.label}
                  </Text>
                  <ActionIcon
                    size="sm"
                    variant="subtle"
                    color="gray"
                    disabled={k === 0}
                    onClick={() => move(k, -1)}
                    aria-label={t("Move up")}
                  >
                    <IconArrowUp size={14} />
                  </ActionIcon>
                  <ActionIcon
                    size="sm"
                    variant="subtle"
                    color="gray"
                    disabled={k === pins.length - 1}
                    onClick={() => move(k, 1)}
                    aria-label={t("Move down")}
                  >
                    <IconArrowDown size={14} />
                  </ActionIcon>
                </Group>
              ))}
            </Stack>
            <div
              style={{
                border: "2px solid var(--mantine-color-default-border)",
                borderRadius: 6,
                padding: "6px 8px",
                minWidth: 150,
              }}
            >
              <Text size="xs" c="dimmed" ta="center" mb={2}>
                {name.trim() || t("Chip")}
              </Text>
              {rows.map((row) => (
                <Group
                  key={row.l}
                  justify="space-between"
                  gap={12}
                  wrap="nowrap"
                >
                  <Text size="xs">
                    <Text span c="dimmed" size="xs">
                      {row.l + 1}
                    </Text>{" "}
                    {pins[row.l]?.label}
                  </Text>
                  <Text size="xs" ta="right">
                    {pins[row.r]?.label ?? "–"}{" "}
                    <Text span c="dimmed" size="xs">
                      {row.r + 1}
                    </Text>
                  </Text>
                </Group>
              ))}
            </div>
          </Group>
          <Text size="xs" c="dimmed" mt={4}>
            {t(
              "Pins 1 to {{half}} are on the left from the top, the others on the right from the bottom (like a real chip).",
              { half },
            )}
          </Text>
        </div>
        {dupes.length > 0 && (
          <Alert color="orange" variant="light">
            {t("Pin names must be unique: {{names}}", {
              names: [...new Set(dupes)].join(", "),
            })}
          </Alert>
        )}
        <Text size="xs" c="dimmed">
          {props.library.scopeHint ??
            t(
              "The chip is saved in the shared library of this workspace. Everyone can use it in their circuits.",
            )}
        </Text>
        {error && (
          <Alert color="red" variant="light">
            {error}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={props.onClose}>
            {t("Cancel")}
          </Button>
          <Button
            onClick={save}
            loading={busy}
            disabled={!name.trim() || !pins.length || dupes.length > 0}
          >
            {t("Save")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
