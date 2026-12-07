// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Ergebnisse der Rechenaufgaben (nur Web): pro Person bzw. Gruppe die eigenen
 * Zahlen, eingegebenen Ergebnisse mit richtig/falsch, Prüfungen und Zeitpunkt.
 */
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
  Text,
  Tooltip,
} from "@mantine/core";
import { IconCheck, IconRefresh, IconTrash, IconUsersGroup, IconWorld, IconX } from "@tabler/icons-react";
import { modals } from "@mantine/modals";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import {
  type MathTaskAttributes,
  decodeMathAnswers,
  fillMathTextPlain,
  formatMathSolution,
  mathTaskConfig,
  mathTaskItems,
} from "@docmost/editor-ext";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import { timeAgo } from "@/lib/time";
import { clozeResultsKey, getClozeResults, resetClozeAnswers } from "../cloze/cloze-service";
import clozeClasses from "../cloze/cloze.module.css";
import classes from "./mathtask.module.css";

type Props = {
  opened: boolean;
  pageId: string;
  blockId: string;
  attrs: MathTaskAttributes;
  onClose: () => void;
};

export default function MathTaskResultsModal({ opened, pageId, blockId, attrs, onClose }: Props) {
  const title = attrs.title;
  const cfg = useMemo(() => mathTaskConfig(attrs), [attrs]);
  const count = cfg.questions.length * cfg.rounds;
  const columns = Array.from({ length: count }, (_, i) => i);
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: clozeResultsKey(pageId, blockId),
    queryFn: () => getClozeResults(pageId, blockId),
    enabled: opened,
  });
  const data = query.data;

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
        await resetClozeAnswers({ pageId, clozeId: blockId, scopeKey });
        query.refetch();
      },
    });

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      size="xl"
      title={
        <Group gap="xs">
          <Text fw={600}>{t("Results")}</Text>
          {title && <Text c="dimmed">– {title}</Text>}
          <ActionIcon variant="subtle" color="gray" onClick={() => query.refetch()} aria-label={t("Refresh")}>
            <IconRefresh size={16} />
          </ActionIcon>
        </Group>
      }
    >
      {query.isLoading && (
        <Group justify="center" p="lg">
          <Loader size="sm" />
        </Group>
      )}
      {data && (
        <Stack gap="sm">
          <Text size="xs" c="dimmed">
            {t("Everyone has their own numbers. Hover over a result to see the task and the solution.")}
          </Text>
          {data.rows.length === 0 ? (
            <Text size="sm" c="dimmed">
              {t("No answers yet.")}
            </Text>
          ) : (
            <Table.ScrollContainer minWidth={600}>
              <Table verticalSpacing={6} highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{t("Who")}</Table.Th>
                    <Table.Th>{t("Correct")}</Table.Th>
                    {columns.map((i) => (
                      <Table.Th key={i}>{i + 1}.</Table.Th>
                    ))}
                    <Table.Th>{t("Checked")}</Table.Th>
                    <Table.Th>{t("Last change")}</Table.Th>
                    <Table.Th />
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {data.rows.map((r) => {
                    const decoded = decodeMathAnswers(r.answers);
                    const items = mathTaskItems(cfg, r.scopeKey, decoded.variant);
                    const pct = r.total ? (r.correct / r.total) * 100 : 0;
                    return (
                      <Table.Tr key={r.scopeKey}>
                        <Table.Td>
                          <Group gap={8} wrap="nowrap">
                            {r.kind === "person" ? (
                              <CustomAvatar avatarUrl={r.avatarUrl} name={r.label} size={24} />
                            ) : r.kind === "group" ? (
                              <IconUsersGroup size={20} />
                            ) : (
                              <IconWorld size={20} />
                            )}
                            <Text size="sm">{r.kind === "all" ? t("Everyone (shared)") : r.label || t("Deleted")}</Text>
                          </Group>
                        </Table.Td>
                        <Table.Td>
                          <Group gap={8} wrap="nowrap">
                            <Text size="sm" fw={600}>
                              {r.correct}/{r.total}
                            </Text>
                            <Progress value={pct} w={60} color={pct === 100 ? "green" : pct >= 50 ? "yellow" : "red"} />
                          </Group>
                        </Table.Td>
                        {items.map((it, i) => {
                          const a = (decoded.values[it.key] ?? "").trim();
                          const task = fillMathTextPlain(it.question.text, it.values).trim() || "…";
                          const tip = `${task}${/=$/.test(task) ? " " : " → "}${formatMathSolution(it.question, it.values)}`;
                          return (
                            <Table.Td key={it.key}>
                              {a ? (
                                <Tooltip label={tip} withArrow>
                                <Group gap={4} wrap="nowrap">
                                  {r.results[i] ? (
                                    <IconCheck size={15} color="var(--mantine-color-green-filled)" />
                                  ) : (
                                    <IconX size={15} color="var(--mantine-color-red-filled)" />
                                  )}
                                  <Text size="sm" className={classes.number}>
                                    {a}
                                  </Text>
                                </Group>
                                </Tooltip>
                              ) : (
                                <Tooltip label={tip} withArrow>
                                  <Text size="sm" c="dimmed">
                                    –
                                  </Text>
                                </Tooltip>
                              )}
                            </Table.Td>
                          );
                        })}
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
                              onClick={() => remove(r.scopeKey, r.kind === "all" ? t("Everyone (shared)") : r.label)}
                            >
                              <IconTrash size={16} />
                            </ActionIcon>
                          </Tooltip>
                        </Table.Td>
                      </Table.Tr>
                    );
                  })}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          )}
          {data.missing.length > 0 && (
            <Box className={clozeClasses.missing}>
              <Text size="sm" fw={600} mb={4}>
                {data.mode === "group"
                  ? t("Groups without an answer ({{count}})", { count: data.missing.length })
                  : t("No answer yet ({{count}})", { count: data.missing.length })}
              </Text>
              <Text size="sm" c="dimmed">
                {data.missing.map((u) => u.name || "?").join(", ")}
              </Text>
            </Box>
          )}
        </Stack>
      )}
    </Modal>
  );
}
