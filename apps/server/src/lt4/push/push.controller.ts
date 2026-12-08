// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { User } from '@docmost/db/types/entity.types';
import { PushService } from './push.service';

class SubscribeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  endpoint: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  p256dh: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  auth: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;
}

class EndpointDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  endpoint: string;
}

class InfoDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  endpoint?: string;
}

class DeviceIdDto {
  @IsUUID()
  id: string;
}

class SettingsDto {
  @IsObject()
  settings: Record<string, unknown>;
}

class PairDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  code: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;
}

@UseGuards(JwtAuthGuard)
@Controller('lt4-push')
export class PushController {
  constructor(private readonly service: PushService) {}

  @HttpCode(HttpStatus.OK)
  @Post('info')
  info(@Body() dto: InfoDto, @AuthUser() user: User) {
    return this.service.info(user, dto.endpoint);
  }

  @HttpCode(HttpStatus.OK)
  @Post('settings')
  settings(@Body() dto: SettingsDto, @AuthUser() user: User) {
    return this.service.saveSettings(user, dto.settings);
  }

  @HttpCode(HttpStatus.OK)
  @Post('subscribe')
  subscribe(@Body() dto: SubscribeDto, @AuthUser() user: User) {
    return this.service.subscribeWeb(user, dto);
  }

  @HttpCode(HttpStatus.OK)
  @Post('unsubscribe')
  unsubscribe(@Body() dto: EndpointDto, @AuthUser() user: User) {
    return this.service.unsubscribeWeb(user, dto.endpoint);
  }

  @HttpCode(HttpStatus.OK)
  @Post('devices/remove')
  remove(@Body() dto: DeviceIdDto, @AuthUser() user: User) {
    return this.service.removeDevice(user, dto.id);
  }

  @HttpCode(HttpStatus.OK)
  @Post('test')
  test(@AuthUser() user: User) {
    return this.service.sendTest(user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('pair-code')
  pairCode(@AuthUser() user: User) {
    return this.service.createPairCode(user);
  }
}

/** Für die LT4-Docs Client-App: ohne Login, nur mit Kopplungscode bzw. Gerätetoken. */
@Controller('lt4-push/app')
export class PushAppController {
  constructor(private readonly service: PushService) {}

  private static token(header?: string): string {
    const m = /^Bearer\s+(\S+)$/i.exec(header || '');
    return m ? m[1] : '';
  }

  @HttpCode(HttpStatus.OK)
  @Post('pair')
  pair(@Body() dto: PairDto) {
    return this.service.pairApp(dto.code, dto.label);
  }

  @HttpCode(HttpStatus.OK)
  @Post('poll')
  poll(@Headers('authorization') authorization?: string) {
    return this.service.pollApp(PushAppController.token(authorization));
  }

  @HttpCode(HttpStatus.OK)
  @Post('unpair')
  unpair(@Headers('authorization') authorization?: string) {
    return this.service.unpairApp(PushAppController.token(authorization));
  }
}
