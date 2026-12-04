// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Lernstand aller Personen für einen Lernkarten-Block (nur mit Schreibrecht):
 * pro Person die Fächer, fällige Karten und Fortschritt, dazu die Karten, die
 * am häufigsten nicht gewusst wurden.
 */
import { useState } from "react";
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
import { IconRefresh, IconTrash } from "@tabler/icons-react";
import { modals } from "@mantine/modals";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { FLASHCARD_BOXES } from "@docmost/editor-ext";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import { timeAgo } from "@/lib/time";
import { flashcardsResultsKey, getFlashcardsResults, resetFlashcards } from "./flashcards-service";
import clozeClasses from "../cloze/cloze.module.css";

const BOX_COLORS = ["gray", "red", "orange", "yellow", "lime", "green"];

type Props = {
  opened: boolean;
  pageId: string;
  deckId: string;
  title?: string;
  onClose: () => void;
};

export default function FlashcardsResultsModal({ opened, pageId, deckId, title, onClose }: Props) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<string | null>("people");
  const query = useQuery({
    queryKey: flashcardsResultsKey(pageId, deckId),
    queryFn: () => getFlashcardsResults(pageId, deckId),
    enabled: opened,
  });
  const data = query.data;
  const people = data?.people ?? [];
  const avg = people.length ? Math.round(people.reduce((s, p) => s + p.percent, 0) / people.length) : null;
  const hardest = (data?.cards ?? []).filter((c) => c.reviews > 0);

  const remove = (userId: string, name: string | null) =>
    modals.openConfirmModal({
      title: t("Reset progress"),
      children: (
        <Text size="sm">
          {t("Reset the learning progress of {{name}}? All cards go back to the start.", {
            name: name || t("Someone"),
          })}
        </Text>
      ),
      labels: { confirm: t("Reset"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: async () => {
        await resetFlashcards({ pageId, deckId, userId });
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
          <Text fw={600}>{t("Learning progress")}</Text>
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
              {t("The page has not been saved with these cards yet. Progress appears after saving.")}
            </Text>
          )}
          <Group justify="space-between">
            <Text size="sm" c="dimmed">
              {t("{{count}} people are learning", { count: people.length })} · {t("{{count}} cards", { count: data.total })}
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
              <Tabs.Tab value="people">{t("Per person")}</Tabs.Tab>
              <Tabs.Tab value="cards">{t("Hardest cards")}</Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="people" pt="sm">
              {people.length === 0 ? (
                <Text size="sm" c="dimmed">
                  {t("Nobody has learned with these cards yet.")}
                </Text>
              ) : (
                <Table.ScrollContainer minWidth={640}>
                  <Table verticalSpacing={6} highlightOnHover>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>{t("Who")}</Table.Th>
                        <Table.Th>{t("Progress")}</Table.Th>
                        <Table.Th>{t("Card box")}</Table.Th>
                        <Table.Th>{t("Due")}</Table.Th>
                        <Table.Th>{t("Rounds")}</Table.Th>
                        <Table.Th>{t("Last learned")}</Table.Th>
                        <Table.Th w={36} />
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {people.map((p) => (
                        <Table.Tr key={p.userId}>
                          <Table.Td>
                            <Group gap={8} wrap="nowrap">
                              <CustomAvatar avatarUrl={p.avatarUrl} name={p.name} size={24} />
                              <Text size="sm">{p.name || t("Deleted")}</Text>
                            </Group>
                          </Table.Td>
                          <Table.Td>
                            <Group gap={8} wrap="nowrap">
                              <Text size="sm" fw={600} w={42}>
                                {p.percent} %
                              </Text>
                              <Progress.Root w={90} size="sm">
                                {p.boxes.map((count, b) =>
                                  b === 0 || !count ? null : (
                                    <Progress.Section key={b} value={(count / Math.max(1, p.total)) * 100} color={BOX_COLORS[b]} />
                                  ),
                                )}
                              </Progress.Root>
                            </Group>
                          </Table.Td>
                          <Table.Td>
                            <Group gap={3} wrap="nowrap">
                              {p.boxes.map((count, b) => (
                                <Tooltip
                                  key={b}
                                  withArrow
                                  label={b === 0 ? t("New") : t("Box {{n}}", { n: b })}
                                >
                                  <Badge
                                    size="sm"
                                    variant={count ? "light" : "outline"}
                                    color={BOX_COLORS[b]}
                                    radius="sm"
                                    px={5}
                                    style={{ opacity: count ? 1 : 0.45 }}
                                  >
                                    {count}
                                  </Badge>
                                </Tooltip>
                              ))}
                            </Group>
                          </Table.Td>
                          <Table.Td>
                            <Text size="sm" c={p.due ? "orange" : "dimmed"} fw={p.due ? 600 : 400}>
                              {p.due}
                            </Text>
                          </Table.Td>
                          <Table.Td>
                            <Text size="sm">{p.sessions || "–"}</Text>
                          </Table.Td>
                          <Table.Td>
                            <Text size="sm" c="dimmed">
                              {p.lastStudiedAt ? timeAgo(new Date(p.lastStudiedAt)) : "–"}
                            </Text>
                          </Table.Td>
                          <Table.Td>
                            <Tooltip label={t("Reset progress")} withArrow>
                              <ActionIcon variant="subtle" color="red" onClick={() => remove(p.userId, p.name)}>
                                <IconTrash size={16} />
                              </ActionIcon>
                            </Tooltip>
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Table.ScrollContainer>
              )}
              <Text size="xs" c="dimmed" mt={6}>
                {t("Box 1 to {{n}}: the higher, the better the card is known. Box {{n}} counts as learned.", {
                  n: FLASHCARD_BOXES,
                })}
              </Text>

              {data.missing.length > 0 && (
                <Box className={clozeClasses.missing} mt="sm">
                  <Text size="sm" fw={500} mb={6}>
                    {t("Not started yet ({{count}})", { count: data.missing.length })}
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

            <Tabs.Panel value="cards" pt="sm">
              {hardest.length === 0 ? (
                <Text size="sm" c="dimmed">
                  {t("Nobody has learned with these cards yet.")}
                </Text>
              ) : (
                <Table verticalSpacing={6}>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>{t("Front side")}</Table.Th>
                      <Table.Th>{t("Back side")}</Table.Th>
                      <Table.Th>{t("Not known")}</Table.Th>
                      <Table.Th>{t("Asked")}</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {hardest.map((c) => {
                      const pct = c.reviews ? Math.round((c.wrong / c.reviews) * 100) : 0;
                      return (
                        <Table.Tr key={c.key}>
                          <Table.Td>
                            <Text size="sm" fw={600} style={{ whiteSpace: "pre-wrap" }}>
                              {c.front}
                            </Text>
                            {c.reverse && (
                              <Text size="xs" c="dimmed">
                                {t("asked the other way round")}
                              </Text>
                            )}
                          </Table.Td>
                          <Table.Td>
                            <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
                              {c.back}
                            </Text>
                          </Table.Td>
                          <Table.Td>
                            <Group gap={8} wrap="nowrap">
                              <Text size="sm" fw={600} w={28}>
                                {c.wrong}×
                              </Text>
                              <Progress value={pct} w={70} color={pct >= 50 ? "red" : pct >= 25 ? "yellow" : "green"} />
                            </Group>
                          </Table.Td>
                          <Table.Td>
                            <Text size="sm" c="dimmed">
                              {t("{{count}}× by {{people}}", { count: c.reviews, people: c.learners })}
                            </Text>
                          </Table.Td>
                        </Table.Tr>
                      );
                    })}
                  </Table.Tbody>
                </Table>
              )}
            </Tabs.Panel>
          </Tabs>
        </Stack>
      )}
    </Modal>
  );
}
