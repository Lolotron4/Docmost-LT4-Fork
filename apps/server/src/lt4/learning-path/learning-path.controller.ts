// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  IsBoolean,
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
import { LearningPathService } from './learning-path.service';

class PageRefDto {
  // Seiten-ID oder Slug-ID (die Seitenansicht kennt manchmal nur die Slug-ID)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  pageId: string;
}

class SpaceIdDto {
  @IsUUID()
  spaceId: string;
}

class SaveDto {
  @IsUUID()
  pageId: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsObject()
  settings: Record<string, unknown>;
}

class DoneDto {
  @IsUUID()
  pageId: string;

  @IsBoolean()
  done: boolean;
}

class PathIdDto {
  @IsUUID()
  pathId: string;
}

class UnlockDto extends PathIdDto {
  @IsUUID()
  pageId: string;

  @IsUUID()
  userId: string;

  @IsBoolean()
  unlocked: boolean;
}

class ResetDto extends PathIdDto {
  @IsOptional()
  @IsUUID()
  userId?: string;
}

@UseGuards(JwtAuthGuard)
@Controller('learning-paths')
export class LearningPathController {
  constructor(private readonly service: LearningPathService) {}

  @HttpCode(HttpStatus.OK)
  @Post('page-state')
  pageState(@Body() dto: PageRefDto, @AuthUser() user: User) {
    return this.service.pageState(dto.pageId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('space-state')
  spaceState(@Body() dto: SpaceIdDto, @AuthUser() user: User) {
    return this.service.spaceState(dto.spaceId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('config')
  config(@Body() dto: PageRefDto, @AuthUser() user: User) {
    return this.service.config(dto.pageId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('save')
  save(@Body() dto: SaveDto, @AuthUser() user: User) {
    return this.service.save(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('delete')
  remove(@Body() dto: PageRefDto, @AuthUser() user: User) {
    return this.service.remove(dto.pageId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('done')
  done(@Body() dto: DoneDto, @AuthUser() user: User) {
    return this.service.setDone(dto.pageId, dto.done, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('progress')
  progress(@Body() dto: PathIdDto, @AuthUser() user: User) {
    return this.service.progress(dto.pathId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('unlock')
  unlock(@Body() dto: UnlockDto, @AuthUser() user: User) {
    return this.service.setUnlock(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('reset')
  reset(@Body() dto: ResetDto, @AuthUser() user: User) {
    return this.service.reset(dto, user);
  }
}
