// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { User } from '@docmost/db/types/entity.types';
import { ClozeService } from './cloze.service';

class PageIdDto {
  @IsUUID()
  pageId: string;
}

class ClozeRefDto extends PageIdDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  clozeId: string;
}

class ScopeDto extends ClozeRefDto {
  @IsOptional()
  @IsIn(['person', 'group', 'all'])
  scope?: 'person' | 'group' | 'all';

  @IsOptional()
  @IsUUID()
  groupId?: string | null;
}

class SaveDto extends ScopeDto {
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  answers: string[];

  @IsOptional()
  @IsBoolean()
  checked?: boolean;
}

class ResetDto extends ScopeDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  scopeKey?: string | null;
}

@UseGuards(JwtAuthGuard)
@Controller('cloze')
export class ClozeController {
  constructor(private readonly service: ClozeService) {}

  @HttpCode(HttpStatus.OK)
  @Post('mine')
  mine(@Body() dto: PageIdDto, @AuthUser() user: User) {
    return this.service.mine(dto.pageId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('save')
  save(@Body() dto: SaveDto, @AuthUser() user: User) {
    return this.service.save({ ...dto, scope: dto.scope || 'person' }, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('reset')
  reset(@Body() dto: ResetDto, @AuthUser() user: User) {
    return this.service.reset(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('groups')
  groups(@AuthUser() user: User) {
    return this.service.groups(user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('results')
  results(@Body() dto: ClozeRefDto, @AuthUser() user: User) {
    return this.service.results(dto.pageId, dto.clozeId, user);
  }
}
