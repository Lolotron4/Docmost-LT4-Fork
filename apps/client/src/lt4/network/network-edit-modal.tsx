// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Netzwerk-Simulator: Einstellungen und Aufgaben (Web + App, nur relative Importe). */
import { useMemo, useState } from "react";
import {
  ActionIcon,
  Button,
  Fieldset,
  Group,
  Menu,
  Modal,
  NativeSelect,
  NumberInput,
  Paper,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
} from "@mantine/core";
import { IconArrowDown, IconArrowUp, IconPlus, IconTrash } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type NetQuestion,
  type NetReaderMode,
  type NetworkAttributes,
  NET_DEVICE_ONLY_FIELDS,
  NET_SUBNET_FIELDS,
  NET_V6_FIELDS,
  isNetL2,
  networkTaskItems,
  normalizeNetDevices,
  normalizeNetQuestions,
  normalizeSciSaveMode,
} from "@docmost/editor-ext";
import type { LoadGroups } from "../science/sci-task";
import { NET_FIELD_LABEL } from "./network-texts";
import SciTaskSettings, { type SciTaskSettingsValue } from "../science/sci-task-settings";

const newId = () => "q" + Math.random().toString(36).slice(2, 8);

export default function NetworkEditModal(props: {
  opened: boolean;
  attrs: NetworkAttributes;
  loadGroups?: LoadGroups;
  onClose: () => void;
  onSave: (next: Partial<NetworkAttributes>) => void;
}) {
  const { t } = useTranslation();
  const { attrs } = props;
  const [title, setTitle] = useState(attrs.title ?? "");
  const [prompt, setPrompt] = useState(attrs.prompt ?? "");
  const [width, setWidth] = useState<number>(attrs.width || 900);
  const [height, setHeight] = useState<number>(attrs.height || 460);
  const [showAddresses, setShowAddresses] = useState(attrs.showAddresses !== false);
  const [advanced, setAdvanced] = useState(!!attrs.advanced);
  const [allowTerminal, setAllowTerminal] = useState(attrs.allowTerminal !== false);
  const [allowInspect, setAllowInspect] = useState(attrs.allowInspect !== false);
  const [taskMode, setTaskMode] = useState(!!attrs.taskMode);
  const [devices, setDevices] = useState(() => normalizeNetDevices(attrs.devices));
  const [questions, setQuestions] = useState<NetQuestion[]>(() => normalizeNetQuestions(attrs.questions));
  const [settings, setSettings] = useState<SciTaskSettingsValue>({
    saveMode: normalizeSciSaveMode(attrs.saveMode),
    groupIds: Array.isArray(attrs.groupIds) ? attrs.groupIds : [],
    allowCheck: attrs.allowCheck !== false,
    allowSolution: !!attrs.allowSolution,
  });

  const endpoints = devices.filter((d) => !isNetL2(d.type));
  const deviceOptions = endpoints.map((d) => ({ value: d.id, label: d.label }));
  const items = useMemo(
    () => networkTaskItems({ devices, links: attrs.links, questions, taskMode: true, advanced, networkId: attrs.networkId }),
    [devices, attrs.links, questions, advanced],
  );
  const update = (id: string, patch: Partial<NetQuestion>) => setQuestions((l) => l.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  const move = (idx: number, dir: -1 | 1) =>
    setQuestions((l) => {
      const n = [...l];
      const j = idx + dir;
      if (j < 0 || j >= n.length) return l;
      [n[idx], n[j]] = [n[j], n[idx]];
      return n;
    });
  const add = (kind: NetQuestion["kind"]) => {
    const first = endpoints[0]?.id;
    const second = endpoints.find((d) => d.id !== first)?.id;
    setQuestions((l) => [
      ...l,
      kind === "subnet"
        ? { id: newId(), kind, field: "network", cidr: "192.168.10.77/26" }
        : kind === "vlsm"
          ? { id: newId(), kind, base: "192.168.10.0/24", hosts: "50, 25, 10", count: 3 }
          : { id: newId(), kind, el: first, target: second ?? "" },
    ]);
  };
  const fieldOptions = (q: NetQuestion) =>
    NET_SUBNET_FIELDS.filter(
      (f) => (advanced || !NET_V6_FIELDS.includes(f)) && (q.el || !NET_DEVICE_ONLY_FIELDS.includes(f)) && !(q.random && NET_V6_FIELDS.includes(f)),
    ).map((f) => ({
      value: f,
      label: t(NET_FIELD_LABEL[f]),
    }));
  const hasReach = questions.some((q) => q.kind === "reach");
  const readerCount = devices.filter((d) => d.reader).length;

  return (
    <Modal opened={props.opened} onClose={props.onClose} size="xl" title={t("Network simulator")} centered>
      <Stack gap="sm">
        <TextInput label={t("Title")} placeholder={t("Network")} value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
        <Textarea
          label={t("Instructions")}
          placeholder={t("e.g. Configure PC3 so that it can reach the server.")}
          autosize
          minRows={2}
          value={prompt}
          onChange={(e) => setPrompt(e.currentTarget.value)}
        />
        <Fieldset legend={t("Display")}>
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
            <NumberInput label={t("Width (px)")} min={400} max={2000} step={50} value={width} onChange={(v) => setWidth(Number(v) || 900)} />
            <NumberInput label={t("Height (px)")} min={240} max={1400} step={20} value={height} onChange={(v) => setHeight(Number(v) || 460)} />
            <Switch label={t("Show addresses on the devices")} checked={showAddresses} onChange={(e) => setShowAddresses(e.currentTarget.checked)} />
            <Switch label={t("Readers may use the console (ping, ipconfig …)")} checked={allowTerminal} onChange={(e) => setAllowTerminal(e.currentTarget.checked)} />
            <Switch label={t("Readers may open device settings")} checked={allowInspect} onChange={(e) => setAllowInspect(e.currentTarget.checked)} />
          </SimpleGrid>
        </Fieldset>
        <Fieldset legend={t("Advanced features (from 2nd year)")}>
          <Switch
            label={t("VLANs, IPv6 and firewall")}
            description={t("Switch ports with VLANs and trunks, router subinterfaces (router-on-a-stick), IPv6 addresses, SLAAC, IPv6 routes and firewall rules (ACL) on routers.")}
            checked={advanced}
            onChange={(e) => setAdvanced(e.currentTarget.checked)}
          />
        </Fieldset>

        <Switch
          label={t("Task mode")}
          description={t("Readers answer questions; answers are checked and appear in the grade overview.")}
          checked={taskMode}
          onChange={(e) => setTaskMode(e.currentTarget.checked)}
        />
        {taskMode && (
          <>
            <Fieldset legend={t("Devices readers set up themselves")}>
              <Text size="xs" c="dimmed" mb={6}>
                {t("Readers get their own copy of these devices. “Blank” hides your settings (they are the sample solution), “Prefilled” keeps them, e.g. for finding errors.")}
              </Text>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={6}>
                {endpoints.map((d) => (
                  <NativeSelect
                    key={d.id}
                    size="xs"
                    label={d.label}
                    value={d.reader ?? ""}
                    data={[
                      { value: "", label: t("Not changeable") },
                      { value: "blank", label: t("Blank (readers fill in)") },
                      { value: "edit", label: t("Prefilled (find errors)") },
                    ]}
                    onChange={(e) => {
                      const v = e.currentTarget.value as NetReaderMode | "";
                      setDevices((l) => l.map((x) => (x.id === d.id ? { ...x, reader: v || undefined } : x)));
                    }}
                  />
                ))}
              </SimpleGrid>
              {hasReach && readerCount === 0 && (
                <Text size="xs" c="orange" mt={6}>
                  {t("Tasks “establish connectivity” need at least one device that readers set up.")}
                </Text>
              )}
            </Fieldset>

            <Stack gap="xs">
              {questions.map((q, idx) => {
                const it = items.find((i) => i.questionId === q.id);
                const targetIsDevice = devices.some((d) => d.id === q.target);
                return (
                  <Paper key={q.id} withBorder p="xs" radius="sm">
                    <Group justify="space-between" mb={6}>
                      <Text size="sm" fw={600}>
                        {idx + 1}.{" "}
                        {q.kind === "subnet"
                          ? t("Subnetting")
                          : q.kind === "vlsm"
                            ? t("Split a network (VLSM)")
                            : q.kind === "reach"
                              ? t("Establish connectivity")
                              : q.port
                                ? t("Predict a connection")
                                : t("Predict a ping")}
                      </Text>
                      <Group gap={2}>
                        <ActionIcon variant="subtle" color="gray" size="sm" onClick={() => move(idx, -1)} aria-label={t("Move up")}>
                          <IconArrowUp size={14} />
                        </ActionIcon>
                        <ActionIcon variant="subtle" color="gray" size="sm" onClick={() => move(idx, 1)} aria-label={t("Move down")}>
                          <IconArrowDown size={14} />
                        </ActionIcon>
                        <ActionIcon variant="subtle" color="red" size="sm" onClick={() => setQuestions((l) => l.filter((x) => x.id !== q.id))} aria-label={t("Delete")}>
                          <IconTrash size={14} />
                        </ActionIcon>
                      </Group>
                    </Group>
                    {q.kind === "vlsm" ? (
                      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing={6}>
                        <TextInput
                          size="xs"
                          label={t("Network to split")}
                          placeholder={t("empty = random")}
                          value={q.base ?? ""}
                          onChange={(e) => update(q.id, { base: e.currentTarget.value })}
                        />
                        <TextInput
                          size="xs"
                          label={t("Hosts per subnet")}
                          placeholder={t("empty = random")}
                          value={q.hosts ?? ""}
                          onChange={(e) => update(q.id, { hosts: e.currentTarget.value })}
                        />
                        {!q.hosts?.trim() && (
                          <NumberInput
                            size="xs"
                            label={t("Number of subnets")}
                            min={2}
                            max={8}
                            value={q.count ?? 3}
                            onChange={(v) => update(q.id, { count: Number(v) || 3 })}
                          />
                        )}
                      </SimpleGrid>
                    ) : q.kind === "subnet" ? (
                      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing={6}>
                        <NativeSelect
                          size="xs"
                          label={t("Address from")}
                          value={q.random ? "__random" : (q.el ?? "")}
                          data={[{ value: "", label: t("Fixed address") }, { value: "__random", label: t("Random address (per person)") }, ...deviceOptions]}
                          onChange={(e) => {
                            const v = e.currentTarget.value;
                            if (v === "__random") {
                              update(q.id, {
                                el: undefined,
                                random: { slot: "A", min: 24, max: 28 },
                                ...(q.field && (NET_DEVICE_ONLY_FIELDS.includes(q.field) || NET_V6_FIELDS.includes(q.field)) ? { field: "network" } : {}),
                              });
                              return;
                            }
                            const el = v || undefined;
                            update(q.id, { el, random: undefined, ...(!el && q.field && NET_DEVICE_ONLY_FIELDS.includes(q.field) ? { field: "network" } : {}) });
                          }}
                        />
                        {q.random ? (
                          <Group gap={6} wrap="nowrap" align="flex-end">
                            <NativeSelect
                              size="xs"
                              label={t("Address")}
                              title={t("Tasks with the same letter use the same random address.")}
                              value={q.random.slot}
                              data={["A", "B", "C", "D", "E"]}
                              onChange={(e) => update(q.id, { random: { ...q.random!, slot: e.currentTarget.value } })}
                              w={64}
                            />
                            <NumberInput size="xs" label={t("Prefix from")} min={8} max={30} value={q.random.min} onChange={(v) => update(q.id, { random: { ...q.random!, min: Number(v) || 24 } })} w={80} />
                            <NumberInput size="xs" label={t("to")} min={8} max={30} value={q.random.max} onChange={(v) => update(q.id, { random: { ...q.random!, max: Number(v) || 28 } })} w={80} />
                          </Group>
                        ) : !q.el ? (
                          <TextInput size="xs" label={t("Address with prefix")} placeholder="192.168.10.77/26" value={q.cidr ?? ""} onChange={(e) => update(q.id, { cidr: e.currentTarget.value })} />
                        ) : (
                          <NativeSelect
                            size="xs"
                            label={t("Interface")}
                            value={String(q.iface ?? 0)}
                            data={(devices.find((d) => d.id === q.el)?.ifaces ?? []).map((f, i) => ({ value: String(i), label: f.name }))}
                            onChange={(e) => update(q.id, { iface: Number(e.currentTarget.value) || undefined })}
                          />
                        )}
                        <NativeSelect size="xs" label={t("Asked for")} value={q.field ?? "network"} data={fieldOptions(q)} onChange={(e) => update(q.id, { field: e.currentTarget.value as any })} />
                      </SimpleGrid>
                    ) : (
                      <SimpleGrid cols={{ base: 1, sm: targetIsDevice ? 3 : 4 }} spacing={6}>
                        <NativeSelect size="xs" label={t("Ping from")} value={q.el ?? ""} data={deviceOptions} onChange={(e) => update(q.id, { el: e.currentTarget.value })} />
                        <NativeSelect
                          size="xs"
                          label={t("Ping to")}
                          value={targetIsDevice ? q.target : ""}
                          data={[...deviceOptions.filter((o) => o.value !== q.el), { value: "", label: t("Address or name …") }]}
                          onChange={(e) => update(q.id, { target: e.currentTarget.value })}
                        />
                        {!targetIsDevice && (
                          <TextInput size="xs" label={t("Address or DNS name")} placeholder="www.lt4-schule.de" value={q.target ?? ""} onChange={(e) => update(q.id, { target: e.currentTarget.value })} />
                        )}
                        <TextInput
                          size="xs"
                          label={t("TCP port")}
                          title={t("Empty = ping. With a port the connection to a service is checked, e.g. 80 for a web page.")}
                          placeholder={t("empty = ping")}
                          value={q.port ? String(q.port) : ""}
                          onChange={(e) => {
                            const n = Number(e.currentTarget.value.replace(/\D/g, ""));
                            update(q.id, { port: n >= 1 && n <= 65535 ? n : undefined });
                          }}
                        />
                      </SimpleGrid>
                    )}
                    <TextInput
                      size="xs"
                      mt={6}
                      label={t("Own wording (optional)")}
                      value={q.text ?? ""}
                      onChange={(e) => update(q.id, { text: e.currentTarget.value })}
                    />
                    <Text size="xs" mt={4} c={it?.expected == null ? "red" : "dimmed"}>
                      {it?.expected == null
                        ? `${t("Task incomplete")}${it?.error ? `: ${it.error}` : ""}`
                        : q.kind === "vlsm"
                          ? `${t("Example")}: ${items
                              .filter((i) => i.questionId === q.id)
                              .map((i) => `${i.hosts} → ${i.expected}`)
                              .join(", ")} (${it.cidr})`
                        : q.kind === "subnet" && q.random
                          ? `${t("Example")}: ${it.cidr} → ${it.expected}. ${t("Every person gets their own numbers.")}`
                        : q.kind === "subnet"
                          ? `${t("Solution")}: ${it.expected}`
                          : q.kind === "predict"
                            ? `${t("Solution")}: ${it.expected === "1" ? t("Yes") : t("No")}`
                            : t("Checked by simulation with the readers' settings.")}
                    </Text>
                  </Paper>
                );
              })}
              <Menu withinPortal position="bottom-start">
                <Menu.Target>
                  <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} w="fit-content">
                    {t("Add task")}
                  </Button>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item onClick={() => add("subnet")}>{t("Subnetting (network, broadcast, hosts …)")}</Menu.Item>
                  <Menu.Item onClick={() => add("vlsm")}>{t("Split a network (VLSM)")}</Menu.Item>
                  <Menu.Item onClick={() => add("reach")}>{t("Establish connectivity (readers configure)")}</Menu.Item>
                  <Menu.Item onClick={() => add("predict")}>{t("Predict a ping (yes/no)")}</Menu.Item>
                </Menu.Dropdown>
              </Menu>
            </Stack>
            <SciTaskSettings value={settings} onChange={setSettings} loadGroups={props.loadGroups} opened={props.opened} />
          </>
        )}

        <Group justify="flex-end">
          <Button variant="default" onClick={props.onClose}>
            {t("Cancel")}
          </Button>
          <Button
            onClick={() =>
              props.onSave({
                title: title.trim(),
                prompt,
                width: Math.max(400, Math.min(2000, width)),
                height: Math.max(240, Math.min(1400, height)),
                showAddresses,
                advanced,
                allowTerminal,
                allowInspect,
                taskMode,
                devices,
                questions,
                ...settings,
              })
            }
          >
            {t("Save")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
