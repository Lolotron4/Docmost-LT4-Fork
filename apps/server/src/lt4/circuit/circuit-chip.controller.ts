// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { User } from '@docmost/db/types/entity.types';
import { CircuitChipService } from './circuit-chip.service';

class ChipIdDto {
  @IsUUID()
  id: string;
}

class CreateChipDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @IsObject()
  definition: Record<string, unknown>;
}

class UpdateChipDto extends ChipIdDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @IsOptional()
  @IsObject()
  definition?: Record<string, unknown>;
}

@UseGuards(JwtAuthGuard)
@Controller('circuit-chips')
export class CircuitChipController {
  constructor(private readonly service: CircuitChipService) {}

  @HttpCode(HttpStatus.OK)
  @Post('list')
  list(@AuthUser() user: User) {
    return this.service.list(user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('create')
  create(@Body() dto: CreateChipDto, @AuthUser() user: User) {
    return this.service.create(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('update')
  update(@Body() dto: UpdateChipDto, @AuthUser() user: User) {
    return this.service.update(dto, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('delete')
  remove(@Body() dto: ChipIdDto, @AuthUser() user: User) {
    return this.service.remove(dto.id, user);
  }
}
