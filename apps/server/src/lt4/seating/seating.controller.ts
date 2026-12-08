// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { User } from '@docmost/db/types/entity.types';
import { SeatingService } from './seating.service';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

class SeatingRefDto {
  @IsUUID()
  pageId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  seatingId: string;
}

class StateDto extends SeatingRefDto {
  @Matches(DATE)
  date: string;
}

class MarkDto extends StateDto {
  @IsArray()
  entries: unknown[];
}

class SummaryDto extends SeatingRefDto {
  @IsOptional()
  @Matches(DATE)
  from?: string;

  @IsOptional()
  @Matches(DATE)
  to?: string;
}

class GroupMembersDto {
  @IsUUID()
  pageId: string;

  @IsUUID()
  groupId: string;
}

@UseGuards(JwtAuthGuard)
@Controller('seating')
export class SeatingController {
  constructor(private readonly service: SeatingService) {}

  @HttpCode(HttpStatus.OK)
  @Post('state')
  state(@Body() dto: StateDto, @AuthUser() user: User) {
    return this.service.state(dto.pageId, dto.seatingId, dto.date, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('mark')
  mark(@Body() dto: MarkDto, @AuthUser() user: User) {
    return this.service.mark(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('summary')
  summary(@Body() dto: SummaryDto, @AuthUser() user: User) {
    return this.service.summary(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('reset')
  reset(@Body() dto: SeatingRefDto, @AuthUser() user: User) {
    return this.service.reset(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('group-members')
  groupMembers(@Body() dto: GroupMembersDto, @AuthUser() user: User) {
    return this.service.groupMembers(dto, user);
  }
}
