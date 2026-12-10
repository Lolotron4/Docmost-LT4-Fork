// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Notenübersicht: Punkte aus allen Aufgabenblöcken eines Bereichs pro Person
// oder Gruppe, mit Notenschlüssel und CSV-Export.
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Alert,
  Badge,
  Button,
  Card,
  Container,
  Group,
  Loader,
  Menu,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  Title,
  Tooltip,
} from "@mantine/core";
import {
  IconAdjustments,
  IconCheckbox,
  IconDownload,
  IconForms,
  IconInfoCircle,
  IconListCheck,
  IconMathFunction,
  IconCalculator,
  IconFlask,
  IconAtom,
  IconCircuitResistor,
  IconTopologyStar3,
  IconCode,
  IconSchool,
  IconUser,
  IconUsersGroup,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { DocumentTitle } from "@/components/ui/document-title.tsx";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import { buildPageUrl } from "@/features/page/page.utils.ts";
import {
  getGradeOverview,
  gradeOverviewKey,
  IGradeBlock,
  IGradeOverview,
  useGradeSpaces,
} from "./grades-service";
import {
  buildGradeTable,
  GradeCell,
  GradeOptions,
  GradeTable,
  gradeTableToCsv,
  GradeView,
  sortPagesAsTree,
} from "./grades-utils";
import GradeScaleModal from "./grade-scale-modal";
import classes from "./grades.module.css";

const OPTIONS_KEY = "lt4-grades-options";

function readOptions(): Partial<GradeOptions> {
  try {
    return JSON.parse(localStorage.getItem(OPTIONS_KEY) || "{}") ?? {};
  } catch {
    return {};
  }
}

function writeOptions(o: Partial<GradeOptions>) {
  try {
    localStorage.setItem(OPTIONS_KEY, JSON.stringify(o));
  } catch {
    /* privates Fenster – dann eben nicht merken */
  }
}

export function useBlockLabel() {
  const { t } = useTranslation();
  return (b: Pick<IGradeBlock, "title" | "type">) => {
    if (b.title?.trim()) return b.title.trim();
    switch (b.type) {
      case "cloze":
        return t("Cloze text");
      case "quiz":
        return t("Choice questions");
      case "matching":
        return t("Matching");
      case "freetext":
        return t("Free text answer");
      case "voiceAnswer":
        return t("Voice recording");
      case "codeRun":
        return t("Programming task");
      case "plot":
        return t("Functions");
      case "mathtask":
        return t("Calculation tasks");
      case "chemeq":
        return t("Chemical equations");
      case "physcalc":
        return t("Physics formula");
      case "molecule":
        return t("Molecule");
      case "circuit":
        return t("Circuit simulator");
      case "network":
        return t("Network simulator");
      default:
        return b.type;
    }
  };
}

function BlockIcon({ type }: { type: string }) {
  if (type === "quiz") return <IconCheckbox size={14} stroke={1.6} />;
  if (type === "cloze") return <IconForms size={14} stroke={1.6} />;
  if (type === "plot") return <IconMathFunction size={14} stroke={1.6} />;
  if (type === "mathtask") return <IconCalculator size={14} stroke={1.6} />;
  if (type === "chemeq" || type === "molecule") return <IconFlask size={14} stroke={1.6} />;
  if (type === "physcalc") return <IconAtom size={14} stroke={1.6} />;
  if (type === "circuit") return <IconCircuitResistor size={14} stroke={1.6} />;
  if (type === "network") return <IconTopologyStar3 size={14} stroke={1.6} />;
  if (type === "codeRun") return <IconCode size={14} stroke={1.6} />;
  return <IconListCheck size={14} stroke={1.6} />;
}

function percentColor(p: number | null) {
  if (p === null) return "gray";
  if (p >= 85) return "teal";
  if (p >= 55) return "lime";
  if (p >= 40) return "yellow";
  return "red";
}

const fmt = (n: number) =>
  Number.isInteger(n) ? String(n) : n.toLocaleString("de-DE", { maximumFractionDigits: 1 });

export default function GradesPage() {
  const { t } = useTranslation();
  const blockLabel = useBlockLabel();
  const [params, setParams] = useSearchParams();
  const spaceId = params.get("space");
  const rootPageId = params.get("page");
  const { data: spaces, isLoading: spacesLoading } = useGradeSpaces();

  const stored = useMemo(readOptions, []);
  const [view, setView] = useState<GradeView>((stored.view as GradeView) ?? "person");
  const [creditGroups, setCreditGroups] = useState(stored.creditGroups ?? true);
  const [showMissing, setShowMissing] = useState(stored.showMissing ?? true);
  const [missingAsZero, setMissingAsZero] = useState(stored.missingAsZero ?? true);
  const [scaleOpen, setScaleOpen] = useState(false);

  useEffect(() => {
    writeOptions({ view, creditGroups, showMissing, missingAsZero });
  }, [view, creditGroups, showMissing, missingAsZero]);

  // Ohne Auswahl den ersten Bereich nehmen
  useEffect(() => {
    if (!spaceId && spaces?.items?.length) {
      setParams({ space: spaces.items[0].id }, { replace: true });
    }
  }, [spaceId, spaces, setParams]);

  const { data, isLoading, error } = useQuery({
    queryKey: gradeOverviewKey(spaceId),
    queryFn: () => getGradeOverview(spaceId!),
    enabled: !!spaceId,
  });

  const table = useMemo(
    () =>
      data
        ? buildGradeTable(data, { view, creditGroups, showMissing, missingAsZero, rootPageId })
        : null,
    [data, view, creditGroups, showMissing, missingAsZero, rootPageId],
  );

  const pageOptions = useMemo(
    () =>
      data
        ? sortPagesAsTree(data.pages).map((p) => ({
            value: p.id,
            label: `${" ".repeat(p.depth)}${p.icon ? p.icon + " " : ""}${p.title || t("Untitled")}`,
          }))
        : [],
    [data, t],
  );

  const pageTitle = (pageId: string) =>
    data?.pages.find((p) => p.id === pageId)?.title || t("Untitled");

  const exportCsv = () => {
    if (!table || !data) return;
    const csv = gradeTableToCsv(table, {
      name: view === "person" ? t("Name") : t("Group"),
      detail: view === "person" ? t("Groups") : t("Members"),
      points: t("Points"),
      max: t("Max. points"),
      percent: t("Percent"),
      grade: t("Grade"),
      pending: t("open"),
      blockLabel,
      pageTitle,
    });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const date = new Date().toISOString().slice(0, 10);
    const safe = (data.space.name || "Bereich").replace(/[^\p{L}\p{N}_-]+/gu, "-");
    a.href = url;
    a.download = `Notenuebersicht-${safe}-${date}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const noSpaces = !spacesLoading && (spaces?.items?.length ?? 0) === 0;

  return (
    <Container size="xl" py="lg">
      <DocumentTitle title={t("Grade overview")} />
      <Group justify="space-between" align="flex-start" mb="xs">
        <div>
          <Title order={3}>{t("Grade overview")}</Title>
          <Text size="sm" c="dimmed" maw={720}>
            {t(
              "Points from all fill-in-the-blank and quiz blocks of a space, per person or per group. Blocks that save answers for everyone or not at all are not graded.",
            )}
          </Text>
        </div>
        <Group gap="xs">
          <Button
            variant="default"
            leftSection={<IconAdjustments size={16} />}
            onClick={() => setScaleOpen(true)}
            disabled={!data}
          >
            {t("Grading scale")}
          </Button>
          <Button
            leftSection={<IconDownload size={16} />}
            onClick={exportCsv}
            disabled={!table?.rows.length}
          >
            {t("Export CSV")}
          </Button>
        </Group>
      </Group>

      {noSpaces ? (
        <Stack align="center" py="xl" gap="xs">
          <IconSchool size={40} stroke={1.2} color="var(--mantine-color-dimmed)" />
          <Text c="dimmed" ta="center" maw={480}>
            {t("You can see grades for spaces in which you can edit pages. There is no such space yet.")}
          </Text>
        </Stack>
      ) : (
        <>
          <Group mb="md" mt="md" gap="sm" align="flex-end" wrap="wrap">
            <Select
              w={240}
              label={t("Space")}
              searchable
              allowDeselect={false}
              data={(spaces?.items ?? []).map((s) => ({ value: s.id, label: s.name || s.slug }))}
              value={spaceId}
              onChange={(v) => v && setParams({ space: v })}
            />
            <Select
              w={280}
              label={t("Pages")}
              placeholder={t("Whole space")}
              clearable
              searchable
              data={pageOptions}
              value={rootPageId}
              onChange={(v) =>
                setParams(v ? { space: spaceId!, page: v } : { space: spaceId! })
              }
              nothingFoundMessage={t("No pages with tasks")}
            />
            <SegmentedControl
              value={view}
              onChange={(v) => setView(v as GradeView)}
              data={[
                {
                  value: "person",
                  label: (
                    <Group gap={6} wrap="nowrap" justify="center">
                      <IconUser size={14} />
                      <span>{t("People")}</span>
                    </Group>
                  ),
                },
                {
                  value: "group",
                  label: (
                    <Group gap={6} wrap="nowrap" justify="center">
                      <IconUsersGroup size={14} />
                      <span>{t("Groups")}</span>
                    </Group>
                  ),
                },
              ]}
            />
          </Group>
          <Group mb="md" gap="lg" wrap="wrap">
            {view === "person" && (
              <Switch
                label={t("Count group results for members")}
                checked={creditGroups}
                onChange={(e) => setCreditGroups(e.currentTarget.checked)}
              />
            )}
            <Switch
              label={
                view === "person"
                  ? t("Show readers without answers")
                  : t("Show groups without answers")
              }
              checked={showMissing}
              onChange={(e) => setShowMissing(e.currentTarget.checked)}
            />
            <Switch
              label={t("Count unanswered tasks as 0 points")}
              checked={missingAsZero}
              onChange={(e) => setMissingAsZero(e.currentTarget.checked)}
            />
          </Group>

          {isLoading || spacesLoading ? (
            <Group justify="center" p="xl">
              <Loader size="sm" />
            </Group>
          ) : error ? (
            <Alert color="red" icon={<IconInfoCircle size={16} />}>
              {t("You cannot see the grades of this space.")}
            </Alert>
          ) : table && data ? (
            <GradeTableView
              data={data}
              table={table}
              view={view}
              blockLabel={blockLabel}
              pageTitle={pageTitle}
            />
          ) : null}
        </>
      )}

      {data && spaceId && (
        <GradeScaleModal
          opened={scaleOpen}
          onClose={() => setScaleOpen(false)}
          spaceId={spaceId}
          scale={data.scale}
          isDefault={data.scaleIsDefault}
        />
      )}
    </Container>
  );
}

function GradeTableView({
  data,
  table,
  view,
  blockLabel,
  pageTitle,
}: {
  data: IGradeOverview;
  table: GradeTable;
  view: GradeView;
  blockLabel: (b: IGradeBlock) => string;
  pageTitle: (id: string) => string;
}) {
  const { t } = useTranslation();
  const [sort, setSort] = useState<"name" | "percent">("name");
  const rows = useMemo(
    () =>
      sort === "name"
        ? table.rows
        : [...table.rows].sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1)),
    [table.rows, sort],
  );
  const pending = table.rows.reduce((s, r) => s + r.pending, 0);

  const hints: string[] = [];
  if (table.ungradedBlocks.length)
    hints.push(
      t("{{count}} blocks save answers for everyone or not at all and are not graded.", {
        count: table.ungradedBlocks.length,
      }),
    );
  if (table.otherViewBlocks)
    hints.push(
      view === "person"
        ? t("{{count}} blocks save answers per group. Switch to groups or count group results for members.", {
            count: table.otherViewBlocks,
          })
        : t("{{count}} blocks save answers per person. Switch to people to see them.", {
            count: table.otherViewBlocks,
          }),
    );
  if (data.hiddenPages)
    hints.push(
      t("{{count}} pages with tasks are hidden because you cannot edit them.", {
        count: data.hiddenPages,
      }),
    );

  return (
    <Stack gap="md">
      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
        <Stat label={t("Tasks")} value={String(table.blocks.length)} />
        <Stat
          label={t("Points in total")}
          value={fmt(table.blocks.reduce((s, b) => s + b.maxPoints, 0))}
        />
        <Stat label={view === "person" ? t("People") : t("Groups")} value={String(table.rows.length)} />
        <Stat
          label={t("Average")}
          value={table.average === null ? "–" : `${fmt(Math.round(table.average * 10) / 10)} %`}
        />
      </SimpleGrid>

      {hints.length > 0 && (
        <Alert variant="light" color="gray" icon={<IconInfoCircle size={16} />} p="xs">
          <Stack gap={2}>
            {hints.map((h) => (
              <Text key={h} size="sm">
                {h}
              </Text>
            ))}
          </Stack>
        </Alert>
      )}
      {pending > 0 && (
        <Text size="sm" c="dimmed">
          {t("{{count}} answers are waiting to be graded and do not count yet.", { count: pending })}
        </Text>
      )}

      {table.blocks.length === 0 ? (
        <Stack align="center" py="xl" gap="xs">
          <IconSchool size={40} stroke={1.2} color="var(--mantine-color-dimmed)" />
          <Text c="dimmed">{t("No graded tasks on these pages yet.")}</Text>
        </Stack>
      ) : rows.length === 0 ? (
        <Text c="dimmed" ta="center" py="xl">
          {view === "person" ? t("Nobody has answered yet.") : t("No group has answered yet.")}
        </Text>
      ) : (
        <div className={classes.scroll}>
          <Table className={classes.table} withColumnBorders highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th className={classes.sticky} rowSpan={2}>
                  <Menu position="bottom-start">
                    <Menu.Target>
                      <Text size="sm" fw={600} style={{ cursor: "pointer" }}>
                        {view === "person" ? t("Name") : t("Group")} ↕
                      </Text>
                    </Menu.Target>
                    <Menu.Dropdown>
                      <Menu.Item onClick={() => setSort("name")}>{t("Sort by name")}</Menu.Item>
                      <Menu.Item onClick={() => setSort("percent")}>{t("Sort by result")}</Menu.Item>
                    </Menu.Dropdown>
                  </Menu>
                </Table.Th>
                {table.pageColumns.map((pc, i) => (
                  <Table.Th key={i} colSpan={pc.count} className={classes.pageHead}>
                    {pc.page ? (
                      <Text
                        size="xs"
                        fw={600}
                        truncate
                        component={Link}
                        to={buildPageUrl(data.space.slug, pc.page.slugId, pc.page.title ?? undefined)}
                        className={classes.pageLink}
                      >
                        {pc.page.icon ? `${pc.page.icon} ` : ""}
                        {pc.page.title || t("Untitled")}
                      </Text>
                    ) : (
                      "?"
                    )}
                  </Table.Th>
                ))}
                <Table.Th rowSpan={2} className={classes.num}>
                  {t("Points")}
                </Table.Th>
                <Table.Th rowSpan={2} className={classes.num}>
                  %
                </Table.Th>
                <Table.Th rowSpan={2} className={classes.num}>
                  {t("Grade")}
                </Table.Th>
              </Table.Tr>
              <Table.Tr>
                {table.blocks.map((b) => (
                  <Table.Th key={b.key} className={classes.blockHead}>
                    <Tooltip
                      label={`${pageTitle(b.pageId)} · ${blockLabel(b)} · ${t("{{count}} points", { count: b.maxPoints })}${
                        b.mode === "group" ? ` · ${t("per group")}` : ""
                      }`}
                      withArrow
                      multiline
                      maw={320}
                    >
                      <Group gap={4} wrap="nowrap">
                        <BlockIcon type={b.type} />
                        <Text size="xs" truncate maw={120}>
                          {blockLabel(b)}
                        </Text>
                        {b.mode === "group" && <IconUsersGroup size={12} color="var(--mantine-color-dimmed)" />}
                        <Text size="xs" c="dimmed">
                          /{fmt(b.maxPoints)}
                        </Text>
                      </Group>
                    </Tooltip>
                  </Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((r) => (
                <Table.Tr key={r.id}>
                  <Table.Td className={classes.sticky}>
                    <Group gap="xs" wrap="nowrap">
                      {r.kind === "person" ? (
                        <CustomAvatar avatarUrl={r.avatarUrl ?? undefined} name={r.name} size={24} />
                      ) : (
                        <IconUsersGroup size={18} stroke={1.5} />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <Text size="sm" truncate maw={200}>
                          {r.name}
                        </Text>
                        {r.detail && (
                          <Text size="xs" c="dimmed" truncate maw={200}>
                            {r.kind === "group"
                              ? t("{{count}} members", { count: Number(r.detail) })
                              : r.detail}
                          </Text>
                        )}
                      </div>
                    </Group>
                  </Table.Td>
                  {r.cells.map((c, i) => (
                    <Table.Td key={i} className={classes.cell}>
                      <CellView cell={c} />
                    </Table.Td>
                  ))}
                  <Table.Td className={classes.num}>
                    <Text size="sm" fw={600} span>
                      {fmt(r.points)}
                    </Text>
                    <Text size="xs" c="dimmed" span>
                      {" "}
                      / {fmt(r.max)}
                    </Text>
                  </Table.Td>
                  <Table.Td className={classes.num}>
                    {r.percent === null ? (
                      "–"
                    ) : (
                      <Badge variant="light" color={percentColor(r.percent)}>
                        {fmt(Math.round(r.percent))} %
                      </Badge>
                    )}
                  </Table.Td>
                  <Table.Td className={classes.num}>
                    <Text fw={700}>{r.grade ?? "–"}</Text>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </div>
      )}
      <Text size="xs" c="dimmed">
        {t("Fill-in-the-blank: 1 point per gap. Quiz: 1 point per question. Answers are always checked against the current solution on the page.")}
      </Text>
    </Stack>
  );
}

function CellView({ cell }: { cell: GradeCell }) {
  const { t } = useTranslation();
  if (cell.state === "na") return <Text size="xs" c="dimmed">·</Text>;
  if (cell.state === "missing") return <Text size="sm" c="dimmed">–</Text>;
  if (cell.state === "pending")
    return (
      <Tooltip label={t("Submitted, not graded yet")} withArrow>
        <Badge size="xs" variant="outline" color="gray">
          {t("open")}
        </Badge>
      </Tooltip>
    );
  const p = cell.max ? (cell.points / cell.max) * 100 : 0;
  const content = (
    <Text size="sm" c={`${percentColor(p)}.8`} fw={500} span>
      {fmt(cell.points)}
      {cell.viaGroup ? <IconUsersGroup size={10} style={{ marginLeft: 3 }} /> : null}
    </Text>
  );
  return cell.viaGroup ? (
    <Tooltip label={t("Result of group {{name}}", { name: cell.viaGroup })} withArrow>
      {content}
    </Tooltip>
  ) : (
    content
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card withBorder padding="sm" radius="md">
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="xl" fw={700}>
        {value}
      </Text>
    </Card>
  );
}
