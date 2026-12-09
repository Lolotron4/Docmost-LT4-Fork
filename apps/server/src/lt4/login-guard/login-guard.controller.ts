// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Einstellungen > Sicherheit > Anmeldeschutz: Pause, IP-Register, Freigeben.
import { BadRequestException, Body, Controller, ForbiddenException, HttpCode, HttpStatus, Inject, Post, UseGuards } from '@nestjs/common';
import { IsInt, IsString, MaxLength, Max, Min } from 'class-validator';
import { isIP } from 'node:net';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { User } from '@docmost/db/types/entity.types';
import { AUDIT_SERVICE, IAuditService } from '../../integrations/audit/audit.service';
import { AuditEvent, AuditResource } from '../../common/events/audit-events';
import { hasPermission } from '../roles/role-store';
import { LoginGuardService, MAX_PAUSE_MINUTES } from './login-guard.service';

class PauseDto {
  @IsInt()
  @Min(1)
  @Max(MAX_PAUSE_MINUTES)
  minutes: number;
}

class IpDto {
  @IsString()
  @MaxLength(64)
  ip: string;
}

class AccountDto {
  @IsString()
  @MaxLength(320)
  identifier: string;
}

@UseGuards(JwtAuthGuard)
@Controller('login-guard')
export class LoginGuardController {
  constructor(
    private readonly loginGuard: LoginGuardService,
    @Inject(AUDIT_SERVICE) private readonly auditService: IAuditService,
  ) {}

  private assertAllowed(user: User) {
    if (!hasPermission(user, 'settings')) throw new ForbiddenException();
  }

  private audit(user: User, change: Record<string, unknown>) {
    this.auditService.log({
      event: AuditEvent.WORKSPACE_UPDATED,
      resourceType: AuditResource.WORKSPACE,
      resourceId: user.workspaceId,
      changes: { after: { loginGuard: change } },
    });
  }

  @HttpCode(HttpStatus.OK)
  @Post('status')
  status(@AuthUser() user: User) {
    this.assertAllowed(user);
    return this.loginGuard.status(user.workspaceId);
  }

  @HttpCode(HttpStatus.OK)
  @Post('pause')
  async pause(@AuthUser() user: User, @Body() dto: PauseDto) {
    this.assertAllowed(user);
    const until = await this.loginGuard.pause(dto.minutes);
    this.audit(user, { paused: true, minutes: dto.minutes });
    return { pausedUntil: new Date(until).toISOString() };
  }

  @HttpCode(HttpStatus.OK)
  @Post('resume')
  async resume(@AuthUser() user: User) {
    this.assertAllowed(user);
    await this.loginGuard.resume();
    this.audit(user, { paused: false });
    return { ok: true };
  }

  @HttpCode(HttpStatus.OK)
  @Post('reset-ip')
  async resetIp(@AuthUser() user: User, @Body() dto: IpDto) {
    this.assertAllowed(user);
    const ip = dto.ip.trim();
    if (!isIP(ip)) throw new BadRequestException('Invalid IP address');
    const removed = await this.loginGuard.resetIp(ip);
    this.audit(user, { resetIp: ip });
    return { removed };
  }

  @HttpCode(HttpStatus.OK)
  @Post('reset-all-ips')
  async resetAll(@AuthUser() user: User) {
    this.assertAllowed(user);
    const removed = await this.loginGuard.resetAllIps();
    this.audit(user, { resetAllIps: true });
    return { removed };
  }

  @HttpCode(HttpStatus.OK)
  @Post('unlock-account')
  async unlock(@AuthUser() user: User, @Body() dto: AccountDto) {
    this.assertAllowed(user);
    await this.loginGuard.unlockAccount(user.workspaceId, dto.identifier);
    this.audit(user, { unlockAccount: dto.identifier });
    return { ok: true };
  }

  @HttpCode(HttpStatus.OK)
  @Post('unlock-all-accounts')
  async unlockAll(@AuthUser() user: User) {
    this.assertAllowed(user);
    const removed = await this.loginGuard.unlockAllAccounts(user.workspaceId);
    this.audit(user, { unlockAllAccounts: true });
    return { removed };
  }
}
