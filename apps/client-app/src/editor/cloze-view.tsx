// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Lückentext (Knoten "cloze") wie in der Web-Version. In der App bleiben die
// Antworten auf diesem Gerät; Aufgabe und Einstellungen wandern mit der Seite
// (.lt4docs / Server-Import) und gelten dort wieder.
import { Fragment, useMemo, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Code,
  Group,
  Modal,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
  Tooltip,
} from "@mantine/core";
import { IconCheck, IconEye, IconEyeOff, IconForms, IconPencil, IconTrash, IconX } from "@tabler/icons-react";
const clsx = (...c: unknown[]) => c.filter(Boolean).join(" ");
import {
  type ClozeAttributes,
  type ClozeSaveMode,
  clozeGaps,
  clozeWordBank,
  isClozeAnswerCorrect,
  normalizeClozeAnswer,
  parseCloze,
} from "@docmost/editor-ext";
import classes from "../../../client/src/lt4/cloze/cloze.module.css";

const key = (id: string) => `lt4-app-cloze:${id}`;
function readAnswers(id: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key(id)) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function writeAnswers(id: string, v: string[] | null) {
  try {
    if (v) localStorage.setItem(key(id), JSON.stringify(v));
    else localStorage.removeItem(key(id));
  } catch {
    /* egal */
  }
}

export default function ClozeView({ node, editor, updateAttributes, selected }: NodeViewProps) {
  const attrs = node.attrs as ClozeAttributes;
  const id = attrs.clozeId || "";
  // "Nicht speichern – nur Lösungen" (Wert "all"): Lösung zeigen, nichts speichern
  const solutionOnly = attrs.saveMode === "all";
  const persist = attrs.saveMode !== "none" && !solutionOnly;
  const segments = useMemo(() => parseCloze(attrs.text), [attrs.text]);
  const gaps = useMemo(() => clozeGaps(attrs.text), [attrs.text]);
  const words = useMemo(() => clozeWordBank(attrs.text, attrs.extraWords, id), [attrs.text, attrs.extraWords, id]);
  const width = Math.min(32, Math.max(8, ...words.map((w) => w.length), ...gaps.flatMap((g) => g.answers.map((a) => a.length))) + 3);

  const [answers, setAnswers] = useState<string[]>(() => (persist ? readAnswers(id) : []));
  const [checked, setChecked] = useState<boolean[] | null>(null);
  const [solution, setSolution] = useState(false);
  const [editOpen, setEditOpen] = useState(() => {
    const s = (editor.storage as any)?.cloze;
    if (s?.autoOpenId && s.autoOpenId === id) {
      s.autoOpenId = null;
      return true;
    }
    return false;
  });
  const used = new Set(answers.filter(Boolean).map((a) => normalizeClozeAnswer(a, attrs.caseSensitive)));

  const set = (i: number, v: string) => {
    const next = [...answers];
    while (next.length <= i) next.push("");
    next[i] = v;
    setAnswers(next);
    if (persist) writeAnswers(id, next);
    if (checked) {
      const c = [...checked];
      c[i] = undefined as any;
      setChecked(c);
    }
  };
  const correct = checked ? checked.filter(Boolean).length : 0;

  return (
    <NodeViewWrapper className={clsx(classes.wrapper, selected && editor.isEditable && classes.selected)} contentEditable={false}>
      <Group justify="space-between" wrap="nowrap" className={classes.header}>
        <Group gap={8} wrap="nowrap">
          <IconForms size={18} className={classes.headerIcon} />
          <Text fw={600}>{attrs.title || "Lückentext"}</Text>
          {gaps.length > 0 && <Text size="sm" c="dimmed">{gaps.length === 1 ? "1 Lücke" : `${gaps.length} Lücken`}</Text>}
        </Group>
        {editor.isEditable && (
          <Tooltip label="Lückentext bearbeiten" withArrow>
            <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} data-cloze-interactive>
              <IconPencil size={18} />
            </ActionIcon>
          </Tooltip>
        )}
      </Group>

      {(attrs.instruction || (attrs.showWordBank && words.length > 0)) && (
        <Box className={classes.instruction}>
          <Text fw={600} size="sm" mb={4}>Anweisung</Text>
          {attrs.instruction && <Text size="sm" className={classes.preWrap}>{attrs.instruction}</Text>}
          {attrs.showWordBank && words.length > 0 && (
            <Group gap={6} mt={8}>
              {words.map((w) => (
                <Badge key={w} variant="light" color="gray" radius="sm" tt="none"
                  className={clsx(classes.word, used.has(normalizeClozeAnswer(w, attrs.caseSensitive)) && classes.wordUsed)}>
                  {w}
                </Badge>
              ))}
            </Group>
          )}
        </Box>
      )}

      {gaps.length === 0 ? (
        <Text size="sm" c="dimmed" mt="sm">
          Noch keine Lücken. Klicke auf den Stift und setze Wörter in eckige Klammern, z. B. [Wort].
        </Text>
      ) : (
        <div className={classes.text} style={{ marginTop: 12 }}>
          {segments.map((s, idx) => {
            if (s.type === "text")
              return (
                <Fragment key={idx}>
                  {s.value.split("\n").map((l, i, arr) => (
                    <Fragment key={i}>{l}{i < arr.length - 1 && <br />}</Fragment>
                  ))}
                </Fragment>
              );
            const v = solutionOnly ? s.answers[0] : answers[s.index] ?? "";
            const st = solutionOnly ? true : checked?.[s.index];
            const cls = clsx(classes.gap, st === true && classes.gapCorrect, st === false && classes.gapWrong);
            return (
              <span key={idx} className={classes.gapWrap}>
                {attrs.inputMode === "select" ? (
                  <select className={cls} disabled={solutionOnly} style={{ width: `${width + 2}ch` }} value={v} onChange={(e) => set(s.index, e.currentTarget.value)}>
                    <option value="" />
                    {words.map((w) => <option key={w} value={w}>{w}</option>)}
                  </select>
                ) : (
                  <input className={cls} readOnly={solutionOnly} style={{ width: `${width}ch` }} value={v} spellCheck={false} autoComplete="off"
                    onChange={(e) => set(s.index, e.currentTarget.value)} />
                )}
                {st === true && <IconCheck size={16} className={classes.markOk} />}
                {st === false && <IconX size={16} className={classes.markBad} />}
                {solution && !isClozeAnswerCorrect(v, s.answers, attrs.caseSensitive) && (
                  <span className={classes.solution}>{s.answers.join(" / ")}</span>
                )}
              </span>
            );
          })}
        </div>
      )}

      {gaps.length > 0 && !solutionOnly && (
        <Group justify="space-between" mt="md" pt="sm" className={classes.footer} data-cloze-interactive>
          <Group gap="xs">
            {attrs.allowCheck && (
              <Button size="xs" leftSection={<IconCheck size={14} />}
                onClick={() => setChecked(gaps.map((g) => isClozeAnswerCorrect(answers[g.index], g.answers, attrs.caseSensitive)))}>
                Prüfen
              </Button>
            )}
            {attrs.allowSolution && (
              <Button size="xs" variant="default" leftSection={solution ? <IconEyeOff size={14} /> : <IconEye size={14} />} onClick={() => setSolution(!solution)}>
                {solution ? "Lösung ausblenden" : "Lösung zeigen"}
              </Button>
            )}
            <Button size="xs" variant="subtle" color="gray" leftSection={<IconTrash size={14} />}
              onClick={() => { setAnswers([]); setChecked(null); setSolution(false); writeAnswers(id, null); }}>
              Antwort löschen
            </Button>
          </Group>
          {checked && (
            <Badge variant="light" tt="none" color={correct === gaps.length ? "green" : correct === 0 ? "red" : "yellow"}>
              {correct} von {gaps.length} richtig
            </Badge>
          )}
        </Group>
      )}

      {editOpen && <EditModal attrs={attrs} onClose={() => setEditOpen(false)} onSave={(a) => { updateAttributes(a); setChecked(null); setEditOpen(false); }} />}
    </NodeViewWrapper>
  );
}

