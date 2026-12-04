// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { IsArray, IsOptional, IsUUID } from 'class-validator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { User } from '@docmost/db/types/entity.types';
import { GradesService } from './grades.service';

class SpaceIdDto {
  @IsUUID()
  spaceId: string;
}

class ScaleDto extends SpaceIdDto {
  /** null = Standard-Notenschlüssel */
  @IsOptional()
  @IsArray()
  scale?: { label: string; min: number }[] | null;
}

@UseGuards(JwtAuthGuard)
@Controller('grades')
export class GradesController {
  constructor(private readonly service: GradesService) {}

  @HttpCode(HttpStatus.OK)
  @Post('spaces')
  spaces(@AuthUser() user: User) {
    return this.service.spaces(user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('overview')
  overview(@Body() dto: SpaceIdDto, @AuthUser() user: User) {
    return this.service.overview(dto.spaceId, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('scale')
  scale(@Body() dto: ScaleDto, @AuthUser() user: User) {
    return this.service.saveScale(dto.spaceId, dto.scale ?? null, user);
  }
}
