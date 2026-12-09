// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Schaltungssimulator-Block: Bauteile ziehen und verbinden, Simulation mit
 * animiertem Strom, Messgeräte, Logik, Bausteine und Aufgaben. Web + App
 * (nur relative Importe), Antworten speichert `task`, Bausteine `library`.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { NodeViewWrapper } from "@tiptap/react";
import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Menu,
  Select,
  Slider,
  Text,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconCheck,
  IconChevronDown,
  IconCircuitResistor,
  IconCpu,
  IconDeviceFloppy,
  IconDownload,
  IconUpload,
  IconEye,
  IconEyeOff,
  IconHandFinger,
  IconLine,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconRefresh,
  IconRotateClockwise,
  IconTemplate,
  IconMaximize,
  IconMinimize,
  IconTestPipe,
  IconTrash,
  IconZoomIn,
  IconZoomOut,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type CircuitAttributes,
  type CircuitChipDef,
  type CircuitControls,
  type CircuitElement,
  type CircuitElType,
  BUILTIN_CHIPS,
  CIRCUIT_EXAMPLES,
  CIRCUIT_TYPES,
  chipDefFor,
  circuitExample,
  circuitLabels,
  circuitTaskItems,
  flattenCircuit,
  formatSI,
  isGateType,
  normalizeChips,
  normalizeCircuitQuestions,
  normalizeCircuitTolerance,
  elTerminals,
  normalizeElements,
  rheostatValue,
  switch2Pos,
  switchClosed,
  checkCircuitAnswer,
} from "@docmost/editor-ext";
import {
  type SciBlockProps,
  clsx,
  useEditDialog,
  useEditable,
} from "../science/sci-task";
import sciClasses from "../science/science.module.css";
import CircuitCanvas, {
  type CircuitTool,
  ZOOM_MAX,
  ZOOM_MIN,
  rotateElement,
  zoomStep,
} from "./circuit-canvas";
import CircuitEditModal from "./circuit-edit-modal";
import CircuitElementPanel from "./circuit-element-panel";
import CircuitTaskList from "./circuit-task-list";
import ChipSaveModal from "./chip-save-modal";
import ChipViewModal, {
  type ChipViewEntry,
  chipViewEntry,
} from "./chip-view-modal";
import { EXAMPLE_LABEL, PALETTE, TYPE_LABEL } from "./circuit-texts";
import { useCircuitSim } from "./use-circuit-sim";
import classes from "./circuit.module.css";

export type ChipLibraryItem = {
  id: string;
  name: string;
  description?: string | null;
  definition: CircuitChipDef;
  canEdit: boolean;
  creatorName?: string | null;
};

/** Gemeinsame Bibliothek eigener Bausteine (Web: Server, App: Gerät) */
export type ChipLibraryApi = {
  list: () => Promise<ChipLibraryItem[]>;
  save: (input: {
    name: string;
    description: string;
    definition: {
      elements: CircuitElement[];
      chips: Record<string, CircuitChipDef>;
      pinOrder?: string[];
    };
  }) => Promise<CircuitChipDef>;
  remove: (id: string) => Promise<void>;
  /** Baustein in der Bibliothek ändern (liefert die neue Fassung) */
  update?: (input: {
    id: string;
    name: string;
    description: string;
    definition: {
      elements: CircuitElement[];
      chips: Record<string, CircuitChipDef>;
      pinOrder?: string[];
    };
  }) => Promise<CircuitChipDef>;
  /** Hinweis, wo gespeichert wird */
  scopeHint?: string;
};

export type CircuitBlockProps = SciBlockProps & { library?: ChipLibraryApi };

const SPEEDS = [
  { value: "0.01", label: "1 %" },
  { value: "0.1", label: "10 %" },
  { value: "0.25", label: "25 %" },
  { value: "1", label: "100 %" },
  { value: "4", label: "400 %" },
];

