// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { assertGroupRolesBelow, canActOnRole, canActOnUser, findRole, scheduleGroupRoleReload } from '../roles/role-store';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { InjectKysely } from 'nestjs-kysely';
import { sql } from 'kysely';
import { KyselyDB, KyselyTransaction } from '@docmost/db/types/kysely.types';
import { executeTx } from '@docmost/db/utils';
import { UserRepo } from '@docmost/db/repos/user/user.repo';
import { UserSessionRepo } from '@docmost/db/repos/session/user-session.repo';
import { User, Workspace } from '@docmost/db/types/entity.types';
import { SignupService } from '../../core/auth/services/signup.service';
import { validateSsoEnforcement } from '../../core/auth/auth.util';
import { SessionService } from '../../core/session/session.service';
import WorkspaceAbilityFactory from '../../core/casl/abilities/workspace-ability.factory';
import {
  WorkspaceCaslAction,
  WorkspaceCaslSubject,
} from '../../core/casl/interfaces/workspace-ability.type';
import { UserRole } from '../../common/helpers/types/permission';
import { hashPassword } from '../../common/helpers';
import { WsService } from '../../ws/ws.service';
import {
  AUDIT_SERVICE,
  IAuditService,
} from '../../integrations/audit/audit.service';
import {
  AuditEvent,
  AuditResource,
} from '../../common/events/audit-events';
import {
  CreateJoinCodeDto,
  JoinRegisterDto,
  SetMemberPasswordDto,
  UpdateJoinCodeGroupsDto,
} from './accounts.dto';
import { isUsernameEmail, usernameToEmail } from './username';
import { isUsernameTaken } from './username-store';
import { assertPasswordPolicy } from '../security/password-policy';

// Ohne verwechselbare Zeichen (0/O, 1/I/L).
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateJoinCode(): string {
  const block = () =>
    Array.from(
      { length: 4 },
      () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
    ).join('');
  return `${block()}-${block()}-${block()}`;
}

