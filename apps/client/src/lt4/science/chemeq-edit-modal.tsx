// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Einstellungen des Reaktionsgleichungs-Blocks (Web + App, nur relative Importe). */
import { useMemo, useState } from "react";
import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Menu,
  Modal,
  Paper,
  ScrollArea,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
  Tooltip,
} from "@mantine/core";
import { IconArrowDown, IconArrowUp, IconPlus, IconTrash, IconWand } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  CHEM_EQ_EXAMPLES,
  type ChemEqAttributes,
  type ChemEqItem,
  balanceEquation,
  balanceReport,
  defaultChemEqItem,
  formatEquation,
  normalizeChemEqItems,
  normalizeSciSaveMode,
  parseEquation,
} from "@docmost/editor-ext";
import { EquationView } from "./chem-formula";
import type { LoadGroups } from "./sci-task";
import SciTaskSettings, { type SciTaskSettingsValue } from "./sci-task-settings";

export default function ChemEqEditModal(props: {
  opened: boolean;
  attrs: ChemEqAttributes;
  loadGroups?: LoadGroups;
  onClose: () => void;
  onSave: (next: Partial<ChemEqAttributes>) => void;
}) {
  const { t } = useTranslation();
  const { attrs } = props;
  const [title, setTitle] = useState(attrs.title ?? "");
  const [prompt, setPrompt] = useState(attrs.prompt ?? "");
  const [items, setItems] = useState<ChemEqItem[]>(() => normalizeChemEqItems(attrs.equations));
  const [showBalance, setShowBalance] = useState(attrs.showBalance !== false);
  const [showMolarMass, setShowMolarMass] = useState(!!attrs.showMolarMass);
  const [showStoich, setShowStoich] = useState(!!attrs.showStoich);
  const [requireMinimal, setRequireMinimal] = useState(attrs.requireMinimal !== false);
  const [settings, setSettings] = useState<SciTaskSettingsValue>({
    saveMode: normalizeSciSaveMode(attrs.saveMode),
    groupIds: Array.isArray(attrs.groupIds) ? attrs.groupIds : [],
    allowCheck: attrs.allowCheck !== false,
    allowSolution: !!attrs.allowSolution,
  });
  const hasTask = items.some((i) => i.task);

  const update = (id: string, patch: Partial<ChemEqItem>) =>
    setItems((l) => l.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  const move = (idx: number, dir: -1 | 1) =>
    setItems((l) => {
      const n = [...l];
      const j = idx + dir;
      if (j < 0 || j >= n.length) return l;
      [n[idx], n[j]] = [n[j], n[idx]];
      return n;
    });

  return (
    <Modal opened={props.opened} onClose={props.onClose} size="xl" title={t("Chemical equations")} centered>
      <Stack gap="sm">
        <TextInput label={t("Title")} placeholder={t("Chemical equations")} value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
        <Textarea
          label={t("Instructions")}
          placeholder={t("e.g. Balance the equations.")}
          autosize
          minRows={1}
          value={prompt}
          onChange={(e) => setPrompt(e.currentTarget.value)}
        />
        <Text size="xs" c="dimmed">
          {t(
            "Write equations like 2 H2 + O2 -> 2 H2O. Charges with ^ (SO4^2-, Fe^3+, e-), states in brackets (aq), (s), (l), (g), equilibrium with <=>, catalyst with ->[Pt], hydrates with · or *.",
          )}
        </Text>
        <ScrollArea.Autosize mah={420} type="auto" offsetScrollbars>
          <Stack gap="xs">
            {items.map((it, idx) => (
              <EquationEditor
                key={it.id}
                item={it}
                first={idx === 0}
                last={idx === items.length - 1}
                onChange={(p) => update(it.id, p)}
                onMove={(d) => move(idx, d)}
                onDelete={() => setItems((l) => l.filter((x) => x.id !== it.id))}
              />
            ))}
          </Stack>
        </ScrollArea.Autosize>
        <Group gap="xs">
          <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={() => setItems((l) => [...l, defaultChemEqItem("")])}>
            {t("Add equation")}
          </Button>
          <Menu withinPortal position="bottom-start">
            <Menu.Target>
              <Button size="xs" variant="default">
                {t("Examples")}
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              {CHEM_EQ_EXAMPLES.map((ex) => (
                <Menu.Item key={ex.text} onClick={() => setItems((l) => [...l.filter((x) => x.text.trim()), { ...defaultChemEqItem(ex.text), label: ex.label }])}>
                  {ex.label}
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
        </Group>

        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          <Switch
            label={t("Readers see the atom balance")}
            description={t("A table with the atoms on both sides (also with their own coefficients).")}
            checked={showBalance}
            onChange={(e) => setShowBalance(e.currentTarget.checked)}
          />
          <Switch label={t("Show molar masses")} checked={showMolarMass} onChange={(e) => setShowMolarMass(e.currentTarget.checked)} />
          <Switch
            label={t("Amount calculator")}
            description={t("Enter the mass of one substance, see amount and mass of all others.")}
            checked={showStoich}
            onChange={(e) => setShowStoich(e.currentTarget.checked)}
          />
          {hasTask && (
            <Switch
              label={t("Require smallest whole numbers")}
              description={t("Otherwise every multiple that balances counts as correct.")}
              checked={requireMinimal}
              onChange={(e) => setRequireMinimal(e.currentTarget.checked)}
            />
          )}
        </SimpleGrid>
        {hasTask && <SciTaskSettings value={settings} onChange={setSettings} loadGroups={props.loadGroups} opened={props.opened} />}

        <Group justify="flex-end" mt="xs">
          <Button variant="default" onClick={props.onClose}>
            {t("Cancel")}
          </Button>
          <Button
            onClick={() =>
              props.onSave({
                title: title.trim(),
                prompt,
                equations: items.filter((i) => i.text.trim()),
                showBalance,
                showMolarMass,
                showStoich,
                requireMinimal,
                ...settings,
              })
            }
          >
            {t("Save")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function EquationEditor(props: {
  item: ChemEqItem;
  first: boolean;
  last: boolean;
  onChange: (p: Partial<ChemEqItem>) => void;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const { item } = props;
  const eq = useMemo(() => parseEquation(item.text), [item.text]);
  const report = !eq.error && item.text.trim() ? balanceReport(eq) : null;
  const [problem, setProblem] = useState<string | null>(null);

  const autoBalance = () => {
    const r = balanceEquation(eq);
    if (r.coefs) {
      props.onChange({ text: formatEquation(eq, r.coefs).replace(/→/g, "->").replace(/⇌/g, "<=>") });
      setProblem(null);
    } else {
      setProblem(
        r.problem === "ambiguous"
          ? t("This equation has several independent solutions. Please balance it yourself.")
          : t("This equation cannot be balanced. Check the formulas."),
      );
    }
  };

  return (
    <Paper withBorder p="xs" radius="sm">
      <Group gap="xs" wrap="nowrap" align="start">
        <Stack gap={6} style={{ flex: 1, minWidth: 0 }}>
          <TextInput
            value={item.text}
            placeholder="CH4 + 2 O2 -> CO2 + 2 H2O"
            aria-label={t("Equation")}
            onChange={(e) => {
              props.onChange({ text: e.currentTarget.value });
              setProblem(null);
            }}
            error={item.text.trim() && eq.error ? eq.error : undefined}
            spellCheck={false}
            autoComplete="off"
          />
          {!eq.error && item.text.trim() && (
            <Group gap="xs" wrap="wrap">
              <EquationView eq={eq} />
              {report && (
                <Badge variant="light" color={report.balanced ? "green" : "orange"} tt="none" size="sm">
                  {report.balanced ? t("Balanced") : t("Not balanced")}
                </Badge>
              )}
            </Group>
          )}
          {problem && (
            <Text size="xs" c="orange">
              {problem}
            </Text>
          )}
          <Group gap="sm" wrap="wrap">
            <TextInput
              size="xs"
              style={{ flex: 1, minWidth: 160 }}
              placeholder={t("Label (optional), e.g. Combustion of methane")}
              value={item.label}
              onChange={(e) => props.onChange({ label: e.currentTarget.value })}
            />
            <Switch
              size="sm"
              label={t("Task: fill in coefficients")}
              checked={item.task}
              onChange={(e) => props.onChange({ task: e.currentTarget.checked })}
            />
          </Group>
          {item.task && report && !report.balanced && (
            <Text size="xs" c="orange">
              {t("For a task, enter the balanced equation. Readers see empty boxes instead of the numbers.")}
            </Text>
          )}
        </Stack>
        <Stack gap={2}>
          <Tooltip label={t("Balance automatically")} withArrow>
            <ActionIcon variant="light" onClick={autoBalance} disabled={!!eq.error || !item.text.trim()} aria-label={t("Balance automatically")}>
              <IconWand size={16} />
            </ActionIcon>
          </Tooltip>
          <ActionIcon variant="subtle" color="gray" disabled={props.first} onClick={() => props.onMove(-1)} aria-label={t("Move up")}>
            <IconArrowUp size={16} />
          </ActionIcon>
          <ActionIcon variant="subtle" color="gray" disabled={props.last} onClick={() => props.onMove(1)} aria-label={t("Move down")}>
            <IconArrowDown size={16} />
          </ActionIcon>
          <ActionIcon variant="subtle" color="red" onClick={props.onDelete} aria-label={t("Delete")}>
            <IconTrash size={16} />
          </ActionIcon>
        </Stack>
      </Group>
    </Paper>
  );
}