export default function CircuitBlock(props: CircuitBlockProps) {
  const {
    node,
    editor,
    updateAttributes,
    selected,
    canControl,
    task,
    library,
  } = props;
  const { t } = useTranslation();
  const attrs = node.attrs as CircuitAttributes;
  const blockId = attrs.circuitId || "";
  const editing = useEditable(editor);
  const [editOpen, setEditOpen] = useEditDialog(
    editor,
    "circuit",
    blockId,
    editing,
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Vollbild: Block deckt das Fenster ab (Menüs bleiben sichtbar), zusätzlich Browser-Vollbild
  const [full, setFull] = useState(false);
  const [fit, setFit] = useState<{ w: number; h: number } | null>(null);
  const enterFull = () => {
    setFull(true);
    document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  const exitFull = () => {
    setFull(false);
    if (document.fullscreenElement)
      document.exitFullscreen?.().catch(() => undefined);
  };
  useEffect(() => {
    if (!full) {
      setFit(null);
      return;
    }
    const onFs = () => {
      if (!document.fullscreenElement) setFull(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.fullscreenElement) setFull(false);
    };
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("keydown", onKey);
    const wrap = wrapRef.current;
    const ro = wrap
      ? new ResizeObserver(() =>
          setFit({ w: wrap.clientWidth, h: wrap.clientHeight }),
        )
      : null;
    if (wrap && ro) ro.observe(wrap);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      window.removeEventListener("keydown", onKey);
      ro?.disconnect();
      document.body.style.overflow = prevOverflow;
    };
  }, [full]);

  const storedElements = useMemo(
    () => normalizeElements(attrs.elements),
    [attrs.elements],
  );
  const storedChips = useMemo(() => normalizeChips(attrs.chips), [attrs.chips]);

  // Lesende probieren an einer eigenen Kopie
  const [explore, setExplore] = useState(false);
  const [localElements, setLocalElements] = useState<CircuitElement[] | null>(
    null,
  );
  const [localChips, setLocalChips] = useState<Record<string, CircuitChipDef>>(
    {},
  );
  // Eigenen Baustein bearbeiten: seine Schaltung wird lokal geöffnet, der Block bleibt unverändert
  const [chipEdit, setChipEdit] = useState<{
    item: ChipLibraryItem;
    prevLocal: CircuitElement[] | null;
    prevChips: Record<string, CircuitChipDef>;
    width: number;
    height: number;
  } | null>(null);
  const writesDoc = editing && !chipEdit;
  const [chipView, setChipView] = useState<ChipViewEntry | null>(null);
  const skipPlace = useRef(false);
  const elements =
    (chipEdit || (!editing && explore)) && localElements
      ? localElements
      : storedElements;
  const chips = useMemo(
    () => ({ ...storedChips, ...localChips }),
    [storedChips, localChips],
  );
  const structureEditable =
    editing || (explore && attrs.allowExplore) || !!chipEdit;

  const [controls, setControls] = useState<CircuitControls>({});
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState<number>(
    Number(attrs.speed) > 0 ? Number(attrs.speed) : 1,
  );
  useEffect(() => {
    if (Number(attrs.speed) > 0) setSpeed(Number(attrs.speed));
  }, [attrs.speed]);
  const [tool, setTool] = useState<CircuitTool>({ kind: "select" });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const setSelectedId = (id: string | null) => setSelectedIds(id ? [id] : []);
  const [zoom, setZoom] = useState(1);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [showSolution, setShowSolution] = useState(false);
  const [saveChipOpen, setSaveChipOpen] = useState(false);
  const history = useRef<CircuitElement[][]>([]);
  const future = useRef<CircuitElement[][]>([]);

  // Schalterstellungen der Lesenden zurücksetzen, wenn sich die Schaltung ändert
  useEffect(() => {
    if (editing) setControls({});
  }, [attrs.elements, editing]);
  useEffect(() => {
    if (!editing) setTool({ kind: "select" });
  }, [editing]);

  const flat = useMemo(
    () => flattenCircuit(elements, chips),
    [elements, chips],
  );
  const { result, time, phases, reset } = useCircuitSim({
    elements: flat,
    controls,
    speed,
    running,
    containerRef,
  });
  const labels = useMemo(() => circuitLabels(elements), [elements]);

  const seeSolutions = showSolution || task.solutionOnly;
  const readingsHidden = !!attrs.hideReadings && !canControl && !seeSolutions;

  const setElements = (
    next: CircuitElement[],
    extraChips?: Record<string, CircuitChipDef>,
  ) => {
    history.current.push(elements);
    if (history.current.length > 60) history.current.shift();
    future.current = [];
    if (writesDoc) {
      const patch: Partial<CircuitAttributes> = { elements: next };
      if (extraChips) patch.chips = { ...storedChips, ...extraChips };
      updateAttributes(patch);
    } else {
      setLocalElements(next);
      if (extraChips) setLocalChips((c) => ({ ...c, ...extraChips }));
    }
  };
  const applyElements = (next: CircuitElement[]) => {
    if (writesDoc) updateAttributes({ elements: next });
    else setLocalElements(next);
  };
  const undo = () => {
    const prev = history.current.pop();
    if (!prev) return;
    future.current.push(elements);
    applyElements(prev);
    setSelectedIds([]);
  };
  const redo = () => {
    const next = future.current.pop();
    if (!next) return;
    history.current.push(elements);
    applyElements(next);
    setSelectedIds([]);
  };

  // Tastenkürzel im ganzen Block (auch nach Klick auf die Werkzeugleiste)
  const onBodyKey = (e: React.KeyboardEvent) => {
    if (!structureEditable) return;
    const tgt = e.target as HTMLElement;
    if (tgt.closest("input, textarea, select")) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && (k === "y" || (k === "z" && e.shiftKey))) {
      e.preventDefault();
      redo();
    } else if (mod && k === "z") {
      e.preventDefault();
      undo();
    } else if (!mod && !e.altKey && k === "w") {
      e.preventDefault();
      setTool({ kind: "place", type: "wire" });
    } else if (!mod && !e.altKey && k === "s") {
      e.preventDefault();
      setTool({ kind: "select" });
    }
  };

  const toggle = (el: CircuitElement) => {
    if (el.type === "switch" || el.type === "logicin") {
      const key = el.type === "switch" ? "closed" : "on";
      const cur =
        el.type === "switch"
          ? switchClosed(el, controls)
          : (controls.switches?.[el.id] ?? el.v?.on ?? 0) >= 0.5;
      const next = cur ? 0 : 1;
      setControls((c) => ({
        ...c,
        switches: { ...c.switches, [el.id]: next },
      }));
      // Ausgangsstellung speichern, wenn die Schaltung bearbeitet wird
      if (editing)
        setElements(
          elements.map((x) =>
            x.id === el.id ? { ...x, v: { ...x.v, [key]: next } } : x,
          ),
        );
    } else if (el.type === "switch2") {
      const next = switch2Pos(el, controls) ? 0 : 1;
      setControls((c) => ({
        ...c,
        switches: { ...c.switches, [el.id]: next },
      }));
      if (editing)
        setElements(
          elements.map((x) =>
            x.id === el.id ? { ...x, v: { ...x.v, pos: next } } : x,
          ),
        );
    }
  };
  const press = (el: CircuitElement, down: boolean) =>
    setControls((c) => ({ ...c, pressed: { ...c.pressed, [el.id]: down } }));

  const startExplore = () => {
    setLocalElements(storedElements);
    setLocalChips({});
    setExplore(true);
  };
  const stopExplore = () => {
    setExplore(false);
    setLocalElements(null);
    setLocalChips({});
    setSelectedId(null);
    setTool({ kind: "select" });
    history.current = [];
    future.current = [];
  };

  const loadExample = (id: string) => {
    const ex = circuitExample(id);
    if (!ex) return;
    setSelectedId(null);
    setControls({});
    reset();
    if (writesDoc) {
      history.current.push(elements);
      updateAttributes({
        elements: ex.elements,
        ...(ex.width ? { width: ex.width } : {}),
        ...(ex.height ? { height: ex.height } : {}),
        ...(!attrs.title && ex.title ? { title: ex.title } : {}),
      });
    } else setLocalElements(ex.elements);
  };

  const libraryQuery = useLibrary(library, structureEditable);
  const importRef = useRef<HTMLInputElement>(null);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const importChips = async (file: File) => {
    if (!library) return;
    try {
      const data = JSON.parse(await file.text());
      const list: any[] = Array.isArray(data?.chips)
        ? data.chips
        : Array.isArray(data)
          ? data
          : [];
      let ok = 0;
      let failed = 0;
      let skipped = 0;
      const known = new Set(
        libraryQuery.items.map(
          (i) =>
            `${i.name}\u0000${JSON.stringify(normalizeElements(i.definition.elements ?? []))}`,
        ),
      );
      for (const c of list.slice(0, 200)) {
        if (!c?.name || !Array.isArray(c?.definition?.elements)) {
          failed += 1;
          continue;
        }
        if (
          known.has(
            `${String(c.name).slice(0, 40)}\u0000${JSON.stringify(normalizeElements(c.definition.elements))}`,
          )
        ) {
          skipped += 1;
          continue;
        }
        try {
          await library.save({
            name: String(c.name).slice(0, 40),
            description: String(c.description ?? "").slice(0, 200),
            definition: {
              elements: c.definition.elements,
              chips: c.definition.chips ?? {},
              ...(Array.isArray(c.definition.pinOrder)
                ? { pinOrder: c.definition.pinOrder }
                : {}),
            },
          });
          ok += 1;
        } catch {
          failed += 1;
        }
      }
      setImportMsg(
        (skipped
          ? t("{{count}} already in the library.", { count: skipped }) + " "
          : "") +
          (failed
            ? t("{{ok}} chips imported, {{failed}} could not be imported.", {
                ok,
                failed,
              })
            : t("{{ok}} chips imported.", { ok })),
      );
      libraryQuery.refresh();
    } catch {
      setImportMsg(t("The file is not a chip export."));
    }
  };
  const placeChip = (def: CircuitChipDef) => {
    // Beschreibung in den Block übernehmen (eigene Bausteine, immer die aktuelle Fassung)
    if (
      !BUILTIN_CHIPS.some((b) => b.id === def.id) &&
      !sameChip(chips[def.id], def)
    ) {
      if (writesDoc) updateAttributes(chipUpdatePatch(def));
      else setLocalChips((c) => ({ ...c, [def.id]: def }));
    }
    setTool({ kind: "chip", chipId: def.id, pins: def.pins.length });
  };

  /** Block-Kopie eines Bausteins ersetzen und Pin-Anzahl der Instanzen anpassen */
  const chipUpdatePatch = (
    def: CircuitChipDef,
  ): Partial<CircuitAttributes> => ({
    chips: { ...storedChips, [def.id]: def },
    elements: storedElements.map((e) =>
      e.type === "chip" && e.chip === def.id
        ? { ...e, v: { ...e.v, pins: def.pins.length } }
        : e,
    ),
  });

  // Bausteine, deren Fassung in der Bibliothek neuer ist als die Kopie im Block
  const outdatedChips =
    editing && !chipEdit
      ? libraryQuery.items.filter(
          (i) =>
            storedChips[i.definition.id] &&
            !sameChip(storedChips[i.definition.id], i.definition),
        )
      : [];

  const startChipEdit = (item: ChipLibraryItem) => {
    const def = item.definition;
    const els = normalizeElements(def.elements ?? []);
    let maxX = 0;
    let maxY = 0;
    for (const e of els)
      for (const p of [e.a, e.b, ...elTerminals(e)]) {
        maxX = Math.max(maxX, p[0]);
        maxY = Math.max(maxY, p[1]);
      }
    setChipEdit({
      item,
      prevLocal: localElements,
      prevChips: localChips,
      width: Math.max(40, Math.min(120, maxX + 4)),
      height: Math.max(22, Math.min(120, maxY + 4)),
    });
    setLocalElements(els);
    setLocalChips((c) => ({ ...c, ...(def.chips ?? {}) }));
    setSelectedIds([]);
    setTool({ kind: "select" });
    history.current = [];
    future.current = [];
  };
  const endChipEdit = (saved?: CircuitChipDef) => {
    if (!chipEdit) return;
    setLocalElements(chipEdit.prevLocal);
    setLocalChips(
      saved ? { ...chipEdit.prevChips, [saved.id]: saved } : chipEdit.prevChips,
    );
    setChipEdit(null);
    setSelectedIds([]);
    setTool({ kind: "select" });
    history.current = [];
    future.current = [];
    if (saved && editing && storedChips[saved.id])
      updateAttributes(chipUpdatePatch(saved));
    libraryQuery.refresh();
  };

  const selectedEl = elements.find((e) => e.id === selectedId) ?? null;
  const infoEl = elements.find((e) => e.id === (hoverId ?? selectedId)) ?? null;
  const hasPins = elements.some((e) => e.type === "pin");
  const warnings = result?.warnings ?? [];
  const width = chipEdit
    ? chipEdit.width
    : Math.max(8, Math.min(120, Number(attrs.width) || 40));
  const height = chipEdit
    ? chipEdit.height
    : Math.max(8, Math.min(120, Number(attrs.height) || 22));

  // Aufgaben
  const taskMode =
    !!attrs.taskMode && normalizeCircuitQuestions(attrs.questions).length > 0;
  // In Aufgaben würde Ausprobieren (eigene Messgeräte, Bauteilwerte) die Lösung verraten
  const exploreAllowed =
    !!attrs.allowExplore && !(taskMode && !canControl && !seeSolutions);
  const items = useMemo(
    () =>
      taskMode
        ? circuitTaskItems({
            ...attrs,
            elements: storedElements,
            chips: storedChips,
          })
        : [],
    [taskMode, attrs, storedElements, storedChips],
  );
  const tol = normalizeCircuitTolerance(attrs.tolerance);
  const scorable = items.filter((i) => i.expected !== null);
  const score = scorable.filter(
    (i) => checkCircuitAnswer(i, task.values[i.key] ?? "", tol).ok,
  ).length;
  const anyAnswer = Object.values(task.values).some((v) => String(v).trim());

  return (
    <NodeViewWrapper
      className={clsx(
        sciClasses.wrapper,
        selected && editing && sciClasses.selected,
        full && classes.fullscreen,
      )}
      contentEditable={false}
      data-circuit-id={blockId}
      ref={containerRef}
    >
      <Group
        justify="space-between"
        wrap="nowrap"
        className={sciClasses.header}
      >
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconCircuitResistor size={18} className={sciClasses.headerIcon} />
          <Text fw={600} truncate>
            {attrs.title || t("Circuit simulator")}
          </Text>
        </Group>
        <Group gap={2} wrap="nowrap" data-circuit-interactive>
          {taskMode && task.headerExtras}
          <Tooltip
            label={full ? t("Exit full screen (Esc)") : t("Full screen")}
            withArrow
          >
            <ActionIcon
              variant="subtle"
              color="gray"
              onClick={() => (full ? exitFull() : enterFull())}
              aria-label={full ? t("Exit full screen (Esc)") : t("Full screen")}
            >
              {full ? <IconMinimize size={16} /> : <IconMaximize size={16} />}
            </ActionIcon>
          </Tooltip>
          {!editing && !chipEdit && (exploreAllowed || explore) && (
            <Tooltip
              label={
                explore
                  ? t("Back to the original circuit")
                  : t("Try out: change the circuit yourself (not saved)")
              }
              withArrow
            >
              <Button
                size="compact-xs"
                variant={explore ? "light" : "subtle"}
                color={explore ? "orange" : "gray"}
                leftSection={<IconTestPipe size={14} />}
                onClick={() => (explore ? stopExplore() : startExplore())}
              >
                {explore ? t("End trying out") : t("Try out")}
              </Button>
            </Tooltip>
          )}
          {editing && (
            <>
              {taskMode && (
                <Tooltip
                  label={
                    showSolution ? t("Hide solutions") : t("Show solutions")
                  }
                  withArrow
                >
                  <ActionIcon
                    variant={showSolution ? "light" : "subtle"}
                    color={showSolution ? "green" : "gray"}
                    onClick={() => setShowSolution((v) => !v)}
                    aria-label={
                      showSolution ? t("Hide solutions") : t("Show solutions")
                    }
                  >
                    {showSolution ? (
                      <IconEyeOff size={18} />
                    ) : (
                      <IconEye size={18} />
                    )}
                  </ActionIcon>
                </Tooltip>
              )}
              <Tooltip label={t("Settings")} withArrow>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  onClick={() => setEditOpen(true)}
                  aria-label={t("Settings")}
                >
                  <IconPencil size={18} />
                </ActionIcon>
              </Tooltip>
            </>
          )}
        </Group>
      </Group>

      {attrs.prompt?.trim() && (
        <Text size="sm" className={sciClasses.prompt}>
          {attrs.prompt}
        </Text>
      )}

      <div
        data-circuit-interactive
        className={classes.body}
        onKeyDown={onBodyKey}
      >
        {structureEditable && (
          <div className={classes.toolbar}>
            <Tooltip
              label={t("Select and move (S; R rotates, Del deletes)")}
              withArrow
            >
              <ActionIcon
                variant={tool.kind === "select" ? "filled" : "default"}
                onClick={() => setTool({ kind: "select" })}
                aria-label={t("Select")}
              >
                <IconHandFinger size={16} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={t("Draw wire (W)")} withArrow>
              <ActionIcon
                variant={
                  tool.kind === "place" && tool.type === "wire"
                    ? "filled"
                    : "default"
                }
                onClick={() => setTool({ kind: "place", type: "wire" })}
                aria-label={t("Draw wire")}
              >
                <IconLine size={16} />
              </ActionIcon>
            </Tooltip>
            <Menu shadow="md" width={250} position="bottom-start" withinPortal>
              <Menu.Target>
                <Button
                  size="xs"
                  variant={
                    tool.kind === "place" && tool.type !== "wire"
                      ? "filled"
                      : "default"
                  }
                  rightSection={<IconChevronDown size={14} />}
                >
                  {tool.kind === "place" && tool.type !== "wire"
                    ? t(TYPE_LABEL[tool.type])
                    : t("Components")}
                </Button>
              </Menu.Target>
              <Menu.Dropdown style={{ maxHeight: 420, overflowY: "auto" }}>
                {PALETTE.map((g, gi) => (
                  <div key={g.group}>
                    {gi > 0 && <Menu.Divider />}
                    <Menu.Label>{t(g.group)}</Menu.Label>
                    {g.types.map((type) => (
                      <Menu.Item
                        key={type}
                        onClick={() => setTool({ kind: "place", type })}
                      >
                        {t(TYPE_LABEL[type])}
                      </Menu.Item>
                    ))}
                  </div>
                ))}
              </Menu.Dropdown>
            </Menu>
            <Menu shadow="md" width={280} position="bottom-start" withinPortal>
              <Menu.Target>
                <Button
                  size="xs"
                  variant={tool.kind === "chip" ? "filled" : "default"}
                  leftSection={<IconCpu size={14} />}
                  rightSection={<IconChevronDown size={14} />}
                >
                  {t("Chips")}
                </Button>
              </Menu.Target>
              <Menu.Dropdown style={{ maxHeight: 420, overflowY: "auto" }}>
                <Menu.Label>{t("74xx logic chips")}</Menu.Label>
                {BUILTIN_CHIPS.map((c) => (
                  <Menu.Item key={c.id} onClick={() => placeChip(c)}>
                    <b>{c.name}</b>{" "}
                    <Text span size="xs" c="dimmed">
                      {t(c.description ?? "")}
                    </Text>
                  </Menu.Item>
                ))}
                {library && (
                  <>
                    <Menu.Divider />
                    <Menu.Label>{t("Own chips")}</Menu.Label>
                    {libraryQuery.loading && (
                      <Menu.Item disabled>{t("Loading...")}</Menu.Item>
                    )}
                    {!libraryQuery.loading &&
                      libraryQuery.items.length === 0 && (
                        <Menu.Item disabled>{t("No own chips yet")}</Menu.Item>
                      )}
                    {libraryQuery.items.map((c) => (
                      <Menu.Item
                        key={c.id}
                        component="div"
                        onClick={() => {
                          if (skipPlace.current) {
                            skipPlace.current = false;
                            return;
                          }
                          placeChip(c.definition);
                        }}
                        rightSection={
                          <Group gap={2} wrap="nowrap">
                            <ActionIcon
                              size="sm"
                              variant="subtle"
                              color="gray"
                              aria-label={t("Export chip")}
                              title={t("Export chip")}
                              onClick={() => {
                                skipPlace.current = true;
                                exportChips([c]);
                              }}
                            >
                              <IconDownload size={14} />
                            </ActionIcon>
                            {c.canEdit && library.update && (
                              <ActionIcon
                                size="sm"
                                variant="subtle"
                                color="gray"
                                aria-label={t("Edit chip")}
                                title={t("Edit chip")}
                                onClick={() => {
                                  // Menü schließen lassen, aber nicht platzieren
                                  skipPlace.current = true;
                                  startChipEdit(c);
                                }}
                              >
                                <IconPencil size={14} />
                              </ActionIcon>
                            )}
                            {c.canEdit && (
                              <ActionIcon
                                size="sm"
                                variant="subtle"
                                color="red"
                                aria-label={t("Delete")}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (
                                    window.confirm(
                                      t(
                                        "Delete the chip {{name}} from the library?",
                                        { name: c.name },
                                      ),
                                    )
                                  ) {
                                    library
                                      .remove(c.id)
                                      .then(libraryQuery.refresh);
                                  }
                                }}
                              >
                                <IconTrash size={14} />
                              </ActionIcon>
                            )}
                          </Group>
                        }
                      >
                        <b>{c.name}</b>{" "}
                        <Text span size="xs" c="dimmed">
                          {c.definition.pins.length} {t("pins")}
                          {c.description ? ` · ${c.description}` : ""}
                        </Text>
                      </Menu.Item>
                    ))}
                  </>
                )}
                {Object.values(storedChips).filter(
                  (c) =>
                    !libraryQuery.items.some((i) => i.definition.id === c.id),
                ).length > 0 && (
                  <>
                    <Menu.Divider />
                    <Menu.Label>{t("Used in this block")}</Menu.Label>
                    {Object.values(storedChips)
                      .filter(
                        (c) =>
                          !libraryQuery.items.some(
                            (i) => i.definition.id === c.id,
                          ),
                      )
                      .map((c) => (
                        <Menu.Item key={c.id} onClick={() => placeChip(c)}>
                          <b>{c.name}</b>
                        </Menu.Item>
                      ))}
                  </>
                )}
                {library && (
                  <>
                    <Menu.Divider />
                    <Menu.Item
                      leftSection={<IconDownload size={14} />}
                      disabled={libraryQuery.items.length === 0}
                      onClick={() => exportChips(libraryQuery.items)}
                    >
                      {t("Export own chips")}
                    </Menu.Item>
                    <Menu.Item
                      leftSection={<IconUpload size={14} />}
                      onClick={() => importRef.current?.click()}
                    >
                      {t("Import chips")}
                    </Menu.Item>
                  </>
                )}
                <Menu.Divider />
                <Menu.Item
                  leftSection={<IconDeviceFloppy size={14} />}
                  disabled={!hasPins || !library}
                  onClick={() => setSaveChipOpen(true)}
                >
                  {t("Save this circuit as a chip")}
                </Menu.Item>
                {!hasPins && (
                  <Text size="xs" c="dimmed" px="sm" pb={6} maw={260}>
                    {t(
                      "Add chip pins (Components → Logic) to mark the connections first.",
                    )}
                  </Text>
                )}
              </Menu.Dropdown>
            </Menu>
            <div className={classes.toolSep} />
            <Tooltip label={t("Rotate (R)")} withArrow>
              <ActionIcon
                variant="default"
                disabled={
                  !selectedEl ||
                  selectedEl.type === "chip" ||
                  selectedEl.type === "display"
                }
                onClick={() =>
                  selectedEl &&
                  setElements(
                    elements.map((x) =>
                      x.id === selectedEl.id ? rotateElement(x) : x,
                    ),
                  )
                }
                aria-label={t("Rotate (R)")}
              >
                <IconRotateClockwise size={16} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={t("Delete")} withArrow>
              <ActionIcon
                variant="default"
                color="red"
                disabled={selectedIds.length === 0}
                onClick={() => {
                  if (!selectedIds.length) return;
                  setElements(
                    elements.filter((x) => !selectedIds.includes(x.id)),
                  );
                  setSelectedIds([]);
                }}
                aria-label={t("Delete")}
              >
                <IconTrash size={16} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={t("Undo (Ctrl+Z)")} withArrow>
              <ActionIcon
                variant="default"
                onClick={undo}
                aria-label={t("Undo")}
              >
                <IconArrowBackUp size={16} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={t("Redo (Ctrl+Y)")} withArrow>
              <ActionIcon
                variant="default"
                onClick={redo}
                aria-label={t("Redo")}
              >
                <IconArrowForwardUp size={16} />
              </ActionIcon>
            </Tooltip>
            <div className={classes.toolSep} />
            <Menu shadow="md" width={240} position="bottom-start" withinPortal>
              <Menu.Target>
                <Button
                  size="xs"
                  variant="default"
                  leftSection={<IconTemplate size={14} />}
                  rightSection={<IconChevronDown size={14} />}
                >
                  {t("Examples")}
                </Button>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>{t("Basics")}</Menu.Label>
                {CIRCUIT_EXAMPLES.filter((e) => e.group === "basics").map(
                  (e) => (
                    <Menu.Item key={e.id} onClick={() => loadExample(e.id)}>
                      {t(EXAMPLE_LABEL[e.id] ?? e.name)}
                    </Menu.Item>
                  ),
                )}
                <Menu.Divider />
                <Menu.Label>{t("Logic")}</Menu.Label>
                {CIRCUIT_EXAMPLES.filter((e) => e.group === "logic").map(
                  (e) => (
                    <Menu.Item key={e.id} onClick={() => loadExample(e.id)}>
                      {t(EXAMPLE_LABEL[e.id] ?? e.name)}
                    </Menu.Item>
                  ),
                )}
                <Menu.Divider />
                <Menu.Item color="red" onClick={() => loadExample("empty")}>
                  {t("Clear everything")}
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </div>
        )}

        {chipEdit && (
          <div className={classes.chipEditBar}>
            <Text size="sm">
              {t(
                "You are editing the chip {{name}}. The circuit of this block stays unchanged until you finish.",
                {
                  name: chipEdit.item.name,
                },
              )}
            </Text>
            <Group gap={6} wrap="nowrap">
              <Button size="xs" variant="default" onClick={() => endChipEdit()}>
                {t("Cancel")}
              </Button>
              <Button
                size="xs"
                leftSection={<IconDeviceFloppy size={14} />}
                disabled={!hasPins}
                onClick={() => setSaveChipOpen(true)}
              >
                {t("Save chip")}
              </Button>
            </Group>
          </div>
        )}
        <input
          ref={importRef}
          type="file"
          accept=".json,application/json"
          style={{ display: "none" }}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (file) importChips(file);
          }}
        />
        {importMsg && (
          <div className={classes.chipEditBar}>
            <Text size="sm">{importMsg}</Text>
            <Button
              size="xs"
              variant="subtle"
              onClick={() => setImportMsg(null)}
            >
              {t("Close")}
            </Button>
          </div>
        )}
        {outdatedChips.length > 0 && (
          <div className={classes.chipEditBar}>
            <Text size="sm">
              {t("A newer version of {{names}} is in the library.", {
                names: outdatedChips.map((i) => i.name).join(", "),
              })}
            </Text>
            <Button
              size="xs"
              variant="light"
              onClick={() => {
                let patch: Partial<CircuitAttributes> = {};
                let chipsNow = storedChips;
                let elsNow = storedElements;
                for (const i of outdatedChips) {
                  const d = i.definition;
                  chipsNow = { ...chipsNow, [d.id]: d };
                  elsNow = elsNow.map((e) =>
                    e.type === "chip" && e.chip === d.id
                      ? { ...e, v: { ...e.v, pins: d.pins.length } }
                      : e,
                  );
                }
                patch = { chips: chipsNow, elements: elsNow };
                updateAttributes(patch);
              }}
            >
              {t("Update")}
            </Button>
          </div>
        )}
        <div className={classes.canvasWrap} ref={wrapRef}>
          <CircuitCanvas
            elements={elements}
            chips={chips}
            width={width}
            height={height}
            result={result}
            controls={controls}
            labels={labels}
            phases={phases}
            editable={structureEditable}
            tool={tool}
            onToolDone={() => setTool({ kind: "select" })}
            selectedIds={selectedIds}
            onSelect={setSelectedIds}
            zoom={zoom}
            fit={fit}
            onZoom={setZoom}
            onChange={(next, extra) => setElements(next, extra)}
            onToggle={toggle}
            onPress={press}
            onHover={setHoverId}
            onOpenChip={(el) => {
              const entry = chipViewEntry(el, chips);
              if (entry) setChipView(entry);
            }}
            showCurrent={attrs.showCurrent !== false}
            showVoltage={attrs.showVoltage !== false}
            showValues={attrs.showValues !== false}
            hideReadings={readingsHidden}
            ariaLabel={attrs.title || t("Circuit simulator")}
          />
        </div>

        <div className={classes.statusBar}>
          <Group gap={6} wrap="nowrap">
            <Tooltip label={running ? t("Pause") : t("Run")} withArrow>
              <ActionIcon
                variant="default"
                onClick={() => setRunning((r) => !r)}
                aria-label={running ? t("Pause") : t("Run")}
              >
                {running ? (
                  <IconPlayerPause size={16} />
                ) : (
                  <IconPlayerPlay size={16} />
                )}
              </ActionIcon>
            </Tooltip>
            <Tooltip
              label={t("Restart (time to 0, repair fuses and components)")}
              withArrow
            >
              <ActionIcon
                variant="default"
                onClick={reset}
                aria-label={t("Restart")}
              >
                <IconRefresh size={16} />
              </ActionIcon>
            </Tooltip>
            <Select
              size="xs"
              w={92}
              value={String(
                SPEEDS.find((s) => Number(s.value) === speed)?.value ?? "1",
              )}
              onChange={(v) => v && setSpeed(Number(v))}
              data={SPEEDS}
              allowDeselect={false}
              aria-label={t("Simulation speed")}
              comboboxProps={{ withinPortal: true }}
            />
            <Text size="xs" c="dimmed" className={classes.readout}>
              t = {formatSI(time, "s")}
            </Text>
            <div className={classes.toolSep} />
            <Tooltip label={t("Zoom out")} withArrow>
              <ActionIcon
                variant="default"
                disabled={zoom <= ZOOM_MIN}
                onClick={() => setZoom((z) => zoomStep(z, -1))}
                aria-label={t("Zoom out")}
              >
                <IconZoomOut size={16} />
              </ActionIcon>
            </Tooltip>
            <Tooltip
              label={t("Reset zoom (Ctrl + mouse wheel zooms)")}
              withArrow
            >
              <UnstyledButton
                className={classes.zoomText}
                onClick={() => setZoom(1)}
                aria-label={t("Reset zoom")}
              >
                {Math.round(zoom * 100)} %
              </UnstyledButton>
            </Tooltip>
            <Tooltip label={t("Zoom in")} withArrow>
              <ActionIcon
                variant="default"
                disabled={zoom >= ZOOM_MAX}
                onClick={() => setZoom((z) => zoomStep(z, 1))}
                aria-label={t("Zoom in")}
              >
                <IconZoomIn size={16} />
              </ActionIcon>
            </Tooltip>
          </Group>
          {selectedIds.length > 1 && !hoverId ? (
            <Text size="xs" c="dimmed">
              {t(
                "{{count}} components selected: drag or arrow keys move, Ctrl+C/X/V copies, Del deletes",
                { count: selectedIds.length },
              )}
            </Text>
          ) : (
            <Readout
              el={infoEl}
              result={result}
              labels={labels}
              hidden={readingsHidden}
              metersOnly={taskMode && !canControl && !seeSolutions}
              chips={chips}
            />
          )}
        </div>

        {!result?.ok && result?.error && (
          <Text size="sm" c="red" mt={4}>
            {t(
              "The circuit cannot be calculated (e.g. ammeters directly in parallel).",
            )}
          </Text>
        )}
        {warnings.length > 0 && (
          <Warnings warnings={warnings} labels={labels} />
        )}

        {/* Regler für Lesende */}
        {!structureEditable && elements.some((e) => e.type === "rheostat") && (
          <div className={classes.panel}>
            {elements
              .filter((e) => e.type === "rheostat")
              .map((e) => (
                <RheostatSlider
                  key={e.id}
                  el={e}
                  label={labels[e.id]}
                  value={rheostatValue(e, controls)}
                  onChange={(v) =>
                    setControls((c) => ({
                      ...c,
                      rheostat: { ...c.rheostat, [e.id]: v },
                    }))
                  }
                />
              ))}
          </div>
        )}

        {structureEditable && selectedEl && (
          <CircuitElementPanel
            el={selectedEl}
            label={labels[selectedEl.id]}
            teacher={editing}
            chipDef={chipDefFor(selectedEl, chips)}
            onChange={(next) =>
              setElements(elements.map((x) => (x.id === next.id ? next : x)))
            }
          />
        )}

        {structureEditable && tool.kind !== "select" && (
          <Text size="xs" c="dimmed" mt={4}>
            {tool.kind === "chip"
              ? t("Click on the grid to place the chip.")
              : tool.type === "wire"
                ? t("Drag from point to point to draw wires. Esc ends drawing.")
                : CIRCUIT_TYPES[tool.type].single
                  ? t("Click on a grid point to place it.")
                  : t(
                      "Drag from point to point to place the component (or just click).",
                    )}
          </Text>
        )}

        {taskMode && (
          <div style={{ marginTop: 10 }}>
            {task.notice}
            <CircuitTaskList
              attrs={attrs}
              elements={storedElements}
              chips={storedChips}
              labels={circuitLabels(storedElements)}
              items={items}
              values={task.values}
              onValue={task.setValue}
              checked={task.checked}
              seeSolutions={seeSolutions}
              hideInput={editing || task.solutionOnly}
              disabled={task.readOnly}
              onEnter={task.check}
              tolerance={tol}
            />
          </div>
        )}
      </div>

      {taskMode && !editing && scorable.length > 0 && (
        <Group justify="space-between" mt="sm" data-circuit-interactive>
          <Group gap="xs">
            {attrs.allowCheck && !task.solutionOnly && !task.readOnly && (
              <Button
                size="xs"
                leftSection={<IconCheck size={14} />}
                onClick={task.check}
              >
                {t("Check")}
              </Button>
            )}
            {(attrs.allowSolution || canControl) && !task.solutionOnly && (
              <Button
                size="xs"
                variant="default"
                leftSection={
                  showSolution ? (
                    <IconEyeOff size={14} />
                  ) : (
                    <IconEye size={14} />
                  )
                }
                onClick={() => setShowSolution((v) => !v)}
              >
                {showSolution ? t("Hide solution") : t("Show solution")}
              </Button>
            )}
            {!task.readOnly && !task.solutionOnly && anyAnswer && (
              <Button
                size="xs"
                variant="subtle"
                color="gray"
                leftSection={<IconTrash size={14} />}
                onClick={task.clear}
              >
                {t("Start over")}
              </Button>
            )}
          </Group>
          <Group gap="xs">
            {task.checked && !seeSolutions && (
              <Badge
                variant="light"
                color={
                  score === scorable.length
                    ? "green"
                    : score === 0
                      ? "red"
                      : "yellow"
                }
                tt="none"
              >
                {t("{{correct}} of {{total}} correct", {
                  correct: score,
                  total: scorable.length,
                })}
              </Badge>
            )}
            <Text size="xs" c="dimmed">
              {task.status}
            </Text>
          </Group>
        </Group>
      )}

      {editOpen && (
        <CircuitEditModal
          opened={editOpen}
          attrs={attrs}
          elements={storedElements}
          labels={circuitLabels(storedElements)}
          loadGroups={props.loadGroups}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            updateAttributes(next);
            setEditOpen(false);
          }}
        />
      )}
      {chipView && (
        <ChipViewModal
          entry={chipView}
          flat={flat}
          result={result}
          phases={phases}
          showCurrent={attrs.showCurrent !== false}
          showVoltage={attrs.showVoltage !== false}
          showValues={attrs.showValues !== false}
          hideReadings={readingsHidden}
          onClose={() => setChipView(null)}
        />
      )}
      {saveChipOpen && library && (
        <ChipSaveModal
          opened={saveChipOpen}
          elements={elements}
          chips={chips}
          library={library}
          existing={chipEdit?.item}
          onClose={() => setSaveChipOpen(false)}
          onSaved={(def) => {
            setSaveChipOpen(false);
            if (chipEdit) endChipEdit(def);
            else libraryQuery.refresh();
          }}
        />
      )}
    </NodeViewWrapper>
  );
}

