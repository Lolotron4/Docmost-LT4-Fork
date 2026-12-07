// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Peer-Feedback im Freitext-Block (für Lernende): zugeteilte Antworten zum
 * Bewerten und das erhaltene Feedback mit Durchschnitt je Kriterium.
 */
import { useMemo, useState } from "react";
import { Badge, Box, Button, Collapse, Group, Rating, Stack, Text } from "@mantine/core";
import { IconChevronDown, IconChevronRight, IconCircleCheck, IconMessageStar, IconPencil } from "@tabler/icons-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import {
  type FreetextAttributes,
  normalizePeerCriteria,
  normalizePeerVisibility,
  peerAverages,
  peerOverall,
  PEER_RATING_MAX,
} from "@docmost/editor-ext";
import clozeClasses from "../cloze/cloze.module.css";
import { type IPeerAssignment, getMyPeerReviews, peerMineKey } from "./peer-review-service";
import PeerReviewModal from "./peer-review-modal";
import classes from "./freetext.module.css";

type Props = {
  pageId: string;
  attrs: FreetextAttributes;
  /** u:<ich> bzw. g:<Gruppe> – wie bei der eigenen Antwort */
  scopeKey: string;
  /** eigene Antwort schon abgegeben (oder bewertet) */
  handedIn: boolean;
};

const fmt = (v: number | null, locale: string) =>
  v === null ? "–" : v.toLocaleString(locale, { maximumFractionDigits: 1 });

export default function PeerReviewSection({ pageId, attrs, scopeKey, handedIn }: Props) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || "de-DE";
  const queryClient = useQueryClient();
  const freetextId = attrs.freetextId || "";
  const criteria = useMemo(() => normalizePeerCriteria(attrs.peerCriteria), [attrs.peerCriteria]);
  const visibility = normalizePeerVisibility(attrs.peerVisibility);
  const [openId, setOpenId] = useState<string | null>(null);
  const [receivedOpen, setReceivedOpen] = useState(true);

  const mine = useQuery({
    queryKey: peerMineKey(pageId),
    queryFn: () => getMyPeerReviews(pageId),
    staleTime: 20_000,
    refetchInterval: 60_000,
    retry: 1,
  });

  const assignments = (mine.data?.assignments ?? []).filter(
    (a) => a.freetextId === freetextId && a.reviewerKey === scopeKey,
  );
  const received = (mine.data?.received ?? []).find(
    (r) => r.freetextId === freetextId && r.targetKey === scopeKey,
  );
  const done = assignments.filter((a) => a.status === "submitted").length;
  const open = assignments.find((a) => a.id === openId) ?? null;
  const averages = useMemo(
    () => peerAverages(received?.reviews ?? [], criteria),
    [received?.reviews, criteria],
  );
  const overall = peerOverall(averages);

  if (mine.isError) return null;
  if (!assignments.length && !received) {
    if (!handedIn) return null;
    return (
      <Text size="xs" c="dimmed" mt="sm">
        <IconMessageStar size={14} style={{ verticalAlign: "-2px", marginRight: 4 }} />
        {t("Peer feedback: once the answers are distributed, you will review answers of others here.")}
      </Text>
    );
  }

  const label = (a: IPeerAssignment) =>
    a.targetName ?? t("Answer {{number}}", { number: a.number });

  return (
    <Box className={classes.peerBox} mt="sm" data-freetext-interactive>
      {assignments.length > 0 && (
        <>
          <Group justify="space-between" gap="xs" mb={6}>
            <Group gap={6}>
              <IconMessageStar size={16} />
              <Text size="sm" fw={600}>
                {t("Peer feedback: review {{count}} answers", { count: assignments.length })}
              </Text>
            </Group>
            <Badge variant="light" color={done === assignments.length ? "green" : "blue"} tt="none">
              {t("{{done}} of {{count}} done", { done, count: assignments.length })}
            </Badge>
          </Group>
          <Group gap="xs">
            {assignments.map((a) => (
              <Button
                key={a.id}
                size="xs"
                variant={a.status === "submitted" ? "light" : "filled"}
                color={a.status === "submitted" ? "green" : undefined}
                leftSection={a.status === "submitted" ? <IconCircleCheck size={14} /> : <IconPencil size={14} />}
                onClick={() => setOpenId(a.id)}
              >
                {label(a)}
                {a.status === "draft" ? ` · ${t("Draft")}` : ""}
              </Button>
            ))}
          </Group>
        </>
      )}

      {received && (
        <Box mt={assignments.length ? "sm" : 0}>
          <Group
            gap={6}
            className={classes.peerToggle}
            onClick={() => setReceivedOpen((v) => !v)}
            role="button"
          >
            {receivedOpen ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
            <Text size="sm" fw={600}>
              {t("Feedback from classmates ({{count}})", { count: received.submitted })}
            </Text>
            {received.visible && overall !== null && (
              <Badge variant="light" color="yellow" tt="none">
                ★ {fmt(overall, locale)} / {PEER_RATING_MAX}
              </Badge>
            )}
          </Group>
          <Collapse expanded={receivedOpen}>
            {!received.visible ? (
              <Text size="xs" c="dimmed" mt={4}>
                {received.waitingFor === "release"
                  ? t("Visible as soon as your teacher releases the feedback.")
                  : t("Visible as soon as you have submitted all your own reviews.")}
              </Text>
            ) : received.reviews.length === 0 ? (
              <Text size="xs" c="dimmed" mt={4}>
                {t("No feedback yet.")}
              </Text>
            ) : (
              <Stack gap="xs" mt={6}>
                {criteria.length > 0 && (
                  <Box className={classes.peerCriteria}>
                    {criteria.map((c) => (
                      <Group key={c.id} justify="space-between" wrap="nowrap" gap="sm">
                        <Text size="sm">{c.label}</Text>
                        <Group gap={6} wrap="nowrap">
                          <Rating count={PEER_RATING_MAX} value={averages[c.id] ?? 0} fractions={10} readOnly size="sm" />
                          <Text size="xs" c="dimmed" w={28} ta="right">
                            {fmt(averages[c.id], locale)}
                          </Text>
                        </Group>
                      </Group>
                    ))}
                  </Box>
                )}
                {received.reviews.map((r, i) => (
                  <Box key={r.id} className={classes.peerReview}>
                    <Text size="xs" c="dimmed" mb={2}>
                      {r.reviewerName ?? t("Classmate {{number}}", { number: i + 1 })}
                    </Text>
                    {r.praise && (
                      <Text size="sm" className={clozeClasses.preWrap}>
                        <b>👍 </b>
                        {r.praise}
                      </Text>
                    )}
                    {r.tip && (
                      <Text size="sm" className={clsx(clozeClasses.preWrap)} mt={r.praise ? 4 : 0}>
                        <b>💡 </b>
                        {r.tip}
                      </Text>
                    )}
                  </Box>
                ))}
              </Stack>
            )}
          </Collapse>
        </Box>
      )}

      {visibility === "afterOwn" && assignments.length > 0 && done < assignments.length && !received && (
        <Text size="xs" c="dimmed" mt={6}>
          {t("Your own feedback becomes visible once you have submitted all your reviews.")}
        </Text>
      )}

      {open && (
        <PeerReviewModal
          opened={!!open}
          pageId={pageId}
          assignment={open}
          question={attrs.question}
          criteria={criteria}
          onClose={() => setOpenId(null)}
          onSaved={() => queryClient.invalidateQueries({ queryKey: peerMineKey(pageId) })}
        />
      )}
    </Box>
  );
}
