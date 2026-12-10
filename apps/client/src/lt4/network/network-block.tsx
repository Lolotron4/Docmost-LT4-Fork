// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Netzwerk-Simulator-Block (Lernfeld 5): Geräte platzieren und verkabeln,
 * Adressen einstellen, Ping/Traceroute in der Konsole, Aufgaben. Wird von
 * Web und LT4-Docs-App genutzt (nur relative Importe), Speichern macht `task`.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { NodeViewWrapper } from "@tiptap/react";
import { ActionIcon, Badge, Button, Group, Menu, Text, Tooltip } from "@mantine/core";
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconCheck,
  IconEye,
  IconEyeOff,
  IconLine,
  IconMaximize,
  IconMinimize,
  IconPencil,
  IconPointer,
  IconTemplate,
  IconTopologyStar3,
  IconTrash,
} from "@tabler/icons-react";
import { modals } from "@mantine/modals";
import { useTranslation } from "react-i18next";
import {
  type NetDevice,
  type NetDeviceType,
  type NetLink,
  type NetStepRun,
  type NetworkAttributes,
  applyNetReaderConfig,
  createNetId,
  encodeNetDeviceConfig,
  evaluateNetwork,
  freeNetPort,
  isNetL2,
  networkExample,
  netHasRandom,
  netRandomCtx,
  networkTaskItems,
  newNetDevice,
  nextNetLabel,
  normalizeNetDevices,
  normalizeNetLinks,
  normalizeNetQuestions,
  pingSteps,
  resolveNetwork,
} from "@docmost/editor-ext";
import { type SciBlockProps, clsx, useEditDialog, useEditable } from "../science/sci-task";
import sciClasses from "../science/science.module.css";
import NetworkCanvas, { type NetAnimation } from "./network-canvas";
import NetworkDevicePanel from "./network-device-panel";
import NetworkEditModal from "./network-edit-modal";
import NetworkTaskList from "./network-task-list";
import NetworkTerminal from "./network-terminal";
import NetworkStepsPanel from "./network-steps-panel";
import { NET_ADVANCED_EXAMPLES, NET_EXAMPLE_LABEL, NET_PALETTE, NET_TYPE_ICON, NET_TYPE_LABEL } from "./network-texts";
import classes from "./network.module.css";

type Snapshot = { devices: NetDevice[]; links: NetLink[] };