/** Eigene Bausteine als JSON-Datei herunterladen */
function exportChips(items: ChipLibraryItem[]) {
  const data = {
    format: "lt4-circuit-chips",
    version: 1,
    exportedAt: new Date().toISOString(),
    chips: items.map((i) => ({
      name: i.name,
      description: i.description ?? "",
      definition: {
        elements: i.definition.elements ?? [],
        chips: i.definition.chips ?? {},
        ...(i.definition.pinOrder ? { pinOrder: i.definition.pinOrder } : {}),
      },
    })),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download =
    items.length === 1
      ? `${items[0].name.replace(/[^\w\-äöüÄÖÜß ]+/g, "_")}.lt4chips.json`
      : "bausteine.lt4chips.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Zwei Fassungen eines Bausteins vergleichen (normalisiert) */
function sameChip(
  a: CircuitChipDef | undefined,
  b: CircuitChipDef | undefined,
): boolean {
  if (!a || !b) return a === b;
  const na = normalizeChips([a])[a.id];
  const nb = normalizeChips([b])[b.id];
  return JSON.stringify(na) === JSON.stringify(nb);
}

function useLibrary(library: ChipLibraryApi | undefined, enabled: boolean) {
  const [items, setItems] = useState<ChipLibraryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const refresh = () => {
    if (!library) return;
    setLoading(true);
    library
      .list()
      .then(setItems)
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    if (enabled) refresh();
  }, [enabled, library]);
  return { items, loading, refresh };
}

function Readout(props: {
  el: CircuitElement | null;
  result: ReturnType<typeof useCircuitSim>["result"];
  labels: Record<string, string>;
  hidden: boolean;
  /** Aufgabe: nur Messgeräte zeigen Werte */
  metersOnly: boolean;
  chips: Record<string, CircuitChipDef>;
}) {
  const { t } = useTranslation();
  const { el, result } = props;
  if (!el || el.type === "ground") return <span />;
  const name =
    el.type === "wire"
      ? t("Wire")
      : `${props.labels[el.id] ?? ""} ${t(TYPE_LABEL[el.type])}`.trim();
  const meterLike =
    el.type === "ammeter" ||
    el.type === "voltmeter" ||
    el.type === "wattmeter" ||
    el.type === "logicout" ||
    el.type === "display";
  if (props.metersOnly && !props.hidden && !meterLike) {
    return (
      <Text size="sm" className={classes.readout}>
        <b>{name}</b> · {t("Use the measuring devices")}
      </Text>
    );
  }
  if (props.hidden) {
    return (
      <Text size="sm" className={classes.readout}>
        <b>{name}</b> · {t("Measured values are hidden")}
      </Text>
    );
  }
  const r = result?.readings[el.id];
  if (!r || el.type === "chip") {
    return (
      <Text size="sm" className={classes.readout}>
        <b>
          {el.type === "chip"
            ? (chipDefFor(el, props.chips)?.name ?? name)
            : name}
        </b>
      </Text>
    );
  }
  const ac = !!result?.hasAC;
  const u = ac ? (r.uRms ?? 0) : r.u;
  const i = ac ? (r.iRms ?? 0) : r.i;
  const p = ac ? (r.pAvg ?? 0) : r.p;
  const isLogic =
    el.type === "logicin" ||
    el.type === "logicout" ||
    el.type === "clock" ||
    isGateType(el.type);
  const parts: string[] = [];
  if (el.type === "display") {
    const bits = r.bits ?? [];
    parts.push(`${t("Value")} ${r.u}`, `${t("Binary")} ${bits.join("")}`);
  } else if (isLogic)
    parts.push(
      `U = ${formatSI(r.u, "V")}`,
      `${t("Level")} ${r.u > 2.5 ? "1" : "0"}`,
    );
  else if (
    el.type === "wire" ||
    el.type === "switch" ||
    el.type === "button" ||
    el.type === "switch2" ||
    el.type === "ammeter"
  ) {
    parts.push(`I = ${formatSI(Math.abs(i), "A")}${ac ? " eff" : ""}`);
  } else if (el.type === "voltmeter")
    parts.push(`U = ${formatSI(Math.abs(u), "V")}${ac ? " eff" : ""}`);
  else if (el.type === "wattmeter")
    parts.push(
      `P = ${formatSI(Math.abs(p), "W")}`,
      `U = ${formatSI(Math.abs(u), "V")}`,
      `I = ${formatSI(Math.abs(i), "A")}`,
    );
  else {
    parts.push(
      `U = ${formatSI(Math.abs(u), "V")}`,
      `I = ${formatSI(Math.abs(i), "A")}`,
      `P = ${formatSI(Math.abs(p), "W")}`,
    );
    if (Math.abs(i) > 1e-12 && el.type !== "battery" && el.type !== "acsource")
      parts.push(`R = ${formatSI(Math.abs(u / i), "Ω")}`);
    if (
      (el.type === "battery" || el.type === "acsource") &&
      Math.abs(i) > 1e-12
    )
      parts.push(`${t("R total")} = ${formatSI(Math.abs(u / i), "Ω")}`);
  }
  return (
    <Text size="sm" className={classes.readout}>
      <b>{name}</b> · {parts.join(" · ")}
    </Text>
  );
}

function Warnings({
  warnings,
  labels,
}: {
  warnings: { id: string; kind: string }[];
  labels: Record<string, string>;
}) {
  const { t } = useTranslation();
  const seen = new Set<string>();
  const texts: string[] = [];
  for (const w of warnings) {
    const key = `${w.id}:${w.kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const name = labels[w.id] ?? "";
    if (w.kind === "short")
      texts.push(t("Short circuit at {{name}}!", { name }));
    else if (w.kind === "overload")
      texts.push(t("{{name}} is overloaded.", { name }));
    else if (w.kind === "blown")
      texts.push(
        t("Fuse {{name}} has blown. Restart to replace it.", { name }),
      );
    else if (w.kind === "broken")
      texts.push(
        t("{{name}} is broken (too much current). Restart to replace it.", {
          name,
        }),
      );
  }
  if (!texts.length) return null;
  return (
    <Text size="sm" className={classes.warn} mt={4}>
      ⚠ {texts.join(" ")}
    </Text>
  );
}

function RheostatSlider(props: {
  el: CircuitElement;
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  const { el } = props;
  const lo = Math.max(1e-3, Math.min(el.v?.Rmin ?? 10, el.v?.Rmax ?? 1000));
  const hi = Math.max(el.v?.Rmin ?? 10, el.v?.Rmax ?? 1000);
  // logarithmischer Regler
  const toPos = (r: number) =>
    (Math.log(r / lo) / Math.log(hi / lo || 1.0001)) * 100;
  const fromPos = (p: number) => lo * Math.pow(hi / lo, p / 100);
  return (
    <Group gap="sm" wrap="nowrap" mb={4}>
      <Text size="sm" fw={600} w={50}>
        {props.label}
      </Text>
      <Slider
        style={{ flex: 1 }}
        value={toPos(props.value)}
        onChange={(p) => props.onChange(fromPos(p))}
        label={null}
        step={0.5}
      />
      <Text size="sm" w={80} ta="right" className={classes.readout}>
        {formatSI(props.value, "Ω")}
      </Text>
    </Group>
  );
}

export { CIRCUIT_TYPES };
export type { CircuitElType };
