// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  IsBoolean,
  IsIn,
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
import { PEER_MAX_TEXT_LENGTH } from '@docmost/editor-ext';
import { PeerReviewService } from './peer-review.service';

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

class ReviewRefDto extends PageIdDto {
  @IsUUID()
  reviewId: string;
}

class SaveDto extends ReviewRefDto {
  @IsOptional()
  @IsObject()
  ratings?: Record<string, number>;

  @IsOptional()
  @IsString()
  @MaxLength(PEER_MAX_TEXT_LENGTH)
  praise?: string;

  @IsOptional()
  @IsString()
  @MaxLength(PEER_MAX_TEXT_LENGTH)
  tip?: string;

  @IsOptional()
  @IsBoolean()
  submit?: boolean;
}

class DistributeDto extends BlockRefDto {
  @IsOptional()
  @IsBoolean()
  reset?: boolean;
}

class AssignDto extends BlockRefDto {
  @IsString()
  @MaxLength(64)
  reviewerKey: string;

  @IsString()
  @MaxLength(64)
  targetKey: string;
}

class ModerateDto extends ReviewRefDto {
  @IsIn(['hide', 'show', 'reopen', 'delete'])
  action: 'hide' | 'show' | 'reopen' | 'delete';
}

class ReleaseDto extends BlockRefDto {
  @IsBoolean()
  released: boolean;
}

@UseGuards(JwtAuthGuard)
@Controller('peer-review')
export class PeerReviewController {
  constructor(private readonly service: PeerReviewService) {}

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
  @Post('overview')
  overview(@Body() dto: BlockRefDto, @AuthUser() user: User) {
    return this.service.overview(dto.pageId, dto.freetextId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('distribute')
  distribute(@Body() dto: DistributeDto, @AuthUser() user: User) {
    return this.service.distribute(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('assign')
  assign(@Body() dto: AssignDto, @AuthUser() user: User) {
    return this.service.assign(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('moderate')
  moderate(@Body() dto: ModerateDto, @AuthUser() user: User) {
    return this.service.moderate(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('release')
  release(@Body() dto: ReleaseDto, @AuthUser() user: User) {
    return this.service.release(dto, user);
  }
}