/** "abcd efgh-jkmn" → "ABCD-EFGH-JKMN" */
export function normalizeJoinCode(code: string): string {
  const raw = (code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return raw.match(/.{1,4}/g)?.join('-') ?? '';
}

type JoinCodeRow = {
  id: string;
  workspaceId: string;
  code: string;
  role: string;
  maxUses: number | null;
  useCount: number;
  expiresAt: Date | null;
  revokedAt: Date | null;
  groupIds: string[] | null;
};

export type ConsumedJoinCode = {
  role: string;
  groupIds: string[];
};

@Injectable()
export class JoinCodeService {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly userRepo: UserRepo,
    private readonly userSessionRepo: UserSessionRepo,
    private readonly signupService: SignupService,
    private readonly sessionService: SessionService,
    private readonly workspaceAbility: WorkspaceAbilityFactory,
    private readonly wsService: WsService,
    @Inject(AUDIT_SERVICE) private readonly auditService: IAuditService,
  ) {}

  // ------------------------------------------------------------ Verwaltung

  private assertCanManage(user: User, workspace: Workspace) {
    const ability = this.workspaceAbility.createForUser(user, workspace);
    if (ability.cannot(WorkspaceCaslAction.Manage, WorkspaceCaslSubject.Member)) {
      throw new ForbiddenException();
    }
  }

  async list(user: User, workspace: Workspace) {
    this.assertCanManage(user, workspace);
    const items = await this.db
      .selectFrom('lt4JoinCodes')
      .leftJoin('users', 'users.id', 'lt4JoinCodes.creatorId')
      .select([
        'lt4JoinCodes.id',
        'lt4JoinCodes.code',
        'lt4JoinCodes.role',
        'lt4JoinCodes.maxUses',
        'lt4JoinCodes.useCount',
        'lt4JoinCodes.expiresAt',
        'lt4JoinCodes.createdAt',
        'lt4JoinCodes.groupIds',
        'users.name as creatorName',
      ])
      .where('lt4JoinCodes.workspaceId', '=', workspace.id)
      .where('lt4JoinCodes.revokedAt', 'is', null)
      .orderBy('lt4JoinCodes.createdAt', 'desc')
      .execute();
    const groupNames = await this.groupNamesById(
      workspace.id,
      items.flatMap((item) => item.groupIds ?? []),
    );
    return {
      items: items.map(({ groupIds, ...item }) => ({
        ...item,
        groups: (groupIds ?? [])
          .filter((id) => groupNames.has(id))
          .map((id) => ({ id, name: groupNames.get(id) })),
        isActive: this.problemOf(item as any) === null,
      })),
    };
  }

  async create(user: User, workspace: Workspace, dto: CreateJoinCodeDto) {
    this.assertCanManage(user, workspace);
    // Nur Rollen unter der eigenen (Rangfolge), nie Owner
    if (
      dto.role === UserRole.OWNER ||
      !findRole(workspace.id, dto.role) ||
      !canActOnRole(user, dto.role)
    ) {
      throw new ForbiddenException();
    }
    const expiresAt = dto.expiresInDays
      ? new Date(Date.now() + dto.expiresInDays * 24 * 60 * 60 * 1000)
      : null;

    const groupIds = await this.validGroupIds(workspace.id, dto.groupIds);
    assertGroupRolesBelow(user, groupIds);

    return this.db
      .insertInto('lt4JoinCodes')
      .values({
        workspaceId: workspace.id,
        code: generateJoinCode(),
        role: dto.role,
        maxUses: dto.maxUses ?? null,
        expiresAt,
        creatorId: user.id,
        groupIds: groupIds.length ? groupIds : null,
      })
      .returning(['id', 'code', 'role', 'maxUses', 'useCount', 'expiresAt', 'createdAt'])
      .executeTakeFirst();
  }

  /** Gruppen eines bestehenden Links ändern (gilt nur für künftige Beitritte). */
  async updateGroups(
    user: User,
    workspace: Workspace,
    dto: UpdateJoinCodeGroupsDto,
  ) {
    this.assertCanManage(user, workspace);
    const groupIds = await this.validGroupIds(workspace.id, dto.groupIds);
    assertGroupRolesBelow(user, groupIds);
    const result = await this.db
      .updateTable('lt4JoinCodes')
      .set({ groupIds: groupIds.length ? groupIds : null })
      .where('id', '=', dto.id)
      .where('workspaceId', '=', workspace.id)
      .where('revokedAt', 'is', null)
      .executeTakeFirst();
    if (Number(result.numUpdatedRows ?? 0) === 0) {
      throw new NotFoundException('Join link not found');
    }
  }

  async revoke(user: User, workspace: Workspace, id: string) {
    this.assertCanManage(user, workspace);
    const result = await this.db
      .updateTable('lt4JoinCodes')
      .set({ revokedAt: new Date() })
      .where('id', '=', id)
      .where('workspaceId', '=', workspace.id)
      .where('revokedAt', 'is', null)
      .executeTakeFirst();
    if (Number(result.numUpdatedRows ?? 0) === 0) {
      throw new NotFoundException('Join link not found');
    }
  }

  // ------------------------------------------------------- Registrierung

  async getInfo(workspace: Workspace, code: string) {
    const row = await this.findByCode(workspace.id, code);
    const problem = row ? this.problemOf(row) : 'This join link is invalid';
    return {
      valid: problem === null,
      reason: problem,
      workspaceName: workspace.name,
      role: problem === null ? row.role : null,
    };
  }

  /**
   * Legt ein Konto mit E-Mail oder Benutzername an. Die Nutzung des Codes wird
   * in derselben Transaktion gezählt, damit "max. Nutzungen" auch bei
   * gleichzeitigen Anmeldungen hält.
   */
  async register(workspace: Workspace, dto: JoinRegisterDto) {
    // Bei SSO-Pflicht nur über einen SSO-Anbieter beitreten.
    validateSsoEnforcement(workspace);
    const email =
      dto.method === 'username'
        ? usernameToEmail(dto.username)
        : dto.email.trim();

    const existing =
      (await this.userRepo.findByEmail(email, workspace.id)) ||
      (dto.method === 'username' &&
        (await isUsernameTaken(this.db, workspace.id, dto.username)));
    if (existing) {
      throw new BadRequestException(
        dto.method === 'username'
          ? 'This username is already taken'
          : 'An account with this email already exists in this workspace',
      );
    }

    const user = await executeTx(this.db, async (trx) => {
      const joinCode = await this.consumeInTx(trx, workspace.id, dto.code);

      const created = await this.signupService.signup(
        { name: dto.name, email, password: dto.password },
        workspace.id,
        trx,
      );

      const role = joinCode.role;
      await trx
        .updateTable('users')
        .set({ role })
        .where('id', '=', created.id)
        .execute();
      created.role = role;
      await this.addToGroupsInTx(trx, workspace.id, created.id, joinCode.groupIds);
      return created;
    });

    if (workspace.enforceMfa) {
      // Der Login-Schritt fordert dann zur Einrichtung der 2FA auf.
      return { requiresLogin: true as const };
    }
    const authToken = await this.sessionService.createSessionAndToken(user);
    return { requiresLogin: false as const, authToken };
  }

  /**
   * Prüft den Code und zählt eine Nutzung (in der Transaktion des Aufrufers,
   * mit Zeilensperre). Gibt Rolle und Gruppen für das neue Konto zurück.
   */
  async consumeInTx(
    trx: KyselyTransaction,
    workspaceId: string,
    code: string,
  ): Promise<ConsumedJoinCode> {
    const row = await trx
      .selectFrom('lt4JoinCodes')
      .selectAll()
      .where('workspaceId', '=', workspaceId)
      .where('code', '=', normalizeJoinCode(code))
      .forUpdate()
      .executeTakeFirst();
    const problem = row ? this.problemOf(row) : 'This join link is invalid';
    if (problem) throw new BadRequestException(problem);

    await trx
      .updateTable('lt4JoinCodes')
      .set({ useCount: sql`use_count + 1` })
      .where('id', '=', row.id)
      .execute();
    return {
      // Rolle muss noch existieren; Owner nie über einen Link
      role:
        row.role !== UserRole.OWNER && findRole(workspaceId, row.role)
          ? row.role
          : UserRole.MEMBER,
      groupIds: row.groupIds ?? [],
    };
  }

  /**
   * Nimmt ein neues Konto in die Gruppen des Beitrittslinks auf. Inzwischen
   * gelöschte Gruppen werden still übersprungen.
   */
  async addToGroupsInTx(
    trx: KyselyTransaction,
    workspaceId: string,
    userId: string,
    groupIds: string[],
  ) {
    if (!groupIds?.length) return;
    const groups = await trx
      .selectFrom('groups')
      .select('id')
      .where('id', 'in', groupIds)
      .where('workspaceId', '=', workspaceId)
      .execute();
    if (!groups.length) return;
    await trx
      .insertInto('groupUsers')
      .values(groups.map((group) => ({ userId, groupId: group.id })))
      .onConflict((oc) => oc.columns(['userId', 'groupId']).doNothing())
      .execute();
    scheduleGroupRoleReload();
  }

  // -------------------------------------------- Admin: Passwort setzen

  async setMemberPassword(
    actor: User,
    workspace: Workspace,
    dto: SetMemberPasswordDto,
  ) {
    this.assertCanManage(actor, workspace);
    const target = await this.userRepo.findById(dto.userId, workspace.id);
    if (!target) throw new NotFoundException('User not found');
    if (!canActOnUser(actor, target)) {
      throw new ForbiddenException('You can only change passwords of members below your own role');
    }

    await assertPasswordPolicy(this.db, workspace.id, dto.password);
    await this.userRepo.updateUser(
      { password: await hashPassword(dto.password), hasGeneratedPassword: true },
      target.id,
      workspace.id,
    );
    // Alle Sitzungen beenden, damit das neue Passwort sofort gilt.
    await this.userSessionRepo.deleteByUserId(target.id, workspace.id);
    this.wsService.disconnectUser(target.id);

    this.auditService.log({
      event: AuditEvent.USER_PASSWORD_RESET,
      resourceType: AuditResource.USER,
      resourceId: target.id,
      metadata: { source: 'admin', resetBy: actor.id },
    });
    return { isUsernameAccount: isUsernameEmail(target.email) };
  }

  // ---------------------------------------------------------------- Intern

  /** Nur Gruppen dieses Arbeitsbereichs, ohne Doppelte, Reihenfolge bleibt. */
  private async validGroupIds(
    workspaceId: string,
    groupIds?: string[],
  ): Promise<string[]> {
    const wanted = [...new Set(groupIds ?? [])];
    if (!wanted.length) return [];
    const found = await this.groupNamesById(workspaceId, wanted);
    const missing = wanted.filter((id) => !found.has(id));
    if (missing.length) throw new BadRequestException('Group not found');
    return wanted;
  }

  private async groupNamesById(
    workspaceId: string,
    groupIds: string[],
  ): Promise<Map<string, string>> {
    const ids = [...new Set(groupIds)];
    if (!ids.length) return new Map();
    const rows = await this.db
      .selectFrom('groups')
      .select(['id', 'name'])
      .where('id', 'in', ids)
      .where('workspaceId', '=', workspaceId)
      .execute();
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  private findByCode(workspaceId: string, code: string) {
    return this.db
      .selectFrom('lt4JoinCodes')
      .selectAll()
      .where('workspaceId', '=', workspaceId)
      .where('code', '=', normalizeJoinCode(code))
      .executeTakeFirst() as Promise<JoinCodeRow | undefined>;
  }

  private problemOf(row: JoinCodeRow): string | null {
    if (row.revokedAt) return 'This join link is invalid';
    if (row.expiresAt && new Date(row.expiresAt) < new Date()) {
      return 'This join link has expired';
    }
    if (row.maxUses !== null && row.useCount >= row.maxUses) {
      return 'This join link has reached its maximum number of uses';
    }
    return null;
  }
}
