import "@/features/editor/styles/index.css";
import {
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActionIcon,
  Box,
  Button,
  Center,
  Divider,
  Menu,
  Modal,
  Title,
  Tooltip,
  VisuallyHidden,
} from "@mantine/core";
import {
  IconAlertTriangle,
  IconBroadcast,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconMaximize,
  IconMinimize,
  IconLayoutRows,
  IconPointer,
  IconUsers,
  IconX,
} from "@tabler/icons-react";
import { useFullscreenDocument, useWindowEvent } from "@mantine/hooks";
import {
  type Content,
  type Editor,
  EditorProvider,
  useCurrentEditor,
} from "@tiptap/react";
import { UniqueID } from "@docmost/editor-ext";
import { Collaboration } from "@tiptap/extension-collaboration";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";
import { ErrorBoundary } from "react-error-boundary";
import clsx from "clsx";
import { EmptyState } from "@/components/ui/empty-state.tsx";
import { mainExtensions } from "@/features/editor/extensions/extensions";
import { TransclusionLookupProvider } from "@/features/editor/components/transclusion/transclusion-lookup-context";
import { extractPageSlugId } from "@/lib";
import LaserPointer from "./laser-pointer";
import {
  findSlideIndexForNode,
  getContentBoxHeight,
  getDeckKeyAction,
  measureBlocks,
  paginateBlocks,
  sameSlideLayouts,
  setEditorPageId,
  shouldReturnFocusToSlide,
  type SlideLayout,
  type SlideSplitMode,
} from "./presentation.utils";
import {
  type LiveCollab,
  Lt4SlideVisibility,
  loadSplitMode,
  publishFollow,
  publishLaser,
  publishPresent,
  saveSplitMode,
  showSlideNodes,
  useFollowerCount,
  useRemotePresenter,
} from "@/lt4/presentation/live-presentation";
import classes from "./presentation-modal.module.css";

type PresentationModalProps = {
  pageId: string;
  title: string;
  content: Content;
  opened: boolean;
  onClose: () => void;
  /** LT4: am Yjs-Dokument der Seite hängen (live) statt an einer Kopie */
  live?: LiveCollab | null;
  /** LT4: darf live präsentieren und Blöcke wie den Timer steuern */
  canPresent?: boolean;
  /** LT4: direkt der präsentierenden Person folgen */
  follow?: boolean;
};

type PresentationDeckProps = Omit<PresentationModalProps, "opened">;

type DeckState = {
  slides: SlideLayout[] | null;
  index: number;
};

const excludedExtensionNames = new Set([
  "uniqueID",
  "trailingNode",
  "tableHeaderPin",
  "tableReadonlySort",
]);

const presentationExtensions = [
  ...mainExtensions.filter((ext) => !excludedExtensionNames.has(ext.name)),
  UniqueID.configure({
    types: ["heading", "paragraph"],
    updateDocument: false,
  }),
];

export default function PresentationModal({
  pageId,
  title,
  content,
  opened,
  onClose,
  live,
  canPresent,
  follow,
}: PresentationModalProps) {
  const { t } = useTranslation();
  const { pageSlug } = useParams();
  const pageSlugId = extractPageSlugId(pageSlug);

  useEffect(() => {
    if (opened) {
      onClose();
    }
  }, [pageSlugId]);

  useEffect(() => {
    if (!opened) return;
    // keeps focus, clicks and find-in-page out of the live page behind the deck
    const root = document.getElementById("root");
    root?.setAttribute("inert", "");
    return () => root?.removeAttribute("inert");
  }, [opened]);

  return (
    <Modal.Root
      opened={opened}
      onClose={onClose}
      fullScreen
      closeOnEscape
      transitionProps={{ duration: 150 }}
    >
      <Modal.Overlay />
      <Modal.Content
        className={classes.content}
        aria-label={t("Presentation mode")}
      >
        <Modal.Body className={classes.body}>
          <ErrorBoundary
            fallback={
              <Center h="100%">
                <EmptyState
                  icon={IconAlertTriangle}
                  title={t("Failed to load presentation. An error occurred.")}
                  action={
                    <Button
                      variant="default"
                      size="sm"
                      mt="xs"
                      onClick={onClose}
                    >
                      {t("Close")}
                    </Button>
                  }
                />
              </Center>
            }
          >
            <PresentationDeck
              pageId={pageId}
              title={title}
              content={content}
              onClose={onClose}
              live={live}
              canPresent={canPresent}
              follow={follow}
            />
          </ErrorBoundary>
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  );
}

