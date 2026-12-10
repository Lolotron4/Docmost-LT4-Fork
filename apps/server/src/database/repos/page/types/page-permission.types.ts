type PagePermissionUserMember = {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  type: 'user';
  role: string;
  createdAt: Date;
};

type PagePermissionGroupMember = {
  id: string;
  name: string;
  memberCount: number;
  isDefault: boolean;
  type: 'group';
  role: string;
  createdAt: Date;
};

/** LT4: Rolle (id = Rollenschlüssel) oder '@everyone' (id = '*'). */
type PagePermissionRoleMember = {
  id: string;
  name: string;
  memberCount: number;
  type: 'role' | 'everyone';
  /** Rolle existiert nicht mehr (z. B. gelöscht). */
  missing?: boolean;
  role: string;
  createdAt: Date;
};

export type PagePermissionMember =
  | PagePermissionUserMember
  | PagePermissionGroupMember
  | PagePermissionRoleMember;