function EditModal({ attrs, onClose, onSave }: { attrs: ClozeAttributes; onClose: () => void; onSave: (a: Partial<ClozeAttributes>) => void }) {
  const [a, setA] = useState<ClozeAttributes>({ ...attrs });
  const up = (p: Partial<ClozeAttributes>) => setA((x) => ({ ...x, ...p }));
  const count = clozeGaps(a.text).length;
  return (
    <Modal opened onClose={onClose} title="Lückentext bearbeiten" size="xl" onKeyDown={(e) => e.stopPropagation()}>
      <Stack gap="sm">
        <TextInput label="Titel" placeholder="z. B. Frage 1" value={a.title} onChange={(e) => up({ title: e.currentTarget.value })} />
        <Textarea label="Anweisung" autosize minRows={2} value={a.instruction} onChange={(e) => up({ instruction: e.currentTarget.value })} />
        <Textarea label="Text mit Lücken" autosize minRows={6} maxRows={18} data-autofocus
          description={<>Jede Lücke in eckige Klammern setzen: <Code>[Stromfluss]</Code>. Mehrere richtige Antworten: <Code>[Loch|Defektelektron]</Code>.</>}
          value={a.text} onChange={(e) => up({ text: e.currentTarget.value })} />
        <Text size="sm" c={count ? "dimmed" : "orange"}>{count ? `${count} Lücken erkannt` : "Noch keine Lücken erkannt."}</Text>
        <TextInput label="Zusätzliche Wörter (Ablenker)" description="Durch Komma getrennt." value={a.extraWords} onChange={(e) => up({ extraWords: e.currentTarget.value })} />
        <Select label="Antworten speichern (auf dem Server)" allowDeselect={false} value={a.saveMode}
          description="In der App bleiben Antworten immer nur auf diesem Gerät."
          onChange={(v) => v && up({ saveMode: v as ClozeSaveMode })}
          data={[
            { value: "person", label: "Pro Person (z. B. Übungen, Tests)" },
            { value: "allEdit", label: "Für alle: Bearbeitung (alle füllen gemeinsam aus)" },
            { value: "group", label: "Pro Gruppe (z. B. Gruppenarbeit)" },
            { value: "none", label: "Nicht speichern (z. B. wiederholtes Üben)" },
            { value: "all", label: "Nicht speichern – nur Lösungen" },
          ]} />
        <SegmentedControl w="fit-content" value={a.inputMode} onChange={(v) => up({ inputMode: v as any })}
          data={[{ value: "text", label: "Eintippen" }, { value: "select", label: "Aus Liste wählen" }]} />
        <Switch label="Wortliste anzeigen" checked={a.showWordBank} onChange={(e) => up({ showWordBank: e.currentTarget.checked })} />
        <Switch label="Groß- und Kleinschreibung beachten" checked={a.caseSensitive} onChange={(e) => up({ caseSensitive: e.currentTarget.checked })} />
        <Switch label="Lesende dürfen ihre Antworten prüfen" checked={a.allowCheck} onChange={(e) => up({ allowCheck: e.currentTarget.checked })} />
        <Switch label="Lesende dürfen die Lösung anzeigen" checked={a.allowSolution} onChange={(e) => up({ allowSolution: e.currentTarget.checked })} />
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={onClose}>Abbrechen</Button>
          <Button onClick={() => { const { clozeId: _id, ...rest } = a; onSave(rest); }}>Speichern</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
