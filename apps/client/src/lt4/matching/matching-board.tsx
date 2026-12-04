// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Spielfeld eines Zuordnungs-/Reihenfolge-Blocks: Karten ziehen (Maus oder
 * Finger) oder antippen und dann das Ziel antippen. Reine Anzeige ohne
 * Server-Zugriff, damit Web-Version und LT4-Docs-App dieselbe Darstellung
 * nutzen (nur relative Importe!).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ActionIcon, Text } from "@mantine/core";
import {
  IconArrowDown,
  IconArrowRight,
  IconArrowUp,
  IconCheck,
  IconGripVertical,
  IconX,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type MatchingAnswer,
  type MatchingItem,
  type MatchingTask,
  matchingStartOrder,
} from "@docmost/editor-ext";
import classes from "./matching.module.css";

const clsx = (...c: unknown[]) => c.filter(Boolean).join(" ");

type Props = {
  blockId: string;
  task: MatchingTask;
  answer: MatchingAnswer;
  onChange: (next: MatchingAnswer) => void;
  /** Nach "Prüfen": Karten grün/rot färben */
  checked: boolean;
  showSolution: boolean;
  readOnly: boolean;
};

type DragState = {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  width: number;
  active: boolean;
  overDrop: string | null;
  overIndex: number | null;
};

/** Karte auf ein Ziel legen (oder mit "pool" zurücklegen). */
export function placeMatchingCard(
  task: MatchingTask,
  answer: MatchingAnswer,
  cardId: string,
  dropId: string,
): MatchingAnswer {
  const placed = { ...answer.placed };
  if (dropId === "pool") {
    delete placed[cardId];
    return { ...answer, placed };
  }
  if (task.kind === "pairs") {
    // Jedes Ziel hat nur einen Platz: vorhandene Karte tauscht den Platz
    const prev = placed[cardId];
    const occupant = Object.keys(placed).find((k) => placed[k] === dropId && k !== cardId);
    placed[cardId] = dropId;
    if (occupant) {
      if (prev) placed[occupant] = prev;
      else delete placed[occupant];
    }
  } else {
    placed[cardId] = dropId;
  }
  return { ...answer, placed };
}

/** Reihenfolge: Karte an eine neue Stelle schieben (Index vor dem Entfernen). */
export function moveMatchingCard(order: string[], cardId: string, toIndex: number): string[] {
  const from = order.indexOf(cardId);
  if (from < 0) return order;
  const next = order.filter((id) => id !== cardId);
  let to = toIndex > from ? toIndex - 1 : toIndex;
  to = Math.max(0, Math.min(next.length, to));
  next.splice(to, 0, cardId);
  return next;
}

