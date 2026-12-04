// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Ergebnisse einer Zuordnungs-/Reihenfolge-Aufgabe: pro Karte, wie oft sie
 * richtig lag (und wohin sie sonst gelegt wurde), und eine Tabelle pro Person
 * bzw. Gruppe.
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
import { CustomAvatar } from "@/components/ui/custom-avatar";
import { timeAgo } from "@/lib/time";
import { clozeResultsKey, getClozeResults, resetClozeAnswers } from "../cloze/cloze-service";
import clozeClasses from "../cloze/cloze.module.css";
import classes from "./matching.module.css";

type Props = {
  opened: boolean;
  pageId: string;
  blockId: string;
  title?: string;
  onClose: () => void;
};

export default function MatchingResultsModal({ opened, pageId, blockId, title, onClose }: Props) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [tab, setTab] = useState<string | null>("cards");
  const query = useQuery({
    queryKey: clozeResultsKey(pageId, blockId),
    queryFn: () => getClozeResults(pageId, blockId),
    enabled: opened,
  });
  const data = query.data;
  const stats = data?.matching ?? null;
  const items = stats?.items ?? [];
  const isOrder = stats?.kind === "order";
  const targetName = (id: string) => stats?.targets.find((x) => x.id === id)?.text ?? "?";
  const modeRows = (data?.rows ?? []).filter((r) =>
    data?.mode === "group" ? r.kind === "group" : data?.mode === "person" ? r.kind === "person" : true,
  );
  const total = items.length;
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
        await resetClozeAnswers({ pageId, clozeId: blockId, scopeKey });
        query.refetch();
      },
    });

  const wrongText = (w: { targetId: string; count: number }) =>
    isOrder
      ? t("{{times}}× at place {{place}}", { times: w.count, place: w.targetId })
      : `${w.count}× ${targetName(w.targetId)}`;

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
              {t("The page has not been saved with this task yet. Scores appear after saving.")}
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
              <Tabs.Tab value="cards">{t("Per card")}</Tabs.Tab>
              <Tabs.Tab value="people">
                {data.mode === "group" ? t("Per group") : t("Per person")}
              </Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="cards" pt="sm">
              <Stack gap={6}>
                {items.map((it) => {
                  const pct = it.answered ? Math.round((it.correct / it.answered) * 100) : 0;
                  return (
                    <Box key={it.id}>
                      <div className={classes.statRow}>
                        <Group gap={6} wrap="nowrap">
                          <Text size="sm" fw={600} truncate="end">
                            {it.text}
                          </Text>
                          <Text size="xs" c="green.7" truncate="end">
                            →{" "}
                            {isOrder
                              ? t("Place {{n}}", { n: it.position + 1 })
                              : targetName(it.targetId ?? "")}
                          </Text>
                        </Group>
                        <Progress value={pct} color={pct >= 80 ? "green" : pct >= 50 ? "yellow" : "red"} />
                        <Text size="xs" c="dimmed" ta="right">
                          {it.correct}/{it.answered}
                        </Text>
                      </div>
                      {it.wrong.length > 0 && (
                        <Text size="xs" c="dimmed" ml={4}>
                          {t("Often wrong")}: {it.wrong.slice(0, 3).map(wrongText).join(", ")}
                        </Text>
                      )}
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
                      <Table.Th>{t("Placed")}</Table.Th>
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
                                  {items.map((it, i) => (
                                    <Badge
                                      key={it.id}
                                      variant="light"
                                      color={r.results[i] ? "green" : "red"}
                                      tt="none"
                                      radius="sm"
                                    >
                                      {it.text}
                                    </Badge>
                                  ))}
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
