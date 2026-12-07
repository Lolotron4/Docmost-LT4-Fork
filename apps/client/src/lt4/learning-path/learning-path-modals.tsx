// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Lernpfade: Einstellungen, Fortschritt der Lernenden, Menüeintrag, Schloss in der Seitenleiste.
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Group,
  Loader,
  Menu,
  Modal,
  NumberInput,
  ScrollArea,
  Select,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { IconCheck, IconKey, IconLock, IconRefresh, IconRoute, IconSearch } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useAtom, useSetAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import {
  deleteLearningPath,
  errorMessage,
  formatPercent,
  getLearningPathConfig,
  getLearningPathProgress,
  ILearningPathRule,
  ILearningPathSettings,
  invalidateLearningPaths,
  LearningPathRuleType,
  PROGRESS_KEY,
  resetLearningPath,
  saveLearningPath,
  setLearningPathUnlock,
  useLearningPathPageState,
  useLearningPathSpaceState,
} from "./learning-path-service";
import { learningPathModalAtom, stepTitle } from "./learning-path-ui";

const DEFAULT_SETTINGS: ILearningPathSettings = {
  defaultRule: { type: "score", minPercent: 60 },
  steps: {},
  includeWriters: false,
};

/** Dialoge einmal pro Seite einhängen (in full-editor). */
export function LearningPathModals() {
  const [modal, setModal] = useAtom(learningPathModalAtom);
  const close = () => setModal(null);
  return (
    <>
      {modal?.kind === "settings" && <SettingsModal pageId={modal.pageId} onClose={close} />}
      {modal?.kind === "progress" && <ProgressModal pathId={modal.pathId} onClose={close} />}
    </>
  );
}

/** Eintrag im Seitenmenü "…". */
export function LearningPathMenuItem({ pageId, readOnly }: { pageId?: string; readOnly: boolean }) {
  const { t } = useTranslation();
  const setModal = useSetAtom(learningPathModalAtom);
  const { data } = useLearningPathPageState(pageId);
  if (!pageId) return null;
  const path = data?.path;
  // Auf einem Schritt öffnet der Eintrag die Einstellungen der Startseite
  const target = path && data?.role !== "start" ? path.parent.id : pageId;
  const allowed = path ? !!data?.canManage : !readOnly;
  if (!allowed) return null;
  return (
    <Menu.Item leftSection={<IconRoute size={16} />} onClick={() => setModal({ kind: "settings", pageId: target })}>
      {path ? t("Learning path settings") : t("Create learning path")}
    </Menu.Item>
  );
}

/** Schloss / Haken hinter dem Seitentitel in der Seitenleiste. */
export function LearningPathTreeIcon({ pageId, spaceId }: { pageId: string; spaceId?: string }) {
  const { t } = useTranslation();
  const { data } = useLearningPathSpaceState(spaceId);
  if (!data) return null;
  if (data.locked.includes(pageId)) {
    return (
      <Tooltip label={t("Locked in the learning path")} withArrow>
        <IconLock size={13} style={{ flexShrink: 0, marginLeft: 4, opacity: 0.6 }} aria-label={t("Locked")} />
      </Tooltip>
    );
  }
  if (data.passed.includes(pageId)) {
    return <IconCheck size={13} color="var(--mantine-color-green-6)" style={{ flexShrink: 0, marginLeft: 4 }} aria-label={t("Completed")} />;
  }
  if (data.parents.includes(pageId)) {
    return (
      <Tooltip label={t("Learning path")} withArrow>
        <IconRoute size={13} style={{ flexShrink: 0, marginLeft: 4, opacity: 0.6 }} aria-label={t("Learning path")} />
      </Tooltip>
    );
  }
  return null;
}

