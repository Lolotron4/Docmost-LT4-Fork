// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Lernende bewerten eine zugeteilte Antwort: Sterne je Kriterium, dazu
 * "Das ist gelungen" und "Tipp zur Verbesserung". Entwurf wird automatisch
 * gespeichert; nach dem Abgeben ist die Bewertung gesperrt.
 */
import { useEffect, useRef, useState } from "react";
import { Alert, Box, Button, Group, Modal, Rating, Stack, Text, Textarea } from "@mantine/core";
import { IconInfoCircle, IconSend } from "@tabler/icons-react";
import { useDebouncedCallback } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import {
  type PeerCriterion,
  normalizePeerRatings,
  peerReviewComplete,
  PEER_MAX_TEXT_LENGTH,
  PEER_RATING_MAX,
} from "@docmost/editor-ext";
import clozeClasses from "../cloze/cloze.module.css";
import { type IPeerAssignment, savePeerReview } from "./peer-review-service";
import classes from "./freetext.module.css";

type Props = {
  opened: boolean;
  pageId: string;
  assignment: IPeerAssignment;
  question: string;
  criteria: PeerCriterion[];
  onClose: () => void;
  onSaved: () => void;
};

export default function PeerReviewModal({
  opened,
  pageId,
  assignment,
  question,
  criteria,
  onClose,
  onSaved,
}: Props) {
  const { t } = useTranslation();
  const locked = assignment.status === "submitted";
  const [ratings, setRatings] = useState<Record<string, number>>(
    normalizePeerRatings(assignment.ratings, criteria),
  );
  const [praise, setPraise] = useState(assignment.praise || "");
  const [tip, setTip] = useState(assignment.tip || "");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [busy, setBusy] = useState(false);
  const dirty = useRef(false);

  const complete = peerReviewComplete(ratings, criteria, praise, tip);

  async function push(submit = false) {
    setState("saving");
    try {
      await savePeerReview({ pageId, reviewId: assignment.id, ratings, praise, tip, submit });
      setState("saved");
      dirty.current = false;
      return true;
    } catch (err: any) {
      setState("error");
      if (submit) {
        notifications.show({
          color: "red",
          message: err?.response?.data?.message || t("Could not save"),
        });
      }
      return false;
    }
  }
  const debounced = useDebouncedCallback(() => push().catch(() => undefined), 900);

  useEffect(() => {
    if (!dirty.current || locked) return;
    debounced();
  }, [ratings, praise, tip]);

  const change = <T,>(setter: (v: T) => void) => (v: T) => {
    if (locked) return;
    dirty.current = true;
    setter(v);
  };

  async function close() {
    debounced.cancel?.();
    if (dirty.current && !locked) await push();
    onSaved();
    onClose();
  }

  async function submit() {
    debounced.cancel?.();
    setBusy(true);
    const ok = await push(true);
    setBusy(false);
    if (ok) {
      notifications.show({ message: t("Feedback submitted. Thank you!") });
      onSaved();
      onClose();
    }
  }

  return (
    <Modal
      opened={opened}
      onClose={close}
      size="xl"
      title={
        <Text fw={600}>
          {assignment.targetName
            ? t("Feedback for {{name}}", { name: assignment.targetName })
            : t("Feedback for answer {{number}}", { number: assignment.number })}
        </Text>
      }
    >
      <Stack gap="sm">
        {question && (
          <Box className={clozeClasses.instruction}>
            <Text size="xs" c="dimmed" mb={2}>
              {t("Task")}
            </Text>
            <Text size="sm" className={clozeClasses.preWrap}>
              {question}
            </Text>
          </Box>
        )}
        <div className={classes.submittedText}>{assignment.answer || "—"}</div>

        {!locked && (
          <Alert variant="light" color="blue" icon={<IconInfoCircle size={16} />} p="xs">
            <Text size="xs">
              {t("Be fair and friendly: say what is good and give a concrete tip. The teacher can see your feedback.")}
            </Text>
          </Alert>
        )}

        {criteria.length > 0 && (
          <Stack gap={6} className={classes.peerCriteria}>
            {criteria.map((c) => (
              <Group key={c.id} justify="space-between" wrap="nowrap" gap="sm">
                <Text size="sm">{c.label}</Text>
                <Rating
                  count={PEER_RATING_MAX}
                  value={ratings[c.id] ?? 0}
                  readOnly={locked}
                  onChange={change((v: number) => setRatings((r) => ({ ...r, [c.id]: v })))}
                  aria-label={c.label}
                />
              </Group>
            ))}
          </Stack>
        )}

        <Textarea
          label={t("What is good?")}
          placeholder={t("e.g. Your example makes it easy to understand ...")}
          value={praise}
          onChange={(e) => change(setPraise)(e.currentTarget.value)}
          readOnly={locked}
          maxLength={PEER_MAX_TEXT_LENGTH}
          autosize
          minRows={2}
          maxRows={8}
        />
        <Textarea
          label={t("Tip for improvement")}
          placeholder={t("e.g. You could explain the second point in more detail ...")}
          value={tip}
          onChange={(e) => change(setTip)(e.currentTarget.value)}
          readOnly={locked}
          maxLength={PEER_MAX_TEXT_LENGTH}
          autosize
          minRows={2}
          maxRows={8}
        />

        <Group justify="space-between" mt="xs">
          <Text size="xs" c={state === "error" ? "red" : "dimmed"}>
            {locked
              ? t("Submitted")
              : state === "saving"
                ? t("Saving...")
                : state === "saved"
                  ? t("Draft saved")
                  : state === "error"
                    ? t("Could not save")
                    : !complete && criteria.length
                      ? t("Please rate every criterion.")
                      : ""}
          </Text>
          <Group gap="xs">
            <Button variant="default" onClick={close}>
              {t("Close")}
            </Button>
            {!locked && (
              <Button leftSection={<IconSend size={14} />} onClick={submit} loading={busy} disabled={!complete}>
                {t("Submit feedback")}
              </Button>
            )}
          </Group>
        </Group>
      </Stack>
    </Modal>
  );
}
