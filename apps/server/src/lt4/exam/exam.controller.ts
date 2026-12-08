// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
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
import { ExamService } from './exam.service';

class PageRefDto {
  // Seiten-ID oder Slug-ID
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  pageId: string;
}

class SaveDto extends PageRefDto {
  @IsObject()
  settings: Record<string, unknown>;
}

class StartDto extends PageRefDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  startsAt?: string | null;
}

class ExtendDto extends PageRefDto {
  @IsInt()
  @Min(-600)
  @Max(600)
  minutes: number;
}

class ReleaseDto extends PageRefDto {
  @IsBoolean()
  released: boolean;
}

class ResetDto extends PageRefDto {
  @IsOptional()
  @IsBoolean()
  deleteAnswers?: boolean;
}

class PersonDto extends PageRefDto {
  @IsUUID()
  userId: string;

  @IsIn(['extra', 'reopen', 'submit'])
  action: 'extra' | 'reopen' | 'submit';

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(600)
  minutes?: number;
}

@UseGuards(JwtAuthGuard)
@Controller('exams')
export class ExamController {
  constructor(private readonly service: ExamService) {}

  @HttpCode(HttpStatus.OK)
  @Post('page-state')
  pageState(@Body() dto: PageRefDto, @AuthUser() user: User) {
    return this.service.pageState(dto.pageId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('my-active')
  myActive(@AuthUser() user: User) {
    return this.service.myActive(user);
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
  @Post('start')
  start(@Body() dto: StartDto, @AuthUser() user: User) {
    return this.service.start(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('unschedule')
  unschedule(@Body() dto: PageRefDto, @AuthUser() user: User) {
    return this.service.unschedule(dto.pageId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('extend')
  extend(@Body() dto: ExtendDto, @AuthUser() user: User) {
    return this.service.extend(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('end')
  end(@Body() dto: PageRefDto, @AuthUser() user: User) {
    return this.service.end(dto.pageId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('release')
  release(@Body() dto: ReleaseDto, @AuthUser() user: User) {
    return this.service.release(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('reset')
  reset(@Body() dto: ResetDto, @AuthUser() user: User) {
    return this.service.reset(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('delete')
  remove(@Body() dto: PageRefDto, @AuthUser() user: User) {
    return this.service.remove(dto.pageId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('submit')
  submit(@Body() dto: PageRefDto, @AuthUser() user: User) {
    return this.service.submit(dto.pageId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('overview')
  overview(@Body() dto: PageRefDto, @AuthUser() user: User) {
    return this.service.overview(dto.pageId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('person')
  person(@Body() dto: PersonDto, @AuthUser() user: User) {
    return this.service.person(dto, user);
  }
}
