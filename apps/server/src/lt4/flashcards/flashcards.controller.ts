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
import { FlashcardsService } from './flashcards.service';

class PageIdDto {
  @IsUUID()
  pageId: string;
}

class DeckRefDto extends PageIdDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  deckId: string;
}

class SaveDto extends DeckRefDto {
  // Inhalt wird im Service geprüft (normalizeFlashcardProgress)
  @IsObject()
  progress: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  sessionDone?: boolean;
}

class ResetDto extends DeckRefDto {
  @IsOptional()
  @IsUUID()
  userId?: string | null;
}

@UseGuards(JwtAuthGuard)
@Controller('flashcards')
export class FlashcardsController {
  constructor(private readonly service: FlashcardsService) {}

  @HttpCode(HttpStatus.OK)
  @Post('mine')
  mine(@Body() dto: PageIdDto, @AuthUser() user: User) {
    return this.service.mine(dto.pageId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('save')
  save(@Body() dto: SaveDto, @AuthUser() user: User) {
    return this.service.save(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('reset')
  reset(@Body() dto: ResetDto, @AuthUser() user: User) {
    return this.service.reset(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('results')
  results(@Body() dto: DeckRefDto, @AuthUser() user: User) {
    return this.service.results(dto.pageId, dto.deckId, user);
  }
}