function PresentationDeck({
  pageId,
  title,
  content,
  onClose,
  live,
  canPresent,
  follow: startFollowing,
}: PresentationDeckProps) {
  const { t } = useTranslation();
  const [deck, setDeck] = useState<DeckState>({
    slides: null,
    index: 0,
  });
  const stageRef = useRef<HTMLDivElement>(null);
  const measurementAreaRef = useRef<HTMLDivElement>(null);
  const slideAreaRef = useRef<HTMLDivElement>(null);
  const lastLayoutRef = useRef<SlideLayout[] | null>(null);
  const measureEditorRef = useRef<Editor | null>(null);

  const { toggle: toggleFullscreen, fullscreen } = useFullscreenDocument();
  const canFullscreen = document.fullscreenEnabled;
  const [laserPointerEnabled, setLaserPointerEnabled] = useState(false);

  // LT4: live präsentieren / mitverfolgen
  const liveDocument = live?.document ?? null;
  const awareness = live?.awareness ?? null;
  const canLead = !!liveDocument && !!awareness && !!canPresent;
  const presenter = useRemotePresenter(awareness, pageId);
  const [following, setFollowing] = useState(!!startFollowing);
  const [leading, setLeading] = useState(false);
  const leadingSinceRef = useRef(0);
  const followerCount = useFollowerCount(awareness, pageId, leading);
  const [splitMode, setSplitMode] = useState<SlideSplitMode>(loadSplitMode);
  const effectiveSplit =
    following && presenter ? presenter.split : splitMode;
  const splitRef = useRef(effectiveSplit);

  const extensions = useMemo(
    () =>
      liveDocument
        ? [
            ...presentationExtensions,
            Lt4SlideVisibility,
            Collaboration.configure({ document: liveDocument }),
          ]
        : [...presentationExtensions, Lt4SlideVisibility],
    [liveDocument],
  );
  const initEditor = useCallback(
    ({ editor }: { editor: Editor }) => {
      setEditorPageId(editor, pageId);
      // Timer & Co. dürfen nur live gesteuert werden, sonst ginge es ins Leere
      (editor.storage as any).lt4CanWrite = !!liveDocument && !!canPresent;
    },
    [pageId, liveDocument, canPresent],
  );

  useEffect(
    () => () => {
      // closing the presentation must not leave the page in fullscreen
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => undefined);
      }
    },
    [],
  );

  const handleToggleFullscreen = () => {
    toggleFullscreen().catch(() => undefined);
  };

  const slideCount = (deck.slides?.length ?? 0) + 1;
  const contentSlide =
    deck.index > 0 ? deck.slides?.[deck.index - 1] : undefined;
  const slideKey = contentSlide ? contentSlide.nodeIndexes.join("-") : "title";
  const visibleNodes = useMemo(
    () => contentSlide?.nodeIndexes ?? [],
    [slideKey],
  );

  const paginate = useCallback((editor: Editor) => {
    const area = measurementAreaRef.current;
    if (!area || editor.isDestroyed) return;
    measureEditorRef.current = editor;

    const slides = paginateBlocks(
      measureBlocks(editor),
      getContentBoxHeight(area),
      splitRef.current,
    );
    if (sameSlideLayouts(lastLayoutRef.current, slides)) return;
    lastLayoutRef.current = slides;

    setDeck((current) => {
      const anchor = current.slides?.[current.index - 1]?.nodeIndexes[0];
      const index =
        anchor === undefined ? 0 : findSlideIndexForNode(slides, anchor) + 1;
      return { slides, index };
    });
  }, []);

  useEffect(() => {
    if (splitRef.current === effectiveSplit) return;
    splitRef.current = effectiveSplit;
    lastLayoutRef.current = null;
    if (measureEditorRef.current) paginate(measureEditorRef.current);
  }, [effectiveSplit, paginate]);

  const showSlide = (pick: (index: number, lastIndex: number) => number) => {
    setDeck((current) => {
      const lastIndex = current.slides?.length ?? 0;
      const index = Math.min(
        Math.max(pick(current.index, lastIndex), 0),
        lastIndex,
      );
      return index === current.index ? current : { ...current, index };
    });
  };

  // eigenes Blättern beendet das Mitverfolgen
  const navigate = (pick: (index: number, lastIndex: number) => number) => {
    if (following) setFollowing(false);
    showSlide(pick);
  };

  const goToNext = () => navigate((index) => index + 1);
  const goToPrevious = () => navigate((index) => index - 1);

  // der präsentierenden Person folgen
  const presenterAnchor = presenter?.anchor;
  useEffect(() => {
    if (!following || presenterAnchor === undefined || !deck.slides) return;
    const target =
      presenterAnchor < 0
        ? 0
        : findSlideIndexForNode(deck.slides, presenterAnchor) + 1;
    showSlide(() => target);
  }, [following, presenterAnchor, deck.slides]);

  // Präsentation beendet -> nicht mehr folgen
  const hasPresenter = !!presenter;
  useEffect(() => {
    if (following && !hasPresenter) {
      setFollowing(false);
      if (startFollowing) {
        notifications.show({ message: t("The live presentation has ended.") });
      }
    }
  }, [following, hasPresenter]);

  const presenterClientId = presenter?.clientId;
  useEffect(() => {
    publishFollow(
      awareness,
      following && presenterClientId !== undefined
        ? { pageId, presenter: presenterClientId }
        : null,
    );
  }, [awareness, following, presenterClientId, pageId]);

  const currentAnchor = contentSlide ? contentSlide.nodeIndexes[0] : -1;
  useEffect(() => {
    if (!leading) {
      publishPresent(awareness, null);
      return;
    }
    publishPresent(awareness, {
      pageId,
      anchor: currentAnchor,
      split: splitMode,
      since: leadingSinceRef.current,
    });
  }, [awareness, leading, currentAnchor, splitMode, pageId]);

  useEffect(
    () => () => {
      publishPresent(awareness, null);
      publishFollow(awareness, null);
      publishLaser(awareness, null);
    },
    [awareness],
  );

  const toggleLeading = () => {
    if (leading) {
      setLeading(false);
      return;
    }
    leadingSinceRef.current = Date.now();
    setFollowing(false);
    setLeading(true);
  };

  // Laserpointer an die Folgenden übertragen (gedrosselt)
  const laserSentRef = useRef(0);
  const sendLaser = leading && laserPointerEnabled;
  useEffect(() => {
    if (!sendLaser) publishLaser(awareness, null);
  }, [sendLaser, awareness]);
  useWindowEvent("pointermove", (event) => {
    if (!sendLaser) return;
    const now = Date.now();
    if (now - laserSentRef.current < 50) return;
    laserSentRef.current = now;
    publishLaser(awareness, {
      x: event.clientX / window.innerWidth,
      y: event.clientY / window.innerHeight,
    });
  });

  const scrollSlide = (direction: 1 | -1, page: boolean) => {
    const area = slideAreaRef.current;
    if (!area) return false;

    const previousTop = area.scrollTop;
    // scrollBy is instant here, so scrollTop has already moved when it returns
    area.scrollBy({ top: direction * area.clientHeight * (page ? 0.9 : 0.15) });
    return area.scrollTop !== previousTop;
  };

  useWindowEvent("keydown", (event) => {
    const action = getDeckKeyAction(event, stageRef.current);
    if (!action) return;
    event.preventDefault();

    switch (action) {
      case "next":
        goToNext();
        break;
      case "previous":
        goToPrevious();
        break;
      case "first":
        navigate(() => 0);
        break;
      case "last":
        navigate((_, lastIndex) => lastIndex);
        break;
      case "lineDown":
        if (!scrollSlide(1, false)) goToNext();
        break;
      case "lineUp":
        if (!scrollSlide(-1, false)) goToPrevious();
        break;
      case "pageDown":
        if (!scrollSlide(1, true)) goToNext();
        break;
      case "pageUp":
        if (!scrollSlide(-1, true)) goToPrevious();
        break;
    }
  });

  useLayoutEffect(() => {
    const area = slideAreaRef.current;
    area?.scrollTo({ top: 0 });

    const active = document.activeElement;
    if (
      !active ||
      active === document.body ||
      (active as HTMLButtonElement).disabled
    ) {
      area?.focus({ preventScroll: true });
    }
  }, [slideKey]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    // comment marks dispatch this to open the page's comment panel behind the modal
    const stopCommentActivation = (event: Event) => event.stopPropagation();
    stage.addEventListener("ACTIVE_COMMENT_EVENT", stopCommentActivation);
    return () =>
      stage.removeEventListener("ACTIVE_COMMENT_EVENT", stopCommentActivation);
  }, []);

  const returnFocusAfterClick = (event: ReactMouseEvent) => {
    const area = slideAreaRef.current;
    // detail is 0 when a key activated the control, which should keep focus
    if (!area || event.detail === 0) return;
    if (shouldReturnFocusToSlide(document.activeElement, area)) {
      area.focus({ preventScroll: true });
    }
  };

  const handleSlideMouseOut = (event: ReactMouseEvent) => {
    // keys typed while an embed's iframe has focus never reach the deck
    if (
      event.target instanceof HTMLIFrameElement &&
      document.activeElement === event.target
    ) {
      slideAreaRef.current?.focus({ preventScroll: true });
    }
  };

  const changeSplit = (mode: SlideSplitMode) => {
    setSplitMode(mode);
    saveSplitMode(mode);
  };

  const splitLabels: Record<SlideSplitMode, string> = {
    h1: t("At heading 1"),
    h2: t("At heading 1 and 2"),
    hr: t("Only at dividers"),
  };

  return (
    <TransclusionLookupProvider>
      <Tooltip label={t("Exit presentation mode")} openDelay={250}>
        <ActionIcon
          className={classes.closeButton}
          variant="subtle"
          color="gray"
          size="lg"
          aria-label={t("Exit presentation mode")}
          onClick={onClose}
        >
          <IconX size={22} />
        </ActionIcon>
      </Tooltip>

      {(leading || (following && presenter)) && (
        <div className={classes.liveBadge} role="status">
          <span className={classes.liveDot} />
          {leading
            ? t("Live · {{count}} following", { count: followerCount })
            : t("Following {{name}}", { name: presenter?.name })}
        </div>
      )}

      <div ref={stageRef} className={classes.stage}>
        <div
          ref={measurementAreaRef}
          className={classes.measurementArea}
          aria-hidden="true"
        >
          <EditorProvider
            editorContainerProps={{ className: classes.editorContainer }}
            editable={false}
            immediatelyRender={true}
            textDirection="auto"
            extensions={extensions}
            content={liveDocument ? undefined : content}
            onBeforeCreate={initEditor}
          >
            <MeasurementObserver
              areaRef={measurementAreaRef}
              onMeasure={paginate}
            />
          </EditorProvider>
        </div>

        <Box
          ref={slideAreaRef}
          className={clsx(
            classes.slideArea,
            contentSlide?.scrollable && classes.scrollable,
          )}
          tabIndex={-1}
          data-autofocus
          onClick={returnFocusAfterClick}
          onMouseOut={handleSlideMouseOut}
        >
          {/* LT4: ein einziger Editor für alle Folien, die übrigen Blöcke werden ausgeblendet */}
          <div
            className={clsx(classes.slideEditor, !contentSlide && classes.slideEditorHidden)}
          >
            <EditorProvider
              editorContainerProps={{ className: classes.editorContainer }}
              editable={false}
              immediatelyRender={true}
              textDirection="auto"
              extensions={extensions}
              content={liveDocument ? undefined : content}
              editorProps={{
                attributes: {
                  role: "document",
                  "aria-label": t("Page content"),
                },
              }}
              onBeforeCreate={initEditor}
            >
              <SlideVisibility nodeIndexes={visibleNodes} />
            </EditorProvider>
          </div>
          {!contentSlide && (
            <div className={classes.titleSlide}>
              <Title order={1} className={classes.titleSlideText} dir="auto">
                {title || t("Untitled")}
              </Title>
            </div>
          )}
        </Box>
      </div>

      <div className={classes.controls}>
        <div className={classes.controlBar}>
          <ActionIcon
            className={classes.controlButton}
            variant="subtle"
            color="dark"
            size="lg"
            radius="xl"
            aria-label={t("Previous slide")}
            disabled={deck.index === 0}
            onClick={goToPrevious}
          >
            <IconChevronLeft size={20} />
          </ActionIcon>

          <span
            className={classes.slideCounter}
            style={
              {
                "--total-digits": String(slideCount).length,
              } as CSSProperties
            }
            aria-hidden="true"
          >
            <span>{deck.index + 1}</span>
            <span className={classes.slideTotal}> / {slideCount}</span>
          </span>

          <ActionIcon
            className={classes.controlButton}
            variant="subtle"
            color="dark"
            size="lg"
            radius="xl"
            aria-label={t("Next slide")}
            disabled={deck.index === slideCount - 1}
            onClick={goToNext}
          >
            <IconChevronRight size={20} />
          </ActionIcon>

          <Divider
            orientation="vertical"
            aria-orientation="vertical"
            className={classes.controlDivider}
          />

          <Tooltip label={t("Laser pointer")} openDelay={250}>
            <ActionIcon
              className={classes.controlButton}
              variant="subtle"
              color={laserPointerEnabled ? "blue" : "dark"}
              size="lg"
              radius="xl"
              aria-label={t("Laser pointer")}
              aria-pressed={laserPointerEnabled}
              onClick={() => setLaserPointerEnabled((enabled) => !enabled)}
            >
              <IconPointer size={20} />
            </ActionIcon>
          </Tooltip>

          <Menu position="top" withArrow shadow="md" zIndex={400}>
            <Menu.Target>
              <Tooltip label={t("New slide at")} openDelay={250}>
                <ActionIcon
                  className={classes.controlButton}
                  variant="subtle"
                  color="dark"
                  size="lg"
                  radius="xl"
                  aria-label={t("New slide at")}
                  disabled={following && !!presenter}
                >
                  <IconLayoutRows size={20} />
                </ActionIcon>
              </Tooltip>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Label>{t("New slide at")}</Menu.Label>
              {(Object.keys(splitLabels) as SlideSplitMode[]).map((mode) => (
                <Menu.Item
                  key={mode}
                  onClick={() => changeSplit(mode)}
                  rightSection={splitMode === mode ? <IconCheck size={14} /> : null}
                >
                  {splitLabels[mode]}
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>

          {canFullscreen && (
            <Tooltip
              label={fullscreen ? t("Exit fullscreen") : t("Enter fullscreen")}
              openDelay={250}
            >
              <ActionIcon
                className={classes.controlButton}
                variant="subtle"
                color="dark"
                size="lg"
                radius="xl"
                aria-label={
                  fullscreen ? t("Exit fullscreen") : t("Enter fullscreen")
                }
                onClick={handleToggleFullscreen}
              >
                {fullscreen ? (
                  <IconMinimize size={20} />
                ) : (
                  <IconMaximize size={20} />
                )}
              </ActionIcon>
            </Tooltip>
          )}

          {(canLead || presenter) && (
            <Divider
              orientation="vertical"
              aria-orientation="vertical"
              className={classes.controlDivider}
            />
          )}

          {canLead && (
            <Tooltip
              label={
                presenter && !leading
                  ? t("{{name}} is already presenting live", { name: presenter.name })
                  : leading
                    ? t("Stop live presentation")
                    : t("Present live: others on this page can follow")
              }
              openDelay={250}
            >
              <Button
                variant={leading ? "filled" : "subtle"}
                color={leading ? "red" : "dark"}
                radius="xl"
                size="compact-md"
                leftSection={<IconBroadcast size={18} />}
                aria-pressed={leading}
                disabled={!!presenter && !leading}
                onClick={toggleLeading}
              >
                {leading ? t("Live") : t("Present live")}
              </Button>
            </Tooltip>
          )}

          {presenter && !leading && (
            <Tooltip
              label={
                following
                  ? t("Stop following")
                  : t("Follow {{name}}", { name: presenter.name })
              }
              openDelay={250}
            >
              <Button
                variant={following ? "light" : "filled"}
                color="blue"
                radius="xl"
                size="compact-md"
                leftSection={<IconUsers size={18} />}
                aria-pressed={following}
                onClick={() => setFollowing((value) => !value)}
              >
                {following ? t("Following") : t("Follow")}
              </Button>
            </Tooltip>
          )}
        </div>

        <VisuallyHidden role="status">
          {t("Slide {{current}} of {{total}}", {
            current: deck.index + 1,
            total: slideCount,
          })}
        </VisuallyHidden>
      </div>

      <LaserPointer enabled={laserPointerEnabled} />
      {following && presenter?.laser && !laserPointerEnabled && (
        <div
          className={classes.remoteLaser}
          style={{
            transform: `translate(${presenter.laser.x * window.innerWidth}px, ${presenter.laser.y * window.innerHeight}px)`,
          }}
          aria-hidden="true"
        />
      )}
    </TransclusionLookupProvider>
  );
}

function SlideVisibility({ nodeIndexes }: { nodeIndexes: number[] }) {
  const { editor } = useCurrentEditor();
  useLayoutEffect(() => {
    showSlideNodes(editor, nodeIndexes);
  }, [editor, nodeIndexes]);
  return null;
}

function MeasurementObserver({
  areaRef,
  onMeasure,
}: {
  areaRef: RefObject<HTMLDivElement | null>;
  onMeasure: (editor: Editor) => void;
}) {
  const { editor } = useCurrentEditor();

  useEffect(() => {
    const area = areaRef.current;
    if (!editor || !area) return;

    const observer = new ResizeObserver(() => onMeasure(editor));
    observer.observe(area);
    observer.observe(editor.view.dom);
    return () => observer.disconnect();
  }, [editor, areaRef, onMeasure]);

  return null;
}
