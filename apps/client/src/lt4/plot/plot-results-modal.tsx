// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Ergebnisse des Aufgabenmodus im Funktionen-Block (nur Web): pro Person bzw.
 * Gruppe die eingegebenen Terme mit richtig/falsch, Prüfungen und Zeitpunkt.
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
import { decodePlotAnswers, type PlotTaskItem } from "@docmost/editor-ext";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import { timeAgo } from "@/lib/time";
import { clozeResultsKey, getClozeResults, resetClozeAnswers } from "../cloze/cloze-service";
import clozeClasses from "../cloze/cloze.module.css";
import classes from "./plot.module.css";

type Props = {
  opened: boolean;
  pageId: string;
  blockId: string;
  title?: string;
  items: PlotTaskItem[];
  onClose: () => void;
};

export default function PlotResultsModal({ opened, pageId, blockId, title, items, onClose }: Props) {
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
          <Group gap="xs">
            <Text size="sm" fw={600}>
              {t("Solution")}:
            </Text>
            {items.map((it) => (
              <Badge key={it.id} variant="light" tt="none" style={{ color: it.color }}>
                {it.name}({it.variable}) = {it.solution}
              </Badge>
            ))}
          </Group>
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
                    {items.map((it) => (
                      <Table.Th key={it.id}>
                        {it.name}({it.variable})
                      </Table.Th>
                    ))}
                    <Table.Th>{t("Checked")}</Table.Th>
                    <Table.Th>{t("Last change")}</Table.Th>
                    <Table.Th />
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {data.rows.map((r) => {
                    const answers = decodePlotAnswers(r.answers);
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
                          const a = (answers[it.id] ?? "").trim();
                          return (
                            <Table.Td key={it.id}>
                              {a ? (
                                <Group gap={4} wrap="nowrap">
                                  {r.results[i] ? (
                                    <IconCheck size={15} color="var(--mantine-color-green-filled)" />
                                  ) : (
                                    <IconX size={15} color="var(--mantine-color-red-filled)" />
                                  )}
                                  <Text size="sm" className={classes.term}>
                                    {a}
                                  </Text>
                                </Group>
                              ) : (
                                <Text size="sm" c="dimmed">
                                  –
                                </Text>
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
