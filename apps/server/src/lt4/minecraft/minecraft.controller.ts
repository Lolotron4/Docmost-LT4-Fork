// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { Body, Controller, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { FastifyRequest } from 'fastify';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { AuthWorkspace } from '../../common/decorators/auth-workspace.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { User, Workspace } from '@docmost/db/types/entity.types';
import { MinecraftService } from './minecraft.service';

class StatusDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(260)
  host: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(65535)
  port?: number;

  @IsOptional()
  @IsIn(['java', 'bedrock'])
  edition?: string;

  @IsOptional()
  @IsBoolean()
  force?: boolean;
}

class ShareStatusDto {
  @IsUUID()
  pageId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  blockId: string;
}

@UseGuards(JwtAuthGuard)
@Controller('minecraft')
export class MinecraftController {
  constructor(private readonly service: MinecraftService) {}

  @HttpCode(HttpStatus.OK)
  @Post('status')
  status(@Body() dto: StatusDto, @AuthUser() user: User) {
    return this.service.status(dto, `u:${user.id}`);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('share-status')
  shareStatus(
    @Body() dto: ShareStatusDto,
    @AuthWorkspace() workspace: Workspace,
    @Req() req: FastifyRequest,
  ) {
    return this.service.shareStatus(dto, workspace.id, req);
  }
}
