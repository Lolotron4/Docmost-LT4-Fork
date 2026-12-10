// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
export type PagePermissionRole = "reader" | "writer";

export interface IPagePermissionInfo {
  pageId: string;
  isRestricted: boolean;
  inheritedFrom: { id: string; slugId: string; title: string | null } | null;
  canManage: boolean;
  /** Seite hat selbst eine Gast-Freigabe für geteilte Links. */
  guestAccess: boolean;
  /** Gäste geteilter Links sehen die Seite nicht. */
  guestBlocked: boolean;
}

interface IPagePermissionMemberBase {
  id: string;
  name: string;
  role: PagePermissionRole;
  createdAt: string;
}

export interface IPagePermissionUser extends IPagePermissionMemberBase {
  type: "user";
  email: string;
  avatarUrl: string | null;
}

export interface IPagePermissionGroup extends IPagePermissionMemberBase {
  type: "group";
  memberCount: number;
  isDefault: boolean;
}

/** LT4: Rolle (id = Rollenschlüssel) oder "@everyone" (id = "*"). */
export interface IPagePermissionRoleEntry extends IPagePermissionMemberBase {
  type: "role" | "everyone";
  memberCount: number;
  missing?: boolean;
}

export type IPagePermissionMember =
  | IPagePermissionUser
  | IPagePermissionGroup
  | IPagePermissionRoleEntry;

export interface IPagePermissionTarget {
  pageId: string;
  userId?: string;
  groupId?: string;
  roleKey?: string;
}

export interface IPagePermissionRoleTarget {
  key: string;
  name: string;
  isSystem: boolean;
  memberCount: number;
}
