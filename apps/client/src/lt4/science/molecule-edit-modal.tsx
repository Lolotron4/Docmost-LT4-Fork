// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Einstellungen des Molekül-Blocks (Web + App, nur relative Importe). */
import { useMemo, useState } from "react";
import {
  Button,
  Grid,
  Group,
  Modal,
  NavLink,
  ScrollArea,
  Select,
  Slider,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
} from "@mantine/core";
import { IconSearch, IconWorldSearch } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  MOLECULE_LIBRARY,
  type MoleculeAttributes,
  type MoleculeTask,
  formatNumber,
  moleculeInfo,
  normalizeChemName,
  normalizeMoleculeTask,
  normalizeSciSaveMode,
} from "@docmost/editor-ext";
import { ChemFormula } from "./chem-formula";
import MoleculeDrawing from "./molecule-drawing";
import type { LoadGroups } from "./sci-task";
import SciTaskSettings, { type SciTaskSettingsValue } from "./sci-task-settings";

/** SMILES zu einem (englischen/IUPAC-)Namen bei PubChem nachschlagen. */
async function pubchemSmiles(name: string): Promise<string | null> {
  const url = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(name)}/property/IsomericSMILES,SMILES/JSON`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = await res.json();
  const p = data?.PropertyTable?.Properties?.[0];
  return p?.IsomericSMILES || p?.SMILES || p?.CanonicalSMILES || p?.ConnectivitySMILES || null;
}

export default function MoleculeEditModal(props: {
  opened: boolean;
  attrs: MoleculeAttributes;
  loadGroups?: LoadGroups;
  onClose: () => void;
  onSave: (next: Partial<MoleculeAttributes>) => void;
}) {
  const { t } = useTranslation();
  const { attrs } = props;
  const [smiles, setSmiles] = useState(attrs.smiles ?? "");
  const [name, setName] = useState(attrs.name ?? "");
  const [caption, setCaption] = useState(attrs.caption ?? "");
  const [acceptedNames, setAcceptedNames] = useState(attrs.acceptedNames ?? "");
  const [showName, setShowName] = useState(attrs.showName !== false);
  const [showFormula, setShowFormula] = useState(attrs.showFormula !== false);
  const [showMass, setShowMass] = useState(!!attrs.showMass);
  const [explicitAtoms, setExplicitAtoms] = useState(!!attrs.explicitAtoms);
  const [height, setHeight] = useState(Number(attrs.height) || 220);
  const [task, setTask] = useState<MoleculeTask>(normalizeMoleculeTask(attrs.task));
  const [settings, setSettings] = useState<SciTaskSettingsValue>({
    saveMode: normalizeSciSaveMode(attrs.saveMode),
    groupIds: Array.isArray(attrs.groupIds) ? attrs.groupIds : [],
    allowCheck: attrs.allowCheck !== false,
    allowSolution: !!attrs.allowSolution,
  });
  const [search, setSearch] = useState("");
  const [webState, setWebState] = useState<"idle" | "loading" | "notfound" | "error">("idle");
  const info = useMemo(() => moleculeInfo(smiles), [smiles]);

  const filtered = useMemo(() => {
    const q = normalizeChemName(search);
    return MOLECULE_LIBRARY.filter(
      (m) => !q || [m.name, ...(m.aliases ?? [])].some((n) => normalizeChemName(n).includes(q)),
    );
  }, [search]);

  const pick = (m: (typeof MOLECULE_LIBRARY)[number]) => {
    setSmiles(m.smiles);
    setName(m.name);
    setAcceptedNames((m.aliases ?? []).join("\n"));
  };

  const searchWeb = async () => {
    if (!search.trim()) return;
    setWebState("loading");
    try {
      const s = await pubchemSmiles(search.trim());
      if (s) {
        setSmiles(s);
        setName(search.trim());
        setWebState("idle");
      } else setWebState("notfound");
    } catch {
      setWebState("error");
    }
  };

  let lastGroup = "";
  return (
    <Modal opened={props.opened} onClose={props.onClose} size="xl" title={t("Molecule")} centered>
      <Grid gap="md">
        <Grid.Col span={{ base: 12, sm: 4 }}>
          <Stack gap={6}>
            <TextInput
              size="xs"
              leftSection={<IconSearch size={14} />}
              placeholder={t("Search substance")}
              value={search}
              onChange={(e) => {
                setSearch(e.currentTarget.value);
                setWebState("idle");
              }}
            />
            <ScrollArea h={330} type="auto" offsetScrollbars>
              {filtered.map((m) => {
                const header = m.group !== lastGroup ? m.group : null;
                lastGroup = m.group;
                return (
                  <div key={m.name}>
                    {header && (
                      <Text size="xs" fw={600} c="dimmed" mt={6} tt="uppercase">
                        {header}
                      </Text>
                    )}
                    <NavLink
                      label={m.name}
                      description={m.aliases?.[0]}
                      active={smiles === m.smiles}
                      onClick={() => pick(m)}
                      py={2}
                    />
                  </div>
                );
              })}
              {filtered.length === 0 && (
                <Text size="xs" c="dimmed" mt="xs">
                  {t("Not in the list.")}
                </Text>
              )}
            </ScrollArea>
            <Button
              size="xs"
              variant="default"
              leftSection={<IconWorldSearch size={14} />}
              loading={webState === "loading"}
              disabled={!search.trim()}
              onClick={searchWeb}
            >
              {t("Search online (PubChem)")}
            </Button>
            <Text size="xs" c={webState === "notfound" || webState === "error" ? "orange" : "dimmed"}>
              {webState === "notfound"
                ? t("Nothing found. PubChem knows English and IUPAC names best (e.g. acetic acid).")
                : webState === "error"
                  ? t("PubChem could not be reached.")
                  : t("Online search sends the search term to PubChem (NIH).")}
            </Text>
          </Stack>
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 8 }}>
          <Stack gap="sm">
            <TextInput
              label="SMILES"
              description={t("Structure as SMILES, e.g. CCO for ethanol, c1ccccc1 for benzene.")}
              value={smiles}
              onChange={(e) => setSmiles(e.currentTarget.value.trim())}
              error={smiles && info.error ? info.error : undefined}
              spellCheck={false}
              autoComplete="off"
              inputWrapperOrder={["label", "input", "description", "error"]}
            />
            <MoleculeDrawing smiles={smiles} explicitAtoms={explicitAtoms} height={Math.min(height, 240)} />
            {info.formula && (
              <Text size="sm" ta="center">
                <ChemFormula formula={info.formula} /> · {info.mass !== null ? `${formatNumber(info.mass, 5)} g/mol` : ""}
              </Text>
            )}
            <Group grow align="start">
              <TextInput label={t("Name")} value={name} onChange={(e) => setName(e.currentTarget.value)} />
              <Select
                label={t("Task")}
                value={task}
                onChange={(v) => v && setTask(v as MoleculeTask)}
                allowDeselect={false}
                comboboxProps={{ withinPortal: true }}
                data={[
                  { value: "none", label: t("No task") },
                  { value: "name", label: t("Readers enter the name") },
                  { value: "formula", label: t("Readers enter the molecular formula") },
                ]}
              />
            </Group>
            {task === "name" && (
              <Textarea
                label={t("Other correct names")}
                description={t("One per line. Upper/lower case and spaces do not matter.")}
                autosize
                minRows={2}
                value={acceptedNames}
                onChange={(e) => setAcceptedNames(e.currentTarget.value)}
                inputWrapperOrder={["label", "input", "description", "error"]}
              />
            )}
            <Textarea label={t("Caption")} autosize minRows={1} value={caption} onChange={(e) => setCaption(e.currentTarget.value)} />
            <Group gap="lg">
              <Switch label={t("Show name")} checked={showName} onChange={(e) => setShowName(e.currentTarget.checked)} />
              <Switch label={t("Show molecular formula")} checked={showFormula} onChange={(e) => setShowFormula(e.currentTarget.checked)} />
              <Switch label={t("Show molar mass")} checked={showMass} onChange={(e) => setShowMass(e.currentTarget.checked)} />
              <Switch
                label={t("Label all carbon atoms (CH₃, CH₂ …)")}
                checked={explicitAtoms}
                onChange={(e) => setExplicitAtoms(e.currentTarget.checked)}
              />
            </Group>
            <div>
              <Text size="sm" mb={4}>
                {t("Height")}
              </Text>
              <Slider min={120} max={500} step={10} value={height} onChange={setHeight} label={(v) => `${v} px`} />
            </div>
            {task !== "none" && <SciTaskSettings value={settings} onChange={setSettings} loadGroups={props.loadGroups} opened={props.opened} />}
          </Stack>
        </Grid.Col>
      </Grid>
      <Group justify="flex-end" mt="md">
        <Button variant="default" onClick={props.onClose}>
          {t("Cancel")}
        </Button>
        <Button
          disabled={!!info.error}
          onClick={() =>
            props.onSave({
              smiles,
              name: name.trim(),
              caption,
              acceptedNames,
              showName,
              showFormula,
              showMass,
              explicitAtoms,
              height,
              task,
              ...settings,
            })
          }
        >
          {t("Save")}
        </Button>
      </Group>
    </Modal>
  );
}
