// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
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
import { PollService } from './poll.service';

class PageIdDto {
  @IsUUID()
  pageId: string;
}

class PollRefDto extends PageIdDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  pollId: string;
}

class VoteDto extends PollRefDto {
  @IsObject()
  choices: Record<string, unknown>;
}

class ClosedDto extends PollRefDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  question?: string;
}

@UseGuards(JwtAuthGuard)
@Controller('polls')
export class PollController {
  constructor(private readonly service: PollService) {}

  @HttpCode(HttpStatus.OK)
  @Post('state')
  state(@Body() dto: PageIdDto, @AuthUser() user: User) {
    return this.service.state(dto.pageId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('vote')
  vote(@Body() dto: VoteDto, @AuthUser() user: User) {
    return this.service.vote(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('retract')
  retract(@Body() dto: PollRefDto, @AuthUser() user: User) {
    return this.service.retract(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('reset')
  reset(@Body() dto: PollRefDto, @AuthUser() user: User) {
    return this.service.reset(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('closed')
  closed(@Body() dto: ClosedDto, @AuthUser() user: User) {
    return this.service.closed(dto, user);
  }
}
