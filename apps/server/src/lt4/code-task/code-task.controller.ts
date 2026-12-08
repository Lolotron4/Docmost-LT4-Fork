// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsObject,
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
import { CODE_TASK_MAX_CODE_LENGTH, CODE_TASK_MAX_FEEDBACK_LENGTH } from '@docmost/editor-ext';
import { CodeTaskService } from './code-task.service';

class PageIdDto {
  @IsUUID()
  pageId: string;
}

class BlockRefDto extends PageIdDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  codeId: string;
}

class SealDto extends PageIdDto {
  @IsObject()
  secret: any;
}

class UnsealDto extends BlockRefDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2_000_000)
  sealed: string;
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
  @MaxLength(CODE_TASK_MAX_CODE_LENGTH)
  code: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  language?: string;

  @IsOptional()
  @IsArray()
  selfResults?: any[];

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
  @IsIn(['check', 'grade', 'return', 'reopen', 'comment'])
  action: 'check' | 'grade' | 'return' | 'reopen' | 'comment';

  @IsOptional()
  @IsString()
  @MaxLength(CODE_TASK_MAX_CODE_LENGTH)
  code?: string;

  @IsOptional()
  @IsArray()
  results?: any[];

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10000)
  points?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(CODE_TASK_MAX_FEEDBACK_LENGTH)
  feedback?: string | null;

  @IsOptional()
  @IsBoolean()
  notify?: boolean;
}

@UseGuards(JwtAuthGuard)
@Controller('code-task')
export class CodeTaskController {
  constructor(private readonly service: CodeTaskService) {}

  @HttpCode(HttpStatus.OK)
  @Post('seal')
  seal(@Body() dto: SealDto, @AuthUser() user: User) {
    return this.service.seal(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('unseal')
  unseal(@Body() dto: UnsealDto, @AuthUser() user: User) {
    return this.service.unseal(dto, user);
  }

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
    return this.service.results(dto.pageId, dto.codeId, user);
  }
}