function RuleEditor({
  rule,
  onChange,
  inherit,
}: {
  rule: ILearningPathRule | null;
  onChange: (rule: ILearningPathRule | null) => void;
  /** Mit Option "Wie Standard" (rule = null) */
  inherit?: boolean;
}) {
  const { t } = useTranslation();
  const options = [
    ...(inherit ? [{ value: "inherit", label: t("Like default") }] : []),
    { value: "score", label: t("Minimum score") },
    { value: "answered", label: t("All tasks answered") },
    { value: "done", label: t("Marked as done") },
    { value: "open", label: t("Always open") },
  ];
  return (
    <Group gap="xs" wrap="nowrap">
      <Select
        size="xs"
        data={options}
        value={rule ? rule.type : "inherit"}
        allowDeselect={false}
        w={180}
        onChange={(v) => {
          if (!v || v === "inherit") onChange(null);
          else onChange({ type: v as LearningPathRuleType, minPercent: v === "score" ? (rule?.minPercent ?? 60) : undefined });
        }}
        aria-label={t("Condition")}
      />
      {rule?.type === "score" && (
        <NumberInput
          size="xs"
          w={90}
          min={0}
          max={100}
          suffix=" %"
          value={rule.minPercent ?? 60}
          onChange={(v) => onChange({ type: "score", minPercent: Math.max(0, Math.min(100, Number(v) || 0)) })}
          aria-label={t("Minimum percent")}
        />
      )}
    </Group>
  );
}

