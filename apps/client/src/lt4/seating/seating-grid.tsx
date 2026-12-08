// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Raster des Sitzplans (Tafel oben). Wird für Sitzplan, Anwesenheit und
// Lesende benutzt; was ein Klick/Ziehen bewirkt, entscheidet der Block.
import { Fragment } from "react";
import { Box, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import {
  type AttendanceStatus,
  type SeatingAttributes,
  type SeatingSeat,
  seatingGrid,
} from "@docmost/editor-ext";
import classes from "./seating.module.css";
import type { DragPayload, DragState } from "./use-seat-drag";

export const seatKey = (s: { x: number; y: number }) => `seat:${s.x}:${s.y}`;

export function parseSeatKey(key: string): { x: number; y: number } | null {
  const m = /^seat:(\d+):(\d+)$/.exec(key);
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
}

const cx = (...c: unknown[]) => c.filter(Boolean).join(" ");

export default function SeatingGrid(props: {
  attrs: SeatingAttributes;
  /** Plätze an-/abschalten statt Personen bewegen */
  editLayout?: boolean;
  /** Personen ziehen/tauschen */
  canMove?: boolean;
  /** Klick auf einen Platz (Anwesenheit, Auswahl) */
  onSeatClick?: (seat: SeatingSeat) => void;
  onToggleCell?: (x: number, y: number) => void;
  statusOf?: (personId: string) => AttendanceStatus | null;
  groupColorOf?: (personId: string) => string | null;
  selectedKey?: string | null;
  pickedPersonId?: string | null;
  myPersonId?: string | null;
  drag?: DragState | null;
  bind?: (payload: DragPayload) => Record<string, any>;
}) {
  const { t } = useTranslation();
  const { attrs, editLayout, canMove, drag, bind } = props;
  const grid = seatingGrid(attrs);
  const nameOf = (id: string | null) =>
    id ? attrs.people.find((p) => p.id === id)?.name ?? "" : "";
  const statusLabel: Record<AttendanceStatus, string> = {
    present: t("Present"),
    absent: t("Absent"),
    late: t("Late"),
    excused: t("Excused"),
  };

  return (
    <Box>
      <div className={classes.board}>{t("Blackboard")}</div>
      <div className={classes.gridScroll} data-seating-interactive>
        <div
          className={classes.grid}
          style={{ gridTemplateColumns: `repeat(${attrs.cols}, minmax(58px, 112px))` }}
        >
          {grid.map((row, y) => (
            <Fragment key={y}>
              {row.map((seat, x) => {
                if (!seat) {
                  return (
                    <div
                      key={`${x}:${y}`}
                      className={cx(
                        classes.cell,
                        classes.empty,
                        editLayout && classes.emptyEditable,
                      )}
                      onClick={editLayout ? () => props.onToggleCell?.(x, y) : undefined}
                      title={editLayout ? t("Add seat") : undefined}
                    />
                  );
                }
                const key = seatKey(seat);
                const name = nameOf(seat.personId);
                const status = seat.personId ? props.statusOf?.(seat.personId) ?? null : null;
                const color = seat.personId ? props.groupColorOf?.(seat.personId) ?? null : null;
                const draggable = !!canMove && !editLayout && !!seat.personId && !!bind;
                const clickable = editLayout || !!props.onSeatClick;
                const handlers = draggable
                  ? bind!({ source: key, label: name })
                  : clickable
                    ? {
                        onClick: () =>
                          editLayout ? props.onToggleCell?.(x, y) : props.onSeatClick?.(seat),
                      }
                    : {};
                return (
                  <div
                    key={key}
                    data-drop={canMove && !editLayout ? key : undefined}
                    className={cx(
                      classes.cell,
                      classes.seat,
                      status && classes[`status-${status}`],
                      !name && classes.seatFree,
                      draggable && classes.seatGrab,
                      (clickable || draggable) && classes.seatClickable,
                      props.selectedKey === key && classes.seatSelected,
                      drag && drag.over === key && drag.payload.source !== key && classes.seatDropTarget,
                      drag && drag.payload.source === key && classes.seatDragging,
                      seat.personId && seat.personId === props.pickedPersonId && classes.picked,
                    )}
                    title={
                      editLayout
                        ? t("Remove seat")
                        : status
                          ? `${name}: ${statusLabel[status]}`
                          : name || undefined
                    }
                    {...handlers}
                  >
                    {name ? (
                      <span className={classes.seatName}>
                        {name}
                        {seat.personId === props.myPersonId ? " ★" : ""}
                      </span>
                    ) : (
                      <span>{editLayout ? "×" : t("free")}</span>
                    )}
                    {status && <span className={classes.seatMeta}>{statusLabel[status]}</span>}
                    {color && (
                      <span className={classes.groupDot} style={{ background: color }} />
                    )}
                  </div>
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>
      {editLayout && (
        <Text size="xs" c="dimmed" ta="center" mt={6}>
          {t("Click empty cells to add seats, click seats to remove them.")}
        </Text>
      )}
    </Box>
  );
}
