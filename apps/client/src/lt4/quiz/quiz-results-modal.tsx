// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Ergebnisse eines Auswahlfragen-Blocks: wie oft welche Antwort gewählt wurde
 * (pro Frage) und eine Tabelle pro Person bzw. Gruppe.
 */
import { Fragment, useState } from "react";
import {
  ActionIcon,
  Badge,
  Box,
  Group,
  Loader,
  Modal,
  Progress,
  Stack,
  Table,
  Tabs,
  Text,
  Tooltip,
} from "@mantine/core";
import {
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconRefresh,
  IconTrash,
  IconUsersGroup,
  IconWorld,
} from "@tabler/icons-react";
import { modals } from "@mantine/modals";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { decodeQuizSelection, quizLetter } from "@docmost/editor-ext";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import { timeAgo } from "@/lib/time";
import { clozeResultsKey, getClozeResults, resetClozeAnswers } from "../cloze/cloze-service";
import clozeClasses from "../cloze/cloze.module.css";
import classes from "./quiz.module.css";

type Props = {
  opened: boolean;
  pageId: string;
  quizId: string;
  title?: string;
  onClose: () => void;
};

export default function QuizResultsModal({ opened, pageId, quizId, title, onClose }: Props) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [tab, setTab] = useState<string | null>("questions");
  const query = useQuery({
    queryKey: clozeResultsKey(pageId, quizId),
    queryFn: () => getClozeResults(pageId, quizId),
    enabled: opened,
  });
  const data = query.data;
  const questions = data?.questions ?? [];
  const total = questions.length;
  const modeRows = (data?.rows ?? []).filter((r) =>
    data?.mode === "group" ? r.kind === "group" : data?.mode === "person" ? r.kind === "person" : true,
  );
  const avg =
    modeRows.length && total
      ? Math.round((modeRows.reduce((s, r) => s + r.correct, 0) / (modeRows.length * total)) * 100)
      : null;

  const remove = (scopeKey: string, name: string | null) =>
    modals.openConfirmModal({
      title: t("Delete answer"),
      children: (
        <Text size="sm">
          {t("Delete the answers of {{name}}? They can then start again.", { name: name || t("Someone") })}
        </Text>
      ),
      labels: { confirm: t("Delete"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: async () => {
        await resetClozeAnswers({ pageId, clozeId: quizId, scopeKey });
        query.refetch();
      },
    });

  // Antwort-Buchstaben je Frage für eine Zeile, z. B. "B" oder "A, C"
  const letters = (answers: string[], qi: number) => {
    const q = questions[qi];
    const picked = decodeQuizSelection(answers)[q.id] ?? [];
    return q.options
      .map((o, i) => (picked.includes(o.id) ? quizLetter(i) : null))
      .filter(Boolean)
      .join(", ");
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      size="xl"
      title={
        <Group gap="xs">
          <Text fw={600}>{t("Results")}</Text>
          {title && <Text c="dimmed">· {title}</Text>}
        </Group>
      }
    >
      {query.isLoading && <Loader size="sm" />}
      {query.isError && <Text c="red">{t("Could not load results.")}</Text>}
      {data && (
        <Stack gap="sm">
          {!data.found && (
            <Text size="sm" c="orange">
              {t("The page has not been saved with these questions yet. Scores appear after saving.")}
            </Text>
          )}
          <Group justify="space-between">
            <Text size="sm" c="dimmed">
              {data.mode === "group"
                ? t("{{count}} groups answered", { count: modeRows.length })
                : t("{{count}} people answered", { count: modeRows.length })}
              {avg !== null && ` · ${t("Average {{percent}} %", { percent: avg })}`}
            </Text>
            <Tooltip label={t("Refresh")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => query.refetch()}>
                <IconRefresh size={16} />
              </ActionIcon>
            </Tooltip>
          </Group>

          <Tabs value={tab} onChange={setTab}>
            <Tabs.List>
              <Tabs.Tab value="questions">{t("Per question")}</Tabs.Tab>
              <Tabs.Tab value="people">
                {data.mode === "group" ? t("Per group") : t("Per person")}
              </Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="questions" pt="sm">
              <Stack gap="md">
                {questions.map((q, qi) => {
                  const correctRows = modeRows.filter((r) => r.results[qi]).length;
                  return (
                    <Box key={q.id}>
                      <Group gap="xs" wrap="nowrap" align="flex-start" mb={4}>
                        <Text fw={700} c="blue">
                          {qi + 1}.
                        </Text>
                        <Text fw={600} style={{ flex: 1, whiteSpace: "pre-wrap" }}>
                          {q.text || t("Question {{n}}", { n: qi + 1 })}
                        </Text>
                        <Badge size="sm" variant="light" color={q.multiple ? "grape" : "blue"} tt="none">
                          {q.multiple ? t("Several answers") : t("One answer")}
                        </Badge>
                      </Group>
                      <Text size="xs" c="dimmed" mb={4}>
                        {t("{{answered}} answered, {{correct}} correct", {
                          answered: q.answered,
                          correct: correctRows,
                        })}
                      </Text>
                      {q.options.map((o, oi) => {
                        const pct = q.answered ? Math.round((o.count / q.answered) * 100) : 0;
                        return (
                          <div key={o.id} className={classes.statRow}>
                            <Group gap={6} wrap="nowrap">
                              <Text size="sm" fw={700} c="dimmed" w={18}>
                                {quizLetter(oi)}
                              </Text>
                              <Text size="sm" truncate="end">
                                {o.text}
                              </Text>
                              {o.correct && (
                                <Tooltip label={t("Correct answer")} withArrow>
                                  <IconCheck size={14} color="var(--mantine-color-green-6)" />
                                </Tooltip>
                              )}
                            </Group>
                            <Progress value={pct} color={o.correct ? "green" : "gray"} />
                            <Text size="xs" c="dimmed" ta="right">
                              {o.count} · {pct} %
                            </Text>
                          </div>
                        );
                      })}
                    </Box>
                  );
                })}
              </Stack>
            </Tabs.Panel>

            <Tabs.Panel value="people" pt="sm">
              {data.rows.length === 0 && (
                <Text size="sm" c="dimmed">
                  {t("No answers yet.")}
                </Text>
              )}
              {data.rows.length > 0 && (
                <Table verticalSpacing={6} highlightOnHover>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th w={28} />
                      <Table.Th>{t("Who")}</Table.Th>
                      <Table.Th>{t("Correct")}</Table.Th>
                      <Table.Th>{t("Answered")}</Table.Th>
                      <Table.Th>{t("Checked")}</Table.Th>
                      <Table.Th>{t("Last change")}</Table.Th>
                      <Table.Th w={36} />
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {data.rows.map((r) => {
                      const open = expanded === r.scopeKey;
                      const pct = r.total ? (r.correct / r.total) * 100 : 0;
                      return (
                        <Fragment key={r.scopeKey}>
                          <Table.Tr style={{ cursor: "pointer" }} onClick={() => setExpanded(open ? null : r.scopeKey)}>
                            <Table.Td>
                              {open ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
                            </Table.Td>
                            <Table.Td>
                              <Group gap={8} wrap="nowrap">
                                {r.kind === "person" ? (
                                  <CustomAvatar avatarUrl={r.avatarUrl} name={r.label} size={24} />
                                ) : r.kind === "group" ? (
                                  <IconUsersGroup size={20} />
                                ) : (
                                  <IconWorld size={20} />
                                )}
                                <div>
                                  <Text size="sm">
                                    {r.kind === "all" ? t("Everyone (shared)") : r.label || t("Deleted")}
                                  </Text>
                                  {r.kind !== "person" && r.updatedByName && (
                                    <Text size="xs" c="dimmed">
                                      {t("Last change by {{name}}", { name: r.updatedByName })}
                                    </Text>
                                  )}
                                </div>
                              </Group>
                            </Table.Td>
                            <Table.Td>
                              <Group gap={8} wrap="nowrap">
                                <Text size="sm" fw={600}>
                                  {r.correct}/{r.total}
                                </Text>
                                <Progress value={pct} w={70} color={pct === 100 ? "green" : pct >= 50 ? "yellow" : "red"} />
                              </Group>
                            </Table.Td>
                            <Table.Td>
                              <Text size="sm">
                                {r.filled}/{r.total}
                              </Text>
                            </Table.Td>
                            <Table.Td>
                              <Text size="sm">{r.checkCount ? `${r.checkCount}×` : "–"}</Text>
                            </Table.Td>
                            <Table.Td>
                              <Text size="sm" c="dimmed">
                                {timeAgo(new Date(r.updatedAt))}
                              </Text>
                            </Table.Td>
                            <Table.Td>
                              <Tooltip label={t("Delete answer")} withArrow>
                                <ActionIcon
                                  variant="subtle"
                                  color="red"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    remove(r.scopeKey, r.kind === "all" ? t("Everyone (shared)") : r.label);
                                  }}
                                >
                                  <IconTrash size={16} />
                                </ActionIcon>
                              </Tooltip>
                            </Table.Td>
                          </Table.Tr>
                          {open && (
                            <Table.Tr>
                              <Table.Td />
                              <Table.Td colSpan={6}>
                                <Group gap={6}>
                                  {questions.map((q, qi) => {
                                    const given = letters(r.answers, qi);
                                    const ok = r.results[qi];
                                    const solution = q.options
                                      .map((o, i) => (o.correct ? quizLetter(i) : null))
                                      .filter(Boolean)
                                      .join(", ");
                                    return (
                                      <Tooltip key={q.id} label={`${q.text} – ${t("Solution")}: ${solution}`} withArrow multiline maw={320}>
                                        <Badge variant="light" color={ok ? "green" : given ? "red" : "gray"} tt="none" radius="sm">
                                          {qi + 1}. {given || "—"}
                                        </Badge>
                                      </Tooltip>
                                    );
                                  })}
                                </Group>
                              </Table.Td>
                            </Table.Tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </Table.Tbody>
                </Table>
              )}

              {data.missing.length > 0 && (
                <Box className={clozeClasses.missing} mt="sm">
                  <Text size="sm" fw={500} mb={6}>
                    {data.mode === "group"
                      ? t("Groups without an answer ({{count}})", { count: data.missing.length })
                      : t("No answer yet ({{count}})", { count: data.missing.length })}
                  </Text>
                  <Group gap={6}>
                    {data.missing.map((u) => (
                      <Badge key={u.id} variant="default" tt="none" radius="sm">
                        {u.name}
                      </Badge>
                    ))}
                  </Group>
                </Box>
              )}
            </Tabs.Panel>
          </Tabs>
        </Stack>
      )}
    </Modal>
  );
}