function SettingsModal({ pageId, onClose }: { pageId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["lt4-learning-path-config", pageId],
    queryFn: () => getLearningPathConfig(pageId),
    retry: false,
  });
  const [enabled, setEnabled] = useState(true);
  const [settings, setSettings] = useState<ILearningPathSettings>(DEFAULT_SETTINGS);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!data) return;
    setEnabled(data.path ? data.path.enabled : true);
    setSettings(data.path ? data.path.settings : DEFAULT_SETTINGS);
  }, [data]);

  const save = async () => {
    setBusy(true);
    try {
      await saveLearningPath({ pageId, enabled, settings });
      invalidateLearningPaths();
      await refetch();
      notifications.show({ message: t("Learning path saved") });
      onClose();
    } catch (err) {
      notifications.show({ color: "red", message: t(errorMessage(err)) });
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    modals.openConfirmModal({
      title: t("Remove learning path?"),
      children: (
        <Text size="sm">
          {t("All steps become freely accessible again. Progress (done marks and manual unlocks) is deleted. The pages themselves stay.")}
        </Text>
      ),
      labels: { confirm: t("Remove"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: async () => {
        try {
          await deleteLearningPath(pageId);
          invalidateLearningPaths();
          onClose();
        } catch (err) {
          notifications.show({ color: "red", message: t(errorMessage(err)) });
        }
      },
    });

  const setStepRule = (id: string, rule: ILearningPathRule | null) =>
    setSettings((s) => {
      const steps = { ...s.steps };
      if (rule) steps[id] = rule;
      else delete steps[id];
      return { ...s, steps };
    });

  return (
    <Modal opened onClose={onClose} size="xl" title={<Group gap={8}><IconRoute size={18} /><Text fw={600}>{t("Learning path")}</Text></Group>}>
      {isLoading && <Loader size="sm" />}
      {error && <Alert color="red">{t(errorMessage(error))}</Alert>}
      {data && (
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            {t("The sub-pages of this page are the steps, in the order of the sidebar. Step 1 is always open; every further step is unlocked once its condition in the previous step is met. Sub-pages of a step are locked together with it.")}
          </Text>
          <Switch checked={enabled} onChange={(e) => setEnabled(e.currentTarget.checked)} label={t("Learning path active")} />
          <div>
            <Text size="sm" fw={500} mb={4}>
              {t("Default condition for the next step")}
            </Text>
            <RuleEditor rule={settings.defaultRule} onChange={(r) => r && setSettings((s) => ({ ...s, defaultRule: r }))} />
            <Text size="xs" c="dimmed" mt={4}>
              {t("Counts the points of the task blocks (cloze, quiz, matching, free text, math tasks …) that are saved per person or group. Without tasks, “Marked as done” applies.")}
            </Text>
          </div>

          {data.steps.length === 0 ? (
            <Alert color="blue" icon={<IconRoute size={16} />}>
              {t("This page has no sub-pages yet. Create one sub-page per step – you can also save the learning path now and add steps later.")}
            </Alert>
          ) : (
            <ScrollArea.Autosize mah={360}>
              <Table verticalSpacing={6} striped>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th w={40}>#</Table.Th>
                    <Table.Th>{t("Path step")}</Table.Th>
                    <Table.Th w={110}>{t("Tasks")}</Table.Th>
                    <Table.Th>{t("Unlocks when")}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {data.steps.map((s, i) => (
                    <Table.Tr key={s.pageId}>
                      <Table.Td>{i + 1}</Table.Td>
                      <Table.Td>
                        <Text size="sm" lineClamp={1}>
                          {s.icon ? `${s.icon} ` : ""}
                          {stepTitle(s, t)}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="xs" c="dimmed">
                          {s.tasks ? t("Tasks: {{count}} · {{points}} P.", { count: s.tasks, points: s.maxPoints }) : t("none")}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        {i === 0 ? (
                          <Text size="xs" c="dimmed">
                            {t("Always open (first step)")}
                          </Text>
                        ) : (
                          <RuleEditor inherit rule={settings.steps[s.pageId] ?? null} onChange={(r) => setStepRule(s.pageId, r)} />
                        )}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </ScrollArea.Autosize>
          )}

          <Checkbox
            checked={settings.includeWriters}
            onChange={(e) => {
              const checked = e.currentTarget.checked;
              setSettings((s) => ({ ...s, includeWriters: checked }));
            }}
            label={t("Also applies to people who can edit")}
            description={t("Turn on if learners may edit in this space. Then only space admins, workspace admins and the creator of the learning path see all steps.")}
          />

          <Group justify="space-between">
            {data.path ? (
              <Button variant="subtle" color="red" onClick={remove}>
                {t("Remove learning path")}
              </Button>
            ) : (
              <span />
            )}
            <Group gap="xs">
              <Button variant="default" onClick={onClose}>
                {t("Cancel")}
              </Button>
              <Button onClick={save} loading={busy}>
                {data.path ? t("Save") : t("Create learning path")}
              </Button>
            </Group>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}

function ProgressModal({ pathId, onClose }: { pathId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: [PROGRESS_KEY, pathId],
    queryFn: () => getLearningPathProgress(pathId),
    retry: false,
  });

  const people = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.people ?? []).filter((p) => !q || p.name.toLowerCase().includes(q));
  }, [data, search]);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      invalidateLearningPaths();
      await refetch();
    } catch (err) {
      notifications.show({ color: "red", message: t(errorMessage(err)) });
    }
  };

  const confirmReset = (userId: string | undefined, name?: string) =>
    modals.openConfirmModal({
      title: name ? t("Reset progress of {{name}}?", { name }) : t("Reset progress of everyone?"),
      children: (
        <Text size="sm">
          {t("Deletes the done marks and manual unlocks. Answers in the task blocks stay and still count.")}
        </Text>
      ),
      labels: { confirm: t("Reset"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: () => run(() => resetLearningPath({ pathId, userId })),
    });

  return (
    <Modal opened onClose={onClose} size="90%" title={<Group gap={8}><IconRoute size={18} /><Text fw={600}>{t("Learning path progress")}</Text></Group>}>
      {isLoading && <Loader size="sm" />}
      {error && <Alert color="red">{t(errorMessage(error))}</Alert>}
      {data && (
        <Stack gap="sm">
          <Group justify="space-between">
            <TextInput
              size="xs"
              placeholder={t("Search")}
              leftSection={<IconSearch size={14} />}
              value={search}
              onChange={(e) => setSearch(e.currentTarget.value)}
              w={240}
            />
            <Group gap="xs">
              <Button size="xs" variant="default" leftSection={<IconRefresh size={14} />} loading={isFetching} onClick={() => refetch()}>
                {t("Refresh")}
              </Button>
              <Button size="xs" variant="subtle" color="red" onClick={() => confirmReset(undefined)}>
                {t("Reset all")}
              </Button>
            </Group>
          </Group>
          <Text size="xs" c="dimmed">
            {t("Click a locked step to unlock it for one person (e.g. after sick leave).")}
          </Text>
          {data.people.length === 0 ? (
            <Text size="sm" c="dimmed">
              {t("No learners in this space yet. People who can edit the start page are teachers and not listed.")}
            </Text>
          ) : (
            <ScrollArea>
              <Table striped highlightOnHover withColumnBorders verticalSpacing={4} style={{ minWidth: 300 + data.steps.length * 110 }}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{t("Person")}</Table.Th>
                    {data.steps.map((s, i) => (
                      <Table.Th key={s.pageId} style={{ textAlign: "center" }}>
                        <Tooltip label={stepTitle(s, t)} withArrow>
                          <Text size="xs" fw={600} lineClamp={2}>
                            {i + 1}. {stepTitle(s, t)}
                          </Text>
                        </Tooltip>
                      </Table.Th>
                    ))}
                    <Table.Th w={40} />
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {people.map((p) => (
                    <Table.Tr key={p.id}>
                      <Table.Td>
                        <Group gap={6} wrap="nowrap">
                          <CustomAvatar avatarUrl={p.avatarUrl} name={p.name} size={22} />
                          <Text size="sm" lineClamp={1}>
                            {p.name}
                          </Text>
                        </Group>
                      </Table.Td>
                      {p.steps.map((c, i) => {
                        const stats = c.stats;
                        const pct = stats?.blocks ? formatPercent(stats.percent) : null;
                        let badge: React.ReactNode;
                        if (!c.unlocked) {
                          badge = (
                            <Badge color="gray" variant="light" leftSection={<IconLock size={10} />}>
                              {t("Locked")}
                            </Badge>
                          );
                        } else if (c.passed) {
                          badge = (
                            <Badge color="green" leftSection={c.override ? <IconKey size={10} /> : <IconCheck size={10} />}>
                              {pct ?? t("Done")}
                            </Badge>
                          );
                        } else {
                          badge = (
                            <Badge color="blue" variant="light" leftSection={c.override ? <IconKey size={10} /> : undefined}>
                              {pct ?? t("Open")}
                            </Badge>
                          );
                        }
                        const canUnlock = i > 0;
                        return (
                          <Table.Td key={c.pageId} style={{ textAlign: "center" }}>
                            {canUnlock ? (
                              <Menu withinPortal position="bottom" shadow="md">
                                <Menu.Target>
                                  <UnstyledButton aria-label={t("Options")}>{badge}</UnstyledButton>
                                </Menu.Target>
                                <Menu.Dropdown>
                                  {c.override ? (
                                    <Menu.Item
                                      leftSection={<IconLock size={14} />}
                                      onClick={() => run(() => setLearningPathUnlock({ pathId, pageId: c.pageId, userId: p.id, unlocked: false }))}
                                    >
                                      {t("Withdraw manual unlock")}
                                    </Menu.Item>
                                  ) : (
                                    <Menu.Item
                                      leftSection={<IconKey size={14} />}
                                      disabled={c.unlocked}
                                      onClick={() => run(() => setLearningPathUnlock({ pathId, pageId: c.pageId, userId: p.id, unlocked: true }))}
                                    >
                                      {t("Unlock for {{name}}", { name: p.name })}
                                    </Menu.Item>
                                  )}
                                </Menu.Dropdown>
                              </Menu>
                            ) : (
                              badge
                            )}
                            {stats && stats.pending > 0 && (
                              <Text size="10px" c="orange">
                                {t("{{count}} waiting for feedback", { count: stats.pending })}
                              </Text>
                            )}
                          </Table.Td>
                        );
                      })}
                      <Table.Td>
                        <Tooltip label={t("Reset path progress")} withArrow>
                          <UnstyledButton onClick={() => confirmReset(p.id, p.name)} aria-label={t("Reset path progress")}>
                            <IconRefresh size={14} />
                          </UnstyledButton>
                        </Tooltip>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                  <Table.Tr>
                    <Table.Td>
                      <Text size="xs" fw={600}>
                        {t("Completed")}
                      </Text>
                    </Table.Td>
                    {data.steps.map((s, i) => (
                      <Table.Td key={s.pageId} style={{ textAlign: "center" }}>
                        <Text size="xs" fw={600}>
                          {data.people.filter((p) => p.steps[i]?.passed).length} / {data.people.length}
                        </Text>
                      </Table.Td>
                    ))}
                    <Table.Td />
                  </Table.Tr>
                </Table.Tbody>
              </Table>
            </ScrollArea>
          )}
        </Stack>
      )}
    </Modal>
  );
}
