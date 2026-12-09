// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Anmeldedaten im eigenen Profil: Benutzername und E-Mail sind beide
 * optional, mindestens eins muss bleiben.
 *  - Konto mit E-Mail: Benutzername in lt4_usernames setzen/ändern/entfernen.
 *  - Konto nur mit Benutzername: E-Mail hinzufügen (Benutzername wandert in
 *    lt4_usernames) oder wieder entfernen (zurück zu name@benutzer.invalid).
 */
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { UserRepo } from '@docmost/db/repos/user/user.repo';
import { User, Workspace } from '@docmost/db/types/entity.types';
import { executeTx } from '@docmost/db/utils';
import { comparePasswordHash } from '../../common/helpers';
import { validateSsoEnforcement } from '../../core/auth/auth.util';
import { AUDIT_SERVICE, IAuditService } from '../../integrations/audit/audit.service';
import { AuditEvent, AuditResource } from '../../common/events/audit-events';
import {
  isUsernameEmail,
  normalizeUsername,
  USERNAME_EMAIL_DOMAIN,
  USERNAME_PATTERN,
  usernameToEmail,
} from './username';
import { isUsernameTaken, usernameOf } from './username-store';
import { getAccountPolicy } from '../security/account-policy';

export type AccountLoginInfo = {
  email: string | null;
  username: string | null;
  /** Darf die E-Mail entfernt werden (Einstellungen > Sicherheit)? */
  canRemoveEmail?: boolean;
};

@Injectable()
export class AccountLoginService {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly userRepo: UserRepo,
    @Inject(AUDIT_SERVICE) private readonly auditService: IAuditService,
  ) {}

  async info(user: User): Promise<AccountLoginInfo> {
    const policy = await getAccountPolicy(this.db, user.workspaceId);
    return {
      email: isUsernameEmail(user.email) ? null : user.email,
      username: await usernameOf(this.db, user),
      canRemoveEmail: !policy.preventEmailRemoval,
    };
  }

  private validUsername(value: string): string {
    const name = normalizeUsername(value);
    if (!USERNAME_PATTERN.test(name)) {
      throw new BadRequestException(
        'Username: 3–32 characters, lowercase letters, digits, dot, dash or underscore',
      );
    }
    return name;
  }

  private async assertPassword(user: User, workspace: Workspace, password: string) {
    const full = await this.userRepo.findById(user.id, workspace.id, { includePassword: true });
    if (!password || !full?.password || !(await comparePasswordHash(password, full.password))) {
      throw new BadRequestException('Wrong password');
    }
  }

  private audit(user: User, before: AccountLoginInfo, after: AccountLoginInfo) {
    this.auditService.log({
      event: AuditEvent.USER_UPDATED,
      resourceType: AuditResource.USER,
      resourceId: user.id,
      changes: { before, after },
    });
  }

  /** Benutzername setzen, ändern oder (nur mit E-Mail) entfernen. */
  async setUsername(user: User, workspace: Workspace, value: string | null) {
    const before = await this.info(user);
    const usernameOnly = isUsernameEmail(user.email);

    if (!value) {
      if (usernameOnly) {
        throw new BadRequestException('Add an email address before removing your username');
      }
      await this.db.deleteFrom('lt4Usernames').where('userId', '=', user.id).execute();
    } else {
      const name = this.validUsername(value);
      if (await isUsernameTaken(this.db, workspace.id, name, user.id)) {
        throw new BadRequestException('This username is already taken');
      }
      if (usernameOnly) {
        await this.userRepo.updateUser({ email: usernameToEmail(name) }, user.id, workspace.id);
      } else {
        await this.db
          .insertInto('lt4Usernames')
          .values({ userId: user.id, workspaceId: workspace.id, username: name })
          .onConflict((oc) => oc.column('userId').doUpdateSet({ username: name }))
          .execute();
      }
    }

    const fresh = await this.userRepo.findById(user.id, workspace.id);
    const after = await this.info(fresh);
    this.audit(user, before, after);
    return after;
  }

  /** E-Mail hinzufügen/ändern oder (nur mit Benutzername) entfernen. Braucht das Passwort. */
  async setEmail(user: User, workspace: Workspace, value: string | null, password: string) {
    validateSsoEnforcement(workspace);
    await this.assertPassword(user, workspace, password);
    const before = await this.info(user);
    const usernameOnly = isUsernameEmail(user.email);

    if (!value) {
      if (usernameOnly) return before;
      if ((await getAccountPolicy(this.db, workspace.id)).preventEmailRemoval) {
        throw new BadRequestException('Removing the email address is disabled in this workspace');
      }
      const name = before.username;
      if (!name) {
        throw new BadRequestException('Set a username before removing your email address');
      }
      await executeTx(this.db, async (trx) => {
        await trx.deleteFrom('lt4Usernames').where('userId', '=', user.id).execute();
        await this.userRepo.updateUser({ email: usernameToEmail(name) }, user.id, workspace.id, trx);
      });
    } else {
      const email = value.trim().toLowerCase();
      if (email.endsWith(`@${USERNAME_EMAIL_DOMAIN}`) || email.endsWith('.invalid')) {
        throw new BadRequestException('Invalid email address');
      }
      const other = await this.userRepo.findByEmail(email, workspace.id);
      if (other && other.id !== user.id) {
        throw new BadRequestException('A user with this email already exists');
      }
      await executeTx(this.db, async (trx) => {
        if (usernameOnly) {
          // Benutzername bleibt als Zusatz erhalten, Anmeldung geht weiter mit beidem.
          await trx
            .insertInto('lt4Usernames')
            .values({
              userId: user.id,
              workspaceId: workspace.id,
              username: user.email.split('@')[0].toLowerCase(),
            })
            .onConflict((oc) => oc.column('userId').doNothing())
            .execute();
        }
        await this.userRepo.updateUser({ email }, user.id, workspace.id, trx);
      });
    }

    const fresh = await this.userRepo.findById(user.id, workspace.id);
    const after = await this.info(fresh);
    this.audit(user, before, after);
    return after;
  }
}
