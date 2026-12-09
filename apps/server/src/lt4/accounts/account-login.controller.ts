// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Profil > Anmeldung: eigener Benutzername und eigene E-Mail (beide optional).
import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MaxLength, ValidateIf, IsEmail } from 'class-validator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { AuthWorkspace } from '../../common/decorators/auth-workspace.decorator';
import { User, Workspace } from '@docmost/db/types/entity.types';
import { AccountLoginService } from './account-login.service';

class SetUsernameDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  username?: string | null;
}

class SetEmailDto {
  @IsOptional()
  @ValidateIf((o) => !!o.email)
  @IsEmail()
  @MaxLength(320)
  email?: string | null;

  @IsString()
  @MaxLength(200)
  password: string;
}

@UseGuards(JwtAuthGuard)
@Controller('account-login')
export class AccountLoginController {
  constructor(private readonly service: AccountLoginService) {}

  @HttpCode(HttpStatus.OK)
  @Post('info')
  info(@AuthUser() user: User) {
    return this.service.info(user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('username')
  setUsername(@AuthUser() user: User, @AuthWorkspace() workspace: Workspace, @Body() dto: SetUsernameDto) {
    return this.service.setUsername(user, workspace, dto.username?.trim() || null);
  }

  @HttpCode(HttpStatus.OK)
  @Post('email')
  setEmail(@AuthUser() user: User, @AuthWorkspace() workspace: Workspace, @Body() dto: SetEmailDto) {
    return this.service.setEmail(user, workspace, dto.email?.trim() || null, dto.password);
  }
}