export default function NetworkBlock(props: SciBlockProps) {
  const { node, editor, updateAttributes, selected, canControl, task } = props;
  const { t } = useTranslation();
  const attrs = node.attrs as NetworkAttributes;
  const blockId = attrs.networkId || "";
  const editing = useEditable(editor);
  const [editOpen, setEditOpen] = useEditDialog(editor, "network", blockId, editing);
  const [showSolution, setShowSolution] = useState(false);
  const seeSolutions = showSolution || task.solutionOnly;
  const advanced = !!attrs.advanced;

  // Während des Ziehens lokal, danach ins Dokument
  const [dragPos, setDragPos] = useState<Record<string, { x: number; y: number }>>({});
  const baseDevices = useMemo(() => normalizeNetDevices(attrs.devices), [attrs.devices]);
  const links = useMemo(() => normalizeNetLinks(attrs.links, baseDevices), [attrs.links, baseDevices]);
  const questions = useMemo(() => normalizeNetQuestions(attrs.questions), [attrs.questions]);
  const isTask = !!attrs.taskMode && questions.length > 0;
  const readerMode = !editing && !!attrs.taskMode;
  const readerIds = useMemo(() => new Set(attrs.taskMode ? baseDevices.filter((d) => d.reader).map((d) => d.id) : []), [baseDevices, attrs.taskMode]);

  // Was Lesende sehen: eigene Konfiguration der freigegebenen Geräte
  const shownDevices = useMemo(() => {
    let list = baseDevices;
    if (readerMode && !seeSolutions) list = applyNetReaderConfig(baseDevices, task.values);
    return list.map((d) => (dragPos[d.id] ? { ...d, ...dragPos[d.id] } : d));
  }, [baseDevices, readerMode, seeSolutions, task.values, dragPos]);
  const resolved = useMemo(() => resolveNetwork(shownDevices, links, { advanced }), [shownDevices, links, advanced]);
  const warnIds = useMemo(() => new Set(resolved.warnings.map((w) => w.dev)), [resolved]);

  // Zufallsaufgaben: Zahlen hängen am Speicherschlüssel (Person/Gruppe/alle) und an "Neue Zahlen"
  const scopeKey = task.scopeKey ?? "local";
  const variant = task.values._v ?? "0";
  const items = useMemo(
    () => (isTask ? networkTaskItems(attrs, netRandomCtx(attrs, scopeKey, { _v: variant })) : []),
    [isTask, attrs.devices, attrs.links, attrs.questions, attrs.advanced, attrs.networkId, scopeKey, variant],
  );
  const evals = useMemo(() => (isTask ? evaluateNetwork(attrs, task.values, scopeKey) : []), [isTask, attrs.devices, attrs.links, attrs.questions, attrs.advanced, task.values, scopeKey]);
  const hasRandom = useMemo(() => isTask && netHasRandom(attrs), [isTask, attrs.questions]);
  const newNumbers = () => {
    const patch: Record<string, string> = { _v: String((Number(task.values._v) || 0) + 1) };
    for (const q of questions) {
      if (q.kind === "subnet" && q.random) patch[q.id] = "";
      if (q.kind === "vlsm") for (const k of Object.keys(task.values)) if (k.startsWith(`${q.id}.`)) patch[k] = "";
    }
    if (task.setValues) task.setValues(patch);
    else Object.entries(patch).forEach(([k, v]) => task.setValue(k, v));
  };
  const scored = items.filter((i) => i.expected !== null);
  const score = evals.filter((e) => e.ok).length;
  const anyAnswer = Object.values(task.values).some((v) => v.trim());

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedLink, setSelectedLink] = useState<string | null>(null);
  const [cableMode, setCableMode] = useState(false);
  const [cableStart, setCableStart] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [anim, setAnim] = useState<NetAnimation | null>(null);
  // Ping Schritt für Schritt
  const [stepMode, setStepMode] = useState(false);
  const [stepRun, setStepRun] = useState<{ run: NetStepRun; title: string; index: number } | null>(null);
  const showStep = (run: NetStepRun, index: number) => {
    const st = run.steps[index];
    if (!st) return;
    const trail = st.trail.length > 1 ? st.trail : [];
    setAnim({
      key: ++animKey.current,
      forward: st.reply ? [] : trail,
      back: st.reply ? trail : null,
      ok: st.kind !== "fail",
      failDev: st.kind === "fail" ? st.at : undefined,
      arp: st.kind === "arp-req" || st.kind === "arp-rep",
    });
  };
  const animKey = useRef(0);
  const undo = useRef<Snapshot[]>([]);
  const redo = useRef<Snapshot[]>([]);
  const [, force] = useState(0);

  useEffect(() => {
    if (!editing) {
      setCableMode(false);
      setCableStart(null);
    }
  }, [editing]);
  useEffect(() => {
    if (!notice) return;
    const h = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(h);
  }, [notice]);

  const commit = (next: Partial<Snapshot>, history = true) => {
    if (history) {
      undo.current = [...undo.current.slice(-49), { devices: baseDevices, links }];
      redo.current = [];
    }
    updateAttributes({ ...(next.devices ? { devices: next.devices } : {}), ...(next.links ? { links: next.links } : {}) });
    force((x) => x + 1);
  };
  const doUndo = () => {
    const s = undo.current.pop();
    if (!s) return;
    redo.current.push({ devices: baseDevices, links });
    updateAttributes(s);
    force((x) => x + 1);
  };
  const doRedo = () => {
    const s = redo.current.pop();
    if (!s) return;
    undo.current.push({ devices: baseDevices, links });
    updateAttributes(s);
    force((x) => x + 1);
  };

  const addDevice = (type: NetDeviceType, at?: { x: number; y: number }) => {
    if (baseDevices.length >= 60) return;
    if (at) {
      const w = attrs.width || 900;
      const h = attrs.height || 460;
      const x = Math.min(Math.max(Math.round(at.x / 10) * 10, 50), w - 50);
      const y = Math.min(Math.max(Math.round(at.y / 10) * 10, 30), h - 50);
      const d = newNetDevice(type, x, y, nextNetLabel(baseDevices, type));
      commit({ devices: [...baseDevices, d] });
      setSelectedId(d.id);
      setSelectedLink(null);
      return;
    }
    const n = baseDevices.length;
    const cols = Math.max(1, Math.floor((attrs.width - 100) / 140));
    let x = 80 + (n % cols) * 140;
    let y = 70 + Math.floor(n / cols) * 120;
    for (let k = 0; k < 40 && baseDevices.some((d) => Math.abs(d.x - x) < 60 && Math.abs(d.y - y) < 60); k++) {
      x += 70;
      if (x > attrs.width - 60) {
        x = 80;
        y += 110;
      }
    }
    const d = newNetDevice(type, Math.min(x, attrs.width - 40), Math.min(y, attrs.height - 60), nextNetLabel(baseDevices, type));
    commit({ devices: [...baseDevices, d] });
    setSelectedId(d.id);
    setSelectedLink(null);
  };

  // Geräte aus der Leiste per Ziehen in den Netzplan setzen (Klick fügt weiterhin automatisch ein)
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const [paletteDrag, setPaletteDrag] = useState<{ type: NetDeviceType; x: number; y: number; over: boolean } | null>(null);
  const suppressClick = useRef(false);
  const startPaletteDrag = (e: React.PointerEvent, type: NetDeviceType) => {
    if (e.button !== 0) return;
    const sx = e.clientX;
    const sy = e.clientY;
    let moved = false;
    const svgPoint = (cx: number, cy: number) => {
      const svg = canvasWrapRef.current?.querySelector("svg");
      const r = canvasWrapRef.current?.getBoundingClientRect();
      if (!svg || !r || cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return null;
      const m = svg.getScreenCTM();
      if (!m) return null;
      const pt = svg.createSVGPoint();
      pt.x = cx;
      pt.y = cy;
      const p = pt.matrixTransform(m.inverse());
      return { x: p.x, y: p.y };
    };
    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      moved = true;
      setPaletteDrag({ type, x: ev.clientX, y: ev.clientY, over: !!svgPoint(ev.clientX, ev.clientY) });
    };
    const finish = (ev: PointerEvent, drop: boolean) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      setPaletteDrag(null);
      if (!moved) return;
      suppressClick.current = true;
      window.setTimeout(() => (suppressClick.current = false), 0);
      const p = drop ? svgPoint(ev.clientX, ev.clientY) : null;
      if (p) {
        setCableMode(false);
        setCableStart(null);
        addDevice(type, p);
      }
    };
    const onUp = (ev: PointerEvent) => finish(ev, true);
    const onCancel = (ev: PointerEvent) => finish(ev, false);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
  };

  const onCableClick = (id: string) => {
    if (!cableStart) {
      setCableStart(id);
      return;
    }
    if (cableStart === id) {
      setCableStart(null);
      return;
    }
    const a = baseDevices.find((d) => d.id === cableStart);
    const b = baseDevices.find((d) => d.id === id);
    setCableStart(null);
    if (!a || !b) return;
    if (isNetL2(a.type) && isNetL2(b.type) && a.type === "ap" && b.type === "ap") return setNotice(t("Two access points cannot be cabled directly here."));
    if (links.some((l) => (l.a === a.id && l.b === b.id) || (l.a === b.id && l.b === a.id))) return setNotice(t("These devices are already connected."));
    const wifi = (a.type === "ap" && ["laptop", "phone"].includes(b.type)) || (b.type === "ap" && ["laptop", "phone"].includes(a.type));
    if (!wifi && (a.type === "phone" || b.type === "phone")) return setNotice(t("Smartphones connect only via Wi-Fi to an access point."));
    let devs = baseDevices;
    let ap = freeNetPort(a, links, b);
    let bp = freeNetPort(b, links, a);
    // Router bekommen bei Bedarf eine weitere Schnittstelle
    const grow = (d: NetDevice) => {
      if (d.type !== "router" || d.ifaces.length >= 8) return null;
      const nd = { ...d, ifaces: [...d.ifaces, { name: `G0/${d.ifaces.filter((f) => f.phys === undefined).length}`, ip: "", prefix: 24, dhcp: false }] };
      devs = devs.map((x) => (x.id === d.id ? nd : x));
      return nd.ifaces.length - 1;
    };
    if (ap === null) ap = grow(a);
    if (bp === null) bp = grow(b);
    if (ap === null || bp === null) return setNotice(t("{{name}} has no free port.", { name: ap === null ? a.label : b.label }));
    const link: NetLink = { id: createNetId(), a: a.id, ap, b: b.id, bp, ...(wifi ? { wifi: true } : {}) };
    commit({ devices: devs, links: [...links, link] });
  };

  const deleteSelected = () => {
    if (selectedLink) {
      commit({ links: links.filter((l) => l.id !== selectedLink) });
      setSelectedLink(null);
    } else if (selectedId) {
      commit({ devices: baseDevices.filter((d) => d.id !== selectedId), links: links.filter((l) => l.a !== selectedId && l.b !== selectedId) });
      setSelectedId(null);
    }
  };

  const loadExample = (name: string) => {
    const run = () => {
      const ex = networkExample(name);
      const devices = normalizeNetDevices(ex.devices);
      commit({ devices, links: normalizeNetLinks(ex.links, devices) });
      updateAttributes({
        ...(ex.advanced ? { advanced: true } : {}),
        ...(ex.width ? { width: ex.width } : {}),
        ...(!attrs.title || Object.keys(NET_EXAMPLE_LABEL).some((k) => networkExample(k).title === attrs.title) ? { title: ex.title } : {}),
      });
      setSelectedId(null);
      setCableStart(null);
    };
    if (!baseDevices.length) return run();
    modals.openConfirmModal({
      title: t("Load example"),
      children: <Text size="sm">{t("Replace the current network with the example? You can undo this with Ctrl+Z.")}</Text>,
      labels: { confirm: t("Replace"), cancel: t("Cancel") },
      onConfirm: run,
    });
  };

  const onKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input, textarea, select")) return;
    const mod = e.ctrlKey || e.metaKey;
    if (editing && (e.key === "Delete" || e.key === "Backspace") && (selectedId || selectedLink)) {
      e.preventDefault();
      e.stopPropagation();
      deleteSelected();
    } else if (editing && mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) doRedo();
      else doUndo();
    } else if (editing && mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      e.stopPropagation();
      doRedo();
    } else if (e.key === "Escape") {
      setCableStart(null);
      setCableMode(false);
      setSelectedId(null);
      setSelectedLink(null);
    } else if (editing && !mod && e.key.toLowerCase() === "k") {
      setCableMode((v) => !v);
      setCableStart(null);
    }
  };

  // Ausgewähltes Gerät: Wer darf was?
  const selected_ = shownDevices.find((d) => d.id === selectedId) ?? null;
  const readerEditable = !!selected_ && readerMode && !seeSolutions && !!selected_.reader && !task.readOnly && !task.solutionOnly;
  const canInspect = editing || canControl || attrs.allowInspect !== false || readerEditable;
  const panelEditable = editing || readerEditable;

  const onPanelChange = (d: NetDevice) => {
    if (editing) {
      const { x, y } = baseDevices.find((b) => b.id === d.id) ?? d;
      commit({ devices: baseDevices.map((b) => (b.id === d.id ? { ...d, x, y } : b)) });
      return;
    }
    if (!readerEditable) return;
    const enc = encodeNetDeviceConfig(d);
    for (const [k, v] of Object.entries(enc)) if ((task.values[k] ?? "") !== v) task.setValue(k, v);
  };
  const tooLong = readerEditable && selected_ ? Object.values(encodeNetDeviceConfig(selected_)).some((v) => v.length > 200) : false;

  const showTerminal = editing || canControl || attrs.allowTerminal !== false;

  // Ziehen im Netzplan darf nicht den ganzen Block (draggable) per nativem Drag mitnehmen
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasPointer = useRef(false);
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    // Ziel des nativen Drags ist der äußere (draggable) Knoten-Container, nicht der Block selbst
    const onDragStart = (e: DragEvent) => {
      if (!canvasPointer.current) return;
      if (!(e.target instanceof Node) || !e.target.contains(el)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const onUp = () => {
      canvasPointer.current = false;
    };
    document.addEventListener("dragstart", onDragStart, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      document.removeEventListener("dragstart", onDragStart, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };
  }, []);

  // Vollbild: Block deckt das Fenster ab, zusätzlich Browser-Vollbild (wie Schaltungssimulator)
  const [full, setFull] = useState(false);
  const enterFull = () => {
    setFull(true);
    document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  const exitFull = () => {
    setFull(false);
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
  };
  useEffect(() => {
    if (!full) return;
    const onFs = () => {
      if (!document.fullscreenElement) setFull(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.fullscreenElement) setFull(false);
    };
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [full]);

  return (
    <NodeViewWrapper
      className={clsx(sciClasses.wrapper, selected && editing && sciClasses.selected, full && classes.fullscreen)}
      contentEditable={false}
      data-network-id={blockId}
      ref={wrapperRef}
    >
      <Group justify="space-between" wrap="nowrap" className={sciClasses.header}>
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconTopologyStar3 size={18} className={sciClasses.headerIcon} />
          <Text fw={600} truncate>
            {attrs.title || t("Network")}
          </Text>
          {advanced && (
            <Tooltip label={t("VLANs and IPv6 are switched on")} withArrow>
              <Badge size="xs" variant="light" color="violet" tt="none">
                {t("Advanced")}
              </Badge>
            </Tooltip>
          )}
        </Group>
        <Group gap={2} wrap="nowrap" data-network-interactive>
          {isTask && task.headerExtras}
          <Tooltip label={full ? t("Exit full screen (Esc)") : t("Full screen")} withArrow>
            <ActionIcon
              variant="subtle"
              color="gray"
              onClick={() => (full ? exitFull() : enterFull())}
              aria-label={full ? t("Exit full screen (Esc)") : t("Full screen")}
            >
              {full ? <IconMinimize size={18} /> : <IconMaximize size={18} />}
            </ActionIcon>
          </Tooltip>
          {editing && (
            <>
              {isTask && (
                <Tooltip label={showSolution ? t("Hide solutions") : t("Show solutions")} withArrow>
                  <ActionIcon
                    variant={showSolution ? "light" : "subtle"}
                    color={showSolution ? "green" : "gray"}
                    onClick={() => setShowSolution((v) => !v)}
                    aria-label={showSolution ? t("Hide solutions") : t("Show solutions")}
                  >
                    {showSolution ? <IconEyeOff size={18} /> : <IconEye size={18} />}
                  </ActionIcon>
                </Tooltip>
              )}
              <Tooltip label={t("Settings and tasks")} withArrow>
                <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} aria-label={t("Settings and tasks")}>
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
      {isTask && task.notice}

      <div data-network-interactive onKeyDown={onKey} onPointerDownCapture={() => (canvasPointer.current = true)}>
        {editing && (
          <div className={classes.toolbar}>
            <Tooltip label={t("Select and move (Esc)")} withArrow>
              <ActionIcon variant={!cableMode ? "light" : "subtle"} onClick={() => (setCableMode(false), setCableStart(null))} aria-label={t("Select")}>
                <IconPointer size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={t("Cable: click two devices (K)")} withArrow>
              <ActionIcon
                variant={cableMode ? "filled" : "subtle"}
                color={cableMode ? "orange" : undefined}
                onClick={() => (setCableMode((v) => !v), setCableStart(null))}
                aria-label={t("Cable")}
              >
                <IconLine size={18} />
              </ActionIcon>
            </Tooltip>
            <span className={classes.toolSep} />
            {NET_PALETTE.map((type) => {
              const Icon = NET_TYPE_ICON[type];
              return (
                <Tooltip key={type} label={t("Add {{type}}", { type: t(NET_TYPE_LABEL[type]) })} withArrow>
                  <ActionIcon
                    variant="default"
                    className={classes.paletteItem}
                    onPointerDown={(e) => startPaletteDrag(e, type)}
                    onDragStart={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!suppressClick.current) addDevice(type);
                    }}
                    aria-label={t("Add {{type}}", { type: t(NET_TYPE_LABEL[type]) })}>
                    <Icon size={18} />
                  </ActionIcon>
                </Tooltip>
              );
            })}
            <span className={classes.toolSep} />
            <Tooltip label={t("Delete selection (Del)")} withArrow>
              <ActionIcon variant="subtle" color="red" disabled={!selectedId && !selectedLink} onClick={deleteSelected} aria-label={t("Delete selection")}>
                <IconTrash size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={t("Undo (Ctrl+Z)")} withArrow>
              <ActionIcon variant="subtle" color="gray" disabled={!undo.current.length} onClick={doUndo} aria-label={t("Undo")}>
                <IconArrowBackUp size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={t("Redo (Ctrl+Y)")} withArrow>
              <ActionIcon variant="subtle" color="gray" disabled={!redo.current.length} onClick={doRedo} aria-label={t("Redo")}>
                <IconArrowForwardUp size={18} />
              </ActionIcon>
            </Tooltip>
            <Menu withinPortal position="bottom-start">
              <Menu.Target>
                <Button size="compact-sm" variant="subtle" color="gray" leftSection={<IconTemplate size={16} />}>
                  {t("Examples")}
                </Button>
              </Menu.Target>
              <Menu.Dropdown>
                {Object.keys(NET_EXAMPLE_LABEL).map((k) => (
                  <Menu.Item key={k} onClick={() => loadExample(k)}>
                    {t(NET_EXAMPLE_LABEL[k])}
                    {NET_ADVANCED_EXAMPLES.includes(k) ? ` (${t("Advanced")})` : ""}
                  </Menu.Item>
                ))}
              </Menu.Dropdown>
            </Menu>
            {cableMode && (
              <Text size="xs" c="orange" ml={6}>
                {cableStart ? t("Now click the second device.") : t("Click the first device.")}
              </Text>
            )}
            {notice && (
              <Text size="xs" c="red" ml={6}>
                {notice}
              </Text>
            )}
          </div>
        )}

        <div className={clsx(classes.main, stepRun && classes.withSteps)}>
          <div
            className={clsx(classes.canvasWrap, paletteDrag?.over && classes.dropTarget)}
            ref={canvasWrapRef}
            tabIndex={0}
            onDragStart={(e) => e.preventDefault()}
          >
            <NetworkCanvas
              devices={shownDevices}
              links={links}
              resolved={resolved}
              width={attrs.width || 900}
              height={attrs.height || 460}
              showAddresses={attrs.showAddresses !== false && (canInspect || !readerMode)}
              advanced={advanced}
              editable={editing}
              cableMode={editing && cableMode}
              cableStart={cableStart}
              selectedId={selectedId}
              stepAt={stepRun ? (stepRun.run.steps[stepRun.index]?.at ?? null) : null}
              selectedLink={selectedLink}
              readerIds={readerIds}
              warnIds={editing || canControl ? warnIds : new Set()}
              anim={anim}
              onSelect={(id) => {
                setSelectedId(id);
                if (id) setSelectedLink(null);
              }}
              onSelectLink={setSelectedLink}
              onCableClick={onCableClick}
              onMove={(id, x, y, done) => {
                if (!done) setDragPos((p) => ({ ...p, [id]: { x, y } }));
                else {
                  commit({ devices: baseDevices.map((d) => (d.id === id ? { ...d, x, y } : d)) });
                  setDragPos((p) => {
                    const n = { ...p };
                    delete n[id];
                    return n;
                  });
                }
              }}
            />
          </div>
          {(selected_ || ((editing || canControl) && resolved.warnings.length > 0)) && (
            <div className={classes.panel}>
              {selected_ && canInspect ? (
                <NetworkDevicePanel
                  key={selected_.id}
                  device={selected_}
                  eff={resolved.devices.get(selected_.id)}
                  links={links}
                  allDevices={shownDevices}
                  editable={panelEditable}
                  writer={editing}
                  advanced={advanced}
                  onChange={onPanelChange}
                  tooLong={tooLong}
                />
              ) : selected_ ? (
                <Text size="sm" c="dimmed">
                  {t("The settings of the devices are hidden.")}
                </Text>
              ) : (
                <>
                  {(editing || canControl) && resolved.warnings.length > 0 && (
                    <div className={classes.panelSection}>
                      <Text size="sm" fw={600} c="orange">
                        {t("Notes")}
                      </Text>
                      <ul className={classes.warnList}>
                        {resolved.warnings.map((w, i) => (
                          <li key={i}>
                            <Text size="xs">{w.text}</Text>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {editing && attrs.taskMode && readerIds.size > 0 && (
                    <Text size="xs" c="dimmed" mt="sm">
                      {t("Devices with ✎ are set up by readers themselves.")}
                    </Text>
                  )}
                </>
              )}
            </div>
          )}
        </div>
        {!selected_ && (
          <Text size="xs" c="dimmed" mt={6}>
            {editing
              ? t("Drag devices from the bar above into the diagram (or click them), connect them with the cable tool and click a device to set its addresses.")
              : canInspect
                ? t("Click a device to see its settings.")
                : ""}
          </Text>
        )}
        {readerMode && !seeSolutions && readerIds.size > 0 && !task.readOnly && (
          <Text size="xs" c="dimmed" mt={6}>
            {t("Devices with ✎ are yours to set up: click them and enter the settings.")}
          </Text>
        )}

        {showTerminal && stepRun && (
          <NetworkStepsPanel
            run={stepRun.run}
            title={stepRun.title}
            index={stepRun.index}
            devices={shownDevices}
            onIndex={(i) => {
              setStepRun((r) => (r ? { ...r, index: i } : r));
              showStep(stepRun.run, i);
            }}
            onClose={() => setStepRun(null)}
          />
        )}
        {showTerminal && (
          <NetworkTerminal
            key={`${blockId}-${shownDevices.length}`}
            devices={shownDevices}
            resolved={resolved}
            advanced={advanced}
            preferId={selectedId}
            onPacket={(a) => setAnim({ ...a, key: ++animKey.current })}
            stepMode={stepMode}
            onStepMode={(on) => {
              setStepMode(on);
              if (!on) setStepRun(null);
            }}
            onSteps={(from, target) => {
              const run = pingSteps(resolved, from, target);
              const fromLabel = shownDevices.find((d) => d.id === from)?.label ?? "";
              setStepRun({ run, title: `ping ${target} (${fromLabel})`, index: 0 });
              showStep(run, 0);
            }}
          />
        )}
      </div>

      {isTask && (
        <div data-network-interactive>
          <NetworkTaskList
            questions={questions}
            devices={baseDevices}
            items={items}
            evals={evals}
            values={task.values}
            onValue={task.setValue}
            checked={task.checked}
            seeSolutions={seeSolutions}
            hideInput={editing || task.solutionOnly}
            disabled={task.readOnly || editing}
            onEnter={task.check}
            onNewNumbers={hasRandom && !task.solutionOnly ? newNumbers : undefined}
          />
        </div>
      )}

      {!editing && isTask && (
        <Group justify="space-between" mt="sm" data-network-interactive>
          <Group gap="xs">
            {attrs.allowCheck && !task.solutionOnly && !task.readOnly && (
              <Button size="xs" leftSection={<IconCheck size={14} />} onClick={task.check}>
                {t("Check")}
              </Button>
            )}
            {(attrs.allowSolution || canControl) && !task.solutionOnly && (
              <Button
                size="xs"
                variant="default"
                leftSection={showSolution ? <IconEyeOff size={14} /> : <IconEye size={14} />}
                onClick={() => setShowSolution((v) => !v)}
              >
                {showSolution ? t("Hide solution") : t("Show solution")}
              </Button>
            )}
            {!task.readOnly && !task.solutionOnly && anyAnswer && (
              <Button size="xs" variant="subtle" color="gray" leftSection={<IconTrash size={14} />} onClick={task.clear}>
                {t("Start over")}
              </Button>
            )}
          </Group>
          <Group gap="xs">
            {task.checked && !seeSolutions && (
              <Badge variant="light" color={score === scored.length ? "green" : score === 0 ? "red" : "yellow"} tt="none">
                {t("{{correct}} of {{total}} correct", { correct: score, total: scored.length })}
              </Badge>
            )}
            <Text size="xs" c="dimmed">
              {task.status}
            </Text>
          </Group>
        </Group>
      )}

      {editOpen && (
        <NetworkEditModal
          opened={editOpen}
          attrs={attrs}
          loadGroups={props.loadGroups}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            updateAttributes(next);
            setEditOpen(false);
          }}
        />
      )}
      {paletteDrag &&
        (() => {
          const Icon = NET_TYPE_ICON[paletteDrag.type];
          return (
            <div className={classes.paletteGhost} style={{ left: paletteDrag.x, top: paletteDrag.y }}>
              <Icon size={28} stroke={1.5} />
            </div>
          );
        })()}
    </NodeViewWrapper>
  );
}

