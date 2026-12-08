// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Speicherart + Hilfen für Lesende (gemeinsam für Chemie-/Physik-Aufgaben, Web und App). */
import { Fieldset, MultiSelect, Select, SimpleGrid, Stack, Switch } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { SciSaveMode } from "@docmost/editor-ext";
import type { LoadGroups } from "./sci-task";

export type SciTaskSettingsValue = {
  saveMode: SciSaveMode;
  groupIds: string[];
  allowCheck: boolean;
  allowSolution: boolean;
};

export default function SciTaskSettings(props: {
  value: SciTaskSettingsValue;
  onChange: (v: SciTaskSettingsValue) => void;
  loadGroups?: LoadGroups;
  opened: boolean;
}) {
  const { t } = useTranslation();
  const { value, onChange, loadGroups } = props;
  const set = (patch: Partial<SciTaskSettingsValue>) => onChange({ ...value, ...patch });
  const groups = useQuery({
    queryKey: ["lt4-cloze-groups"],
    queryFn: () => loadGroups!(),
    enabled: props.opened && value.saveMode === "group" && !!loadGroups,
  });
  const mode = value.saveMode;
  return (
    <>
      <Fieldset legend={t("Saving answers")}>
        <Stack gap="sm">
          <Select
            value={mode}
            onChange={(v) => v && set({ saveMode: v as SciSaveMode })}
            allowDeselect={false}
            comboboxProps={{ withinPortal: true }}
            data={[
              { value: "person", label: t("Per person (e.g. exercises, tests)") },
              { value: "allEdit", label: t("For everyone: editing (everyone fills in together)") },
              { value: "group", label: t("Per group (e.g. group work)") },
              { value: "none", label: t("Do not save (e.g. repeated practice)") },
              { value: "all", label: t("Do not save – solutions only") },
            ]}
            inputWrapperOrder={["label", "input", "description", "error"]}
            description={
              !loadGroups && mode !== "none" && mode !== "all"
                ? t("In the app, answers stay on this device. On the server this setting applies.")
                : mode === "all"
                  ? t("Nothing is saved. Everyone sees the solution right away, nobody fills anything in.")
                  : mode === "allEdit"
                    ? t("One set of answers that everyone fills in and sees together.")
                    : mode === "group"
                      ? t("Each group shares one set of answers.")
                      : mode === "none"
                        ? t("Answers are cleared when the page is reloaded.")
                        : t("Everyone has their own answers. You see all results via the chart icon.")
            }
          />
          {mode === "group" && loadGroups && (
            <MultiSelect
              label={t("Groups")}
              placeholder={value.groupIds.length ? undefined : t("All groups")}
              inputWrapperOrder={["label", "input", "description", "error"]}
              description={t("Leave empty to allow all groups.")}
              data={(groups.data ?? []).map((g) => ({ value: g.id, label: g.name }))}
              value={value.groupIds}
              onChange={(ids) => set({ groupIds: ids })}
              searchable
              clearable
              comboboxProps={{ withinPortal: true }}
            />
          )}
        </Stack>
      </Fieldset>
      <Fieldset legend={t("Help for readers")}>
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          <Switch label={t("May check their answers")} checked={value.allowCheck} onChange={(e) => set({ allowCheck: e.currentTarget.checked })} />
          <Switch label={t("May show the solution")} checked={value.allowSolution} onChange={(e) => set({ allowSolution: e.currentTarget.checked })} />
        </SimpleGrid>
      </Fieldset>
    </>
  );
}
