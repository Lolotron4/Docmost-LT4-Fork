// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { hasPermission } from '../roles/role-store';
import { Body, Controller, ForbiddenException, HttpCode, HttpStatus, Inject, Post, Req, UseGuards } from '@nestjs/common';
import { IsBoolean, IsInt, Max, Min } from 'class-validator';
import { InjectKysely } from 'nestjs-kysely';
import { sql } from 'kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { User } from '@docmost/db/types/entity.types';
import { AUDIT_SERVICE, IAuditService } from '../../integrations/audit/audit.service';
import { AuditEvent, AuditResource } from '../../common/events/audit-events';
import { getPasswordPolicy, normalizePolicy } from './password-policy';
import { getAccountPolicy, normalizeAccountPolicy } from './account-policy';

class AccountPolicyDto {
  @IsBoolean()
  preventEmailRemoval: boolean;
}

class PasswordPolicyDto {
  @IsInt()
  @Min(8)
  @Max(64)
  minLength: number;

  @IsBoolean()
  requireNumber: boolean;

  @IsBoolean()
  requireMixedCase: boolean;

  @IsBoolean()
  requireSymbol: boolean;
}

@Controller('security-settings')
export class SecuritySettingsController {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    @Inject(AUDIT_SERVICE) private readonly auditService: IAuditService,
  ) {}

  /** Öffentlich, damit Registrierungs- und Passwortformulare die Regeln anzeigen können. */
  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('password-policy')
  async publicPolicy(@Req() req: any) {
    const workspaceId = req.raw?.workspaceId;
    if (!workspaceId) return normalizePolicy(null);
    return getPasswordPolicy(this.db, workspaceId);
  }

  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post('password-policy/update')
  async update(@Body() dto: PasswordPolicyDto, @AuthUser() user: User) {
    if (!hasPermission(user, 'settings')) throw new ForbiddenException();
    const before = await getPasswordPolicy(this.db, user.workspaceId);
    const policy = normalizePolicy(dto);
    await this.db
      .updateTable('workspaces')
      .set({
        settings: sql`jsonb_set(coalesce(settings, '{}'::jsonb), '{security}', coalesce(settings->'security', '{}'::jsonb) || jsonb_build_object('passwordPolicy', ${JSON.stringify(policy)}::text::jsonb))`,
      })
      .where('id', '=', user.workspaceId)
      .execute();
    this.auditService.log({
      event: AuditEvent.WORKSPACE_UPDATED,
      resourceType: AuditResource.WORKSPACE,
      resourceId: user.workspaceId,
      changes: { before: { passwordPolicy: before }, after: { passwordPolicy: policy } },
    });
    return policy;
  }

  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post('account-policy')
  async accountPolicy(@AuthUser() user: User) {
    return getAccountPolicy(this.db, user.workspaceId);
  }

  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Post('account-policy/update')
  async updateAccountPolicy(@Body() dto: AccountPolicyDto, @AuthUser() user: User) {
    if (!hasPermission(user, 'settings')) throw new ForbiddenException();
    const before = await getAccountPolicy(this.db, user.workspaceId);
    const policy = normalizeAccountPolicy(dto);
    await this.db
      .updateTable('workspaces')
      .set({
        settings: sql`jsonb_set(coalesce(settings, '{}'::jsonb), '{security}', coalesce(settings->'security', '{}'::jsonb) || jsonb_build_object('accountPolicy', ${JSON.stringify(policy)}::text::jsonb))`,
      })
      .where('id', '=', user.workspaceId)
      .execute();
    this.auditService.log({
      event: AuditEvent.WORKSPACE_UPDATED,
      resourceType: AuditResource.WORKSPACE,
      resourceId: user.workspaceId,
      changes: { before: { accountPolicy: before }, after: { accountPolicy: policy } },
    });
    return policy;
  }
}