export default function MatchingBoard({
  blockId,
  task,
  answer,
  onChange,
  checked,
  showSolution,
  readOnly,
}: Props) {
  const { t } = useTranslation();
  const boardRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;

  const start = useMemo(() => matchingStartOrder(task, blockId), [task, blockId]);
  const byId = useMemo(() => new Map(task.items.map((i) => [i.id, i])), [task.items]);
  const order = useMemo(() => {
    if (task.kind !== "order") return [];
    return answer.order.length ? answer.order.filter((id) => byId.has(id)) : start.map((i) => i.id);
  }, [task.kind, answer.order, start, byId]);

  // Auswahl aufheben, wenn die Karte nicht mehr existiert
  useEffect(() => {
    if (selected && !byId.has(selected)) setSelected(null);
  }, [byId, selected]);

  const answerRef = useRef(answer);
  answerRef.current = answer;
  const orderRef = useRef(order);
  orderRef.current = order;

  function dropCard(cardId: string, dropId: string | null, index: number | null) {
    setSelected(null);
    if (task.kind === "order") {
      if (index === null) return;
      onChange({ ...answerRef.current, order: moveMatchingCard(orderRef.current, cardId, index) });
      return;
    }
    if (!dropId) return;
    if (dropId !== "pool" && answerRef.current.placed[cardId] === dropId) return;
    if (dropId === "pool" && !answerRef.current.placed[cardId]) return;
    onChange(placeMatchingCard(task, answerRef.current, cardId, dropId));
  }

  // Ziel unter dem Finger/Mauszeiger finden
  function hitTest(x: number, y: number, cardId: string) {
    const board = boardRef.current;
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    if (!board || !el || !board.contains(el)) return { overDrop: null, overIndex: null };
    if (task.kind === "order") {
      const cardEl = el.closest("[data-order-index]") as HTMLElement | null;
      if (cardEl) {
        const i = Number(cardEl.dataset.orderIndex);
        const r = cardEl.getBoundingClientRect();
        return { overDrop: null, overIndex: y < r.top + r.height / 2 ? i : i + 1 };
      }
      const list = el.closest("[data-matching-drop='order']");
      if (list) {
        const r = list.getBoundingClientRect();
        return { overDrop: null, overIndex: y < r.top + r.height / 2 ? 0 : orderRef.current.length };
      }
      return { overDrop: null, overIndex: null };
    }
    const drop = el.closest("[data-matching-drop]") as HTMLElement | null;
    const id = drop?.dataset.matchingDrop ?? null;
    return { overDrop: id && id !== cardId ? id : null, overIndex: null };
  }

  useEffect(() => {
    if (!drag) return;
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointerId) return;
      const dist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
      const active = d.active || dist > 6;
      const hit = active ? hitTest(e.clientX, e.clientY, d.id) : { overDrop: null, overIndex: null };
      if (active) e.preventDefault();
      setDrag({ ...d, x: e.clientX, y: e.clientY, active, ...hit });
    };
    const onUp = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d || e.pointerId !== d.pointerId) return;
      setDrag(null);
      if (d.active) {
        // Letzte Position der Bewegung nehmen (pointerup liefert bei Touch
        // nicht überall verlässliche Koordinaten)
        const hit = hitTest(d.x, d.y, d.id);
        dropCard(d.id, hit.overDrop, hit.overIndex);
      } else {
        clickCard(d.id);
      }
    };
    const onCancel = () => setDrag(null);
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, [drag?.id, drag?.pointerId]);

  function onCardPointerDown(e: React.PointerEvent<HTMLElement>, id: string) {
    if (readOnly || e.button !== 0) return;
    // Buttons in der Karte (hoch/runter) selbst behandeln lassen
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    setDrag({
      id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      offsetX: e.clientX - r.left,
      offsetY: e.clientY - r.top,
      width: r.width,
      active: false,
      overDrop: null,
      overIndex: null,
    });
  }

  function clickCard(id: string) {
    if (readOnly) return;
    if (task.kind === "order") {
      if (selected && selected !== id) {
        // ausgewählte Karte an die Stelle der angetippten schieben
        const from = orderRef.current.indexOf(selected);
        const to = orderRef.current.indexOf(id);
        dropCard(selected, null, to > from ? to + 1 : to);
        return;
      }
    } else if (selected && selected !== id && answerRef.current.placed[id]) {
      // auf eine abgelegte Karte tippen = deren Platz nehmen
      dropCard(selected, answerRef.current.placed[id], null);
      return;
    }
    setSelected((s) => (s === id ? null : id));
  }

  function clickDrop(dropId: string) {
    if (readOnly || !selected) return;
    dropCard(selected, dropId, null);
  }

  const keyActivate = (fn: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      fn();
    }
  };

  // Bewertung nach dem Prüfen
  const verdict = (it: MatchingItem, index?: number): "ok" | "bad" | null => {
    if (!checked) return null;
    if (task.kind === "order") {
      if (!answer.order.length) return null;
      return task.items[index ?? -1]?.id === it.id ? "ok" : "bad";
    }
    const tid = answer.placed[it.id];
    if (!tid) return null;
    return tid === it.targetId ? "ok" : "bad";
  };

  const dragging = drag?.active ? drag.id : null;

  const renderCard = (it: MatchingItem, opts: { index?: number; compact?: boolean } = {}) => {
    const v = verdict(it, opts.index);
    return (
      <div
        key={it.id}
        className={clsx(
          classes.card,
          readOnly && classes.cardReadOnly,
          selected === it.id && classes.cardSelected,
          dragging === it.id && classes.cardGhost,
          v === "ok" && classes.cardOk,
          v === "bad" && classes.cardBad,
          opts.compact && classes.cardCompact,
        )}
        data-matching-card={it.id}
        data-order-index={opts.index}
        role="button"
        tabIndex={readOnly ? -1 : 0}
        aria-pressed={selected === it.id}
        onPointerDown={(e) => onCardPointerDown(e, it.id)}
        onKeyDown={keyActivate(() => clickCard(it.id))}
        onDragStart={(e) => e.preventDefault()}
      >
        {!readOnly && <IconGripVertical size={14} className={classes.grip} />}
        {task.kind === "order" && opts.index !== undefined && (
          <span className={classes.position}>{opts.index + 1}.</span>
        )}
        <span className={classes.cardText}>{it.text}</span>
        {v === "ok" && <IconCheck size={16} className={classes.markOk} aria-label={t("Correct")} />}
        {v === "bad" && <IconX size={16} className={classes.markBad} aria-label={t("Wrong")} />}
        {task.kind === "order" && showSolution && opts.index !== undefined && (
          <Text size="xs" fw={600} c="green.7" className={classes.solutionPos}>
            {t("Place {{n}}", { n: task.items.findIndex((x) => x.id === it.id) + 1 })}
          </Text>
        )}
        {task.kind === "order" && !readOnly && opts.index !== undefined && (
          <span className={classes.moveButtons}>
            <ActionIcon
              size="sm"
              variant="subtle"
              color="gray"
              aria-label={t("Move up")}
              disabled={opts.index === 0}
              onClick={() => dropCard(it.id, null, opts.index! - 1)}
            >
              <IconArrowUp size={14} />
            </ActionIcon>
            <ActionIcon
              size="sm"
              variant="subtle"
              color="gray"
              aria-label={t("Move down")}
              disabled={opts.index === order.length - 1}
              onClick={() => dropCard(it.id, null, opts.index! + 2)}
            >
              <IconArrowDown size={14} />
            </ActionIcon>
          </span>
        )}
      </div>
    );
  };

  const dropProps = (dropId: string) => ({
    "data-matching-drop": dropId,
    onClick: (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest("[data-matching-card]")) return;
      clickDrop(dropId);
    },
    onKeyDown: keyActivate(() => clickDrop(dropId)),
    tabIndex: selected && !readOnly ? 0 : -1,
  });

  const pool = task.kind === "order" ? [] : start.filter((it) => !answer.placed[it.id]);
  const inTarget = (targetId: string) =>
    start.filter((it) => answer.placed[it.id] === targetId);

  const floating =
    drag?.active && byId.get(drag.id)
      ? createPortal(
          <div
            className={clsx(classes.card, classes.cardFloating)}
            style={{
              left: drag.x - drag.offsetX,
              top: drag.y - drag.offsetY,
              width: Math.min(drag.width, 360),
            }}
          >
            <IconGripVertical size={14} className={classes.grip} />
            <span className={classes.cardText}>{byId.get(drag.id)!.text}</span>
          </div>,
          document.body,
        )
      : null;

  if (task.kind === "order") {
    return (
      <div ref={boardRef} className={classes.board}>
        <div className={classes.orderList} {...dropProps("order")}>
          {order.map((id, index) => {
            const it = byId.get(id);
            if (!it) return null;
            return (
              <div key={id} className={classes.orderSlot}>
                {drag?.active && drag.overIndex === index && <div className={classes.insertLine} />}
                {renderCard(it, { index })}
              </div>
            );
          })}
          {drag?.active && drag.overIndex === order.length && <div className={classes.insertLine} />}
        </div>
        {!readOnly && (
          <Text size="xs" c="dimmed" mt={6}>
            {t("Drag the cards or use the arrows. Tap a card and then another card to move it there.")}
          </Text>
        )}
        {floating}
      </div>
    );
  }

  return (
    <div ref={boardRef} className={classes.board}>
      <div
        className={clsx(
          classes.pool,
          drag?.overDrop === "pool" && classes.dropOver,
          selected && answer.placed[selected] && classes.dropReady,
        )}
        {...dropProps("pool")}
      >
        {pool.length ? (
          pool.map((it) => renderCard(it))
        ) : (
          <Text size="xs" c="dimmed">
            {t("All cards placed.")}
          </Text>
        )}
      </div>
      {!readOnly && (
        <Text size="xs" c="dimmed" mt={4} mb={8}>
          {task.kind === "pairs"
            ? t("Drag each card next to the matching term, or tap a card and then its place.")
            : t("Drag each card into the matching group, or tap a card and then the group.")}
        </Text>
      )}

      {task.kind === "pairs" ? (
        <div className={classes.pairs}>
          {task.targets.map((target) => {
            const cards = inTarget(target.id);
            const solution = task.items.find((i) => i.targetId === target.id);
            return (
              <div key={target.id} className={classes.pairRow}>
                <div className={classes.term}>{target.text}</div>
                <IconArrowRight size={16} className={classes.pairArrow} />
                <div
                  className={clsx(
                    classes.slot,
                    drag?.overDrop === target.id && classes.dropOver,
                    selected && !readOnly && classes.dropReady,
                  )}
                  {...dropProps(target.id)}
                >
                  {cards.length ? cards.map((it) => renderCard(it, { compact: true })) : (
                    <span className={classes.slotEmpty}>{t("Drop here")}</span>
                  )}
                  {showSolution && solution && cards[0]?.id !== solution.id && (
                    <Text size="xs" fw={600} c="green.7" className={classes.solutionHint}>
                      {solution.text}
                    </Text>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className={classes.categories}>
          {task.targets.map((target) => {
            const cards = inTarget(target.id);
            const solution = task.items.filter((i) => i.targetId === target.id);
            return (
              <div
                key={target.id}
                className={clsx(
                  classes.category,
                  drag?.overDrop === target.id && classes.dropOver,
                  selected && !readOnly && classes.dropReady,
                )}
                {...dropProps(target.id)}
              >
                <div className={classes.categoryTitle}>{target.text}</div>
                <div className={classes.categoryCards}>
                  {cards.map((it) => renderCard(it, { compact: true }))}
                  {!cards.length && <span className={classes.slotEmpty}>{t("Drop here")}</span>}
                </div>
                {showSolution && (
                  <Text size="xs" fw={600} c="green.7" mt={6}>
                    {t("Solution")}: {solution.map((s) => s.text).join(", ") || "–"}
                  </Text>
                )}
              </div>
            );
          })}
        </div>
      )}
      {floating}
    </div>
  );
}
