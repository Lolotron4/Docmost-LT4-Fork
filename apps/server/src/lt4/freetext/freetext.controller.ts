// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { User } from '@docmost/db/types/entity.types';
import { FREETEXT_MAX_ANSWER_LENGTH, FREETEXT_MAX_FEEDBACK_LENGTH } from '@docmost/editor-ext';
import { FreetextService } from './freetext.service';

class PageIdDto {
  @IsUUID()
  pageId: string;
}

class BlockRefDto extends PageIdDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  freetextId: string;
}

class ScopeDto extends BlockRefDto {
  @IsOptional()
  @IsIn(['person', 'group'])
  scope?: 'person' | 'group';

  @IsOptional()
  @IsUUID()
  groupId?: string | null;
}

class SaveDto extends ScopeDto {
  @IsString()
  @MaxLength(FREETEXT_MAX_ANSWER_LENGTH)
  answer: string;

  @IsOptional()
  @IsBoolean()
  submit?: boolean;
}

class ScopeKeyDto extends BlockRefDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  scopeKey: string;
}

class GradeDto extends ScopeKeyDto {
  @IsIn(['grade', 'return', 'reopen', 'comment'])
  action: 'grade' | 'return' | 'reopen' | 'comment';

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000)
  points?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(FREETEXT_MAX_FEEDBACK_LENGTH)
  feedback?: string | null;

  @IsOptional()
  @IsBoolean()
  notify?: boolean;
}

@UseGuards(JwtAuthGuard)
@Controller('freetext')
export class FreetextController {
  constructor(private readonly service: FreetextService) {}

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
  @Post('withdraw')
  withdraw(@Body() dto: ScopeDto, @AuthUser() user: User) {
    return this.service.withdraw({ ...dto, scope: dto.scope || 'person' }, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('grade')
  grade(@Body() dto: GradeDto, @AuthUser() user: User) {
    return this.service.grade(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('reset')
  reset(@Body() dto: ScopeKeyDto, @AuthUser() user: User) {
    return this.service.reset(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('results')
  results(@Body() dto: BlockRefDto, @AuthUser() user: User) {
    return this.service.results(dto.pageId, dto.freetextId, user);
  }
}
