// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Aktuelle Schaltung als eigenen Baustein in der Bibliothek speichern. Web + App. */
import { useMemo, useState } from "react";
import {
  Alert,
  Button,
  Group,
  Modal,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useTranslation } from "react-i18next";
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
  const pins = useMemo(() => customChipPins(props.elements), [props.elements]);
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
        definition: { elements: props.elements, chips: used },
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
          <Text size="sm" fw={500} mb={4}>
            {t("Pins ({{count}})", { count: pins.length })}
          </Text>
          <Text size="sm" c="dimmed">
            {pins.map((p, i) => `${i + 1}: ${p.label}`).join(" · ")}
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
