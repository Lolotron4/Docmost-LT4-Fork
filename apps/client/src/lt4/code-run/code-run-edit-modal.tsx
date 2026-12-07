// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Einstellungen des Code-Blocks: Titel, Sprache, vorgegebene Eingaben,
 * Zeitlimit, was Lesende dürfen, und eine Aufgabe mit erwarteter Ausgabe.
 * Wird auch von der LT4-Docs-App genutzt (nur relative Importe).
 */
import { useState } from "react";
import { Button, Group, Modal, SegmentedControl, Select, Stack, Switch, Tabs, Text, Textarea, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";
import {
  CODE_RUN_TIME_LIMITS,
  normalizeCodeRunLanguage,
  normalizeCodeRunSettings,
  normalizeCodeRunTask,
  type CodeRunAttributes,
  type CodeRunCompare,
  type CodeRunLanguage,
} from "@docmost/editor-ext";

type Props = {
  opened: boolean;
  attrs: CodeRunAttributes;
  /** Ausgabe des letzten erfolgreichen Laufs (zum Übernehmen als Lösung) */
  lastOutput: string | null;
  onClose: () => void;
  onSave: (next: Partial<CodeRunAttributes>) => void;
};

export default function CodeRunEditModal({ opened, attrs, lastOutput, onClose, onSave }: Props) {
  const { t } = useTranslation();
  const s0 = normalizeCodeRunSettings(attrs.settings);
  const t0 = normalizeCodeRunTask(attrs.task);
  const [title, setTitle] = useState(attrs.title || "");
  const [language, setLanguage] = useState<CodeRunLanguage>(normalizeCodeRunLanguage(attrs.language));
  const [stdin, setStdin] = useState(attrs.stdin || "");
  const [settings, setSettings] = useState(s0);
  const [instruction, setInstruction] = useState(t0.instruction);
  const [expected, setExpected] = useState(t0.expectedOutput);
  const [compare, setCompare] = useState<CodeRunCompare>(t0.compare);

  const save = () =>
    onSave({
      title: title.trim(),
      language,
      stdin,
      settings,
      task: { instruction, expectedOutput: expected, compare },
    });

  return (
    <Modal opened={opened} onClose={onClose} title={t("Code block settings")} size="lg">
      <Tabs defaultValue="general">
        <Tabs.List mb="md">
          <Tabs.Tab value="general">{t("General")}</Tabs.Tab>
          <Tabs.Tab value="task">{t("Task")}</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="general">
          <Stack gap="md">
            <TextInput
              label={t("Title")}
              placeholder={t("e.g. Exercise 1: Multiplication table")}
              value={title}
              onChange={(e) => setTitle(e.currentTarget.value)}
              data-autofocus
            />
            <div>
              <Text size="sm" fw={500} mb={4}>
                {t("Language")}
              </Text>
              <SegmentedControl
                value={language}
                onChange={(v) => setLanguage(v as CodeRunLanguage)}
                data={[
                  { value: "python", label: "Python" },
                  { value: "javascript", label: "JavaScript" },
                ]}
              />
            </div>
            <Textarea
              label={t("Preset inputs")}
              description={t("One per line. input() / prompt() take them in order; if they run out, the program asks.")}
              value={stdin}
              onChange={(e) => setStdin(e.currentTarget.value)}
              autosize
              minRows={2}
              maxRows={8}
              styles={{ input: { fontFamily: "var(--mantine-font-family-monospace)" } }}
            />
            <Select
              label={t("Time limit")}
              description={t("Stops endless loops automatically.")}
              value={String(settings.timeLimitSec)}
              onChange={(v) => v && setSettings({ ...settings, timeLimitSec: Number(v) })}
              data={CODE_RUN_TIME_LIMITS.map((n) => ({
                value: String(n),
                label: n < 60 ? t("{{n}} seconds", { n }) : t("{{n}} minutes", { n: n / 60 }),
              }))}
              allowDeselect={false}
              comboboxProps={{ withinPortal: true }}
            />
            <Switch
              label={t("Readers may change the code")}
              description={t("Everyone gets their own copy to try things out; it is saved only in their browser.")}
              checked={settings.readerEdit}
              onChange={(e) => setSettings({ ...settings, readerEdit: e.currentTarget.checked })}
            />
            <Switch
              label={t("Show line numbers")}
              checked={settings.lineNumbers}
              onChange={(e) => setSettings({ ...settings, lineNumbers: e.currentTarget.checked })}
            />
            <Switch
              label={t("Hide code for readers")}
              description={t("Readers only see the Run button and the output (they can show the code).")}
              checked={settings.hideCode}
              onChange={(e) => setSettings({ ...settings, hideCode: e.currentTarget.checked })}
            />
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="task">
          <Stack gap="md">
            <Textarea
              label={t("Instructions")}
              placeholder={t("e.g. Complete the program so that it prints the 7 times table.")}
              value={instruction}
              onChange={(e) => setInstruction(e.currentTarget.value)}
              autosize
              minRows={2}
              maxRows={6}
            />
            <Textarea
              label={t("Expected output")}
              description={t("If filled in, the output is checked after every run (correct / not yet). Leave empty for no check.")}
              value={expected}
              onChange={(e) => setExpected(e.currentTarget.value)}
              autosize
              minRows={3}
              maxRows={12}
              styles={{ input: { fontFamily: "var(--mantine-font-family-monospace)" } }}
            />
            {lastOutput !== null && (
              <Group>
                <Button size="xs" variant="light" onClick={() => setExpected(lastOutput)}>
                  {t("Use the output of the last run")}
                </Button>
              </Group>
            )}
            <Select
              label={t("Comparison")}
              value={compare}
              onChange={(v) => v && setCompare(v as CodeRunCompare)}
              data={[
                { value: "trim", label: t("Same lines (ignores spaces at line ends and empty lines at the end)") },
                { value: "exact", label: t("Exactly the same") },
                { value: "contains", label: t("Output contains the expected text") },
              ]}
              allowDeselect={false}
              comboboxProps={{ withinPortal: true }}
            />
            <Text size="xs" c="dimmed">
              {t("Tip: write the solution first, run it, then click “Use the output of the last run”. Afterwards replace the code with the starting code for your students.")}
            </Text>
          </Stack>
        </Tabs.Panel>
      </Tabs>

      <Group justify="flex-end" mt="lg">
        <Button variant="default" onClick={onClose}>
          {t("Cancel")}
        </Button>
        <Button onClick={save}>{t("Save")}</Button>
      </Group>
    </Modal>
  );
}
