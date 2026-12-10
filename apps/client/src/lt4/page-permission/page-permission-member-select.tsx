// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
//
// Auswahl im Seitenzugriff-Dialog: @everyone, Rollen, Gruppen und Personen.
// Werte: "role-*" (alle im Bereich), "role-<Schlüssel>", "group-<id>", "user-<id>".
import { useMemo, useState } from "react";
import { useDebouncedValue } from "@mantine/hooks";
import { Group, MultiSelect, MultiSelectProps, Text } from "@mantine/core";
import { IconAt, IconShieldHalf } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useSearchSuggestionsQuery } from "@/features/search/queries/search-query.ts";
import { CustomAvatar } from "@/components/ui/custom-avatar.tsx";
import { IconGroupCircle } from "@/components/icons/icon-people-circle.tsx";
import { IUser } from "@/features/user/types/user.types.ts";
import { IGroup } from "@/features/group/types/group.types.ts";
import { displayEmail } from "@/lt4/accounts/username";
import { getPagePermissionRoles } from "./page-permission-service";
import { roleLabel } from "./page-permission-labels";

export const EVERYONE_KEY = "*";

const renderOption: MultiSelectProps["renderOption"] = ({ option }) => (
  <Group gap="sm" wrap="nowrap">
    {option["type"] === "user" && (
      <CustomAvatar avatarUrl={option["avatarUrl"]} size={20} name={option.label} />
    )}
    {option["type"] === "group" && <IconGroupCircle />}
    {option["type"] === "role" && <IconShieldHalf size={20} stroke={1.6} />}
    {option["type"] === "everyone" && <IconAt size={20} stroke={1.6} />}
    <div>
      <Text size="sm" lineClamp={1}>
        {option.label}
      </Text>
      {option["hint"] && (
        <Text size="xs" c="dimmed" lineClamp={1}>
          {option["hint"]}
        </Text>
      )}
    </div>
  </Group>
);

export function splitTargetIds(ids: string[]) {
  const pick = (prefix: string) =>
    ids.filter((id) => id.startsWith(prefix)).map((id) => id.slice(prefix.length));
  return { userIds: pick("user-"), groupIds: pick("group-"), roleKeys: pick("role-") };
}

interface Props {
  pageId: string;
  onChange: (value: string[]) => void;
  /** Schon eingetragene Rollen/@everyone ausblenden. */
  existingRoleKeys: string[];
}

export function PagePermissionMemberSelect({ pageId, onChange, existingRoleKeys }: Props) {
  const { t } = useTranslation();
  const [searchValue, setSearchValue] = useState("");
  const [debouncedQuery] = useDebouncedValue(searchValue, 300);
  const { data: suggestion } = useSearchSuggestionsQuery({
    query: debouncedQuery,
    includeUsers: true,
    includeGroups: true,
    preload: true,
  });
  const { data: roles } = useQuery({
    queryKey: ["page-permission-roles", pageId],
    queryFn: () => getPagePermissionRoles(pageId),
    staleTime: 60 * 1000,
  });

  const data = useMemo(() => {
    const q = searchValue.trim().toLowerCase().replace(/^@/, "");
    const matches = (text: string) => !q || text.toLowerCase().includes(q);
    const out = [];

    const everyoneLabel = "@everyone";
    if (
      !existingRoleKeys.includes(EVERYONE_KEY) &&
      (matches(everyoneLabel) || matches(t("Everyone in the space")))
    ) {
      out.push({
        group: t("Everyone"),
        items: [
          {
            value: `role-${EVERYONE_KEY}`,
            label: everyoneLabel,
            hint: t("Everyone with access to the space"),
            type: "everyone",
          },
        ],
      });
    }

    const roleItems = (roles ?? [])
      .filter((r) => !existingRoleKeys.includes(r.key))
      .map((r) => ({ ...r, label: roleLabel(t, r) }))
      .filter((r) => matches(r.label))
      .map((r) => ({
        value: `role-${r.key}`,
        label: r.label,
        hint: t("Role · people: {{count}}", { count: r.memberCount }),
        type: "role",
      }));
    if (roleItems.length) out.push({ group: t("Select a role"), items: roleItems });

    const groupItems = (suggestion?.groups ?? []).map((group: IGroup) => ({
      value: `group-${group.id}`,
      label: group.name,
      type: "group",
    }));
    if (groupItems.length) out.push({ group: t("Select a group"), items: groupItems });

    const userItems = (suggestion?.users ?? []).map((user: IUser) => ({
      value: `user-${user.id}`,
      label: user.name,
      hint: displayEmail(user.email),
      avatarUrl: user.avatarUrl,
      type: "user",
    }));
    if (userItems.length) out.push({ group: t("Select a user"), items: userItems });

    return out;
  }, [suggestion, roles, searchValue, existingRoleKeys, t]);

  return (
    <MultiSelect
      data={data}
      renderOption={renderOption}
      hidePickedOptions
      maxDropdownHeight={360}
      comboboxProps={{ width: 360, position: "bottom-start" }}
      label={t("Add members")}
      placeholder={t("Users, groups, roles or @everyone")}
      searchable
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      filter={({ options }) => options}
      clearable
      variant="filled"
      onChange={onChange}
      maxValues={50}
      nothingFoundMessage={t("No results")}
    />
  );
}
