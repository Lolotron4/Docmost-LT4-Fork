// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  PayloadTooLargeException,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FastifyReply, FastifyRequest } from 'fastify';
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
import { validate as isValidUUID } from 'uuid';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUser } from '../../common/decorators/auth-user.decorator';
import { FileInterceptor } from '../../common/interceptors/file.interceptor';
import { User } from '@docmost/db/types/entity.types';
import { VOICE_MAX_BYTES, VOICE_MAX_FEEDBACK_LENGTH } from '@docmost/editor-ext';
import { VoiceService } from './voice.service';

class PageIdDto {
  @IsUUID()
  pageId: string;
}

class BlockRefDto extends PageIdDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  voiceId: string;
}

class ScopeDto extends BlockRefDto {
  @IsOptional()
  @IsIn(['person', 'group'])
  scope?: 'person' | 'group';

  @IsOptional()
  @IsUUID()
  groupId?: string | null;
}

class ScopeKeyDto extends BlockRefDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  scopeKey: string;
}

class AudioQueryDto extends ScopeKeyDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  v?: string;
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
  @MaxLength(VOICE_MAX_FEEDBACK_LENGTH)
  feedback?: string | null;

  @IsOptional()
  @IsBoolean()
  notify?: boolean;
}

@UseGuards(JwtAuthGuard)
@Controller('voice')
export class VoiceController {
  private readonly logger = new Logger(VoiceController.name);

  constructor(private readonly service: VoiceService) {}

  @HttpCode(HttpStatus.OK)
  @Post('mine')
  mine(@Body() dto: PageIdDto, @AuthUser() user: User) {
    return this.service.mine(dto.pageId, user);
  }

  /** multipart/form-data: pageId, voiceId, scope, groupId?, durationMs, file */
  @HttpCode(HttpStatus.OK)
  @Post('upload')
  @UseInterceptors(FileInterceptor)
  async upload(@Req() req: any, @AuthUser() user: User) {
    let file: any = null;
    try {
      file = await req.file({ limits: { fileSize: VOICE_MAX_BYTES, fields: 6, files: 1 } });
    } catch (err: any) {
      if (err?.statusCode === 413) throw new PayloadTooLargeException('Recording too large');
      this.logger.warn(err?.message);
    }
    if (!file) throw new BadRequestException('No recording');
    const field = (name: string) => {
      const v = file.fields?.[name]?.value;
      return typeof v === 'string' ? v : undefined;
    };
    const pageId = field('pageId');
    const voiceId = field('voiceId');
    const scope = field('scope') === 'group' ? 'group' : 'person';
    const groupId = field('groupId') || null;
    if (!pageId || !isValidUUID(pageId)) throw new BadRequestException('Invalid pageId');
    if (!voiceId || voiceId.length > 64) throw new BadRequestException('Invalid voiceId');
    if (groupId && !isValidUUID(groupId)) throw new BadRequestException('Invalid groupId');

    let data: Buffer;
    try {
      data = await file.toBuffer();
    } catch (err: any) {
      if (err?.statusCode === 413 || file.file?.truncated) {
        throw new PayloadTooLargeException('Recording too large');
      }
      throw new BadRequestException('Upload failed');
    }
    if (file.file?.truncated) throw new PayloadTooLargeException('Recording too large');

    return this.service.upload(
      {
        pageId,
        voiceId,
        scope,
        groupId,
        durationMs: Number(field('durationMs')) || 0,
        mimeType: file.mimetype,
        data,
      },
      user,
    );
  }

  @HttpCode(HttpStatus.OK)
  @Post('submit')
  submit(@Body() dto: ScopeDto, @AuthUser() user: User) {
    return this.service.submit({ ...dto, scope: dto.scope || 'person' }, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('withdraw')
  withdraw(@Body() dto: ScopeDto, @AuthUser() user: User) {
    return this.service.withdraw({ ...dto, scope: dto.scope || 'person' }, user);
  }

  @HttpCode(HttpStatus.OK)
  @Post('discard')
  discard(@Body() dto: ScopeDto, @AuthUser() user: User) {
    return this.service.discard({ ...dto, scope: dto.scope || 'person' }, user);
  }

  /** Audiodatei (mit Range-Unterstützung, damit Safari/Spulen funktionieren). */
  @Get('audio')
  async audio(
    @Query() dto: AudioQueryDto,
    @AuthUser() user: User,
    @Req() req: FastifyRequest,
    @Res() res: FastifyReply,
  ) {
    const info = await this.service.audio(dto, user);
    const buffer = await this.service.readFile(info.filePath);
    const size = buffer.length;
    res.header('Accept-Ranges', 'bytes');
    res.header('Cache-Control', 'private, max-age=600');
    res.header('Content-Security-Policy', "default-src 'none'");
    res.header('X-Content-Type-Options', 'nosniff');
    res.header('Content-Type', info.mimeType);
    const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/);
    if (range && size) {
      let start = range[1] ? parseInt(range[1], 10) : NaN;
      let end = range[2] ? parseInt(range[2], 10) : size - 1;
      if (Number.isNaN(start)) {
        // "bytes=-500" = die letzten 500 Bytes
        start = Math.max(size - end, 0);
        end = size - 1;
      }
      end = Math.min(end, size - 1);
      if (start >= size || start > end) {
        res.status(416);
        res.header('Content-Range', `bytes */${size}`);
        return res.send();
      }
      res.status(206);
      res.header('Content-Range', `bytes ${start}-${end}/${size}`);
      res.header('Content-Length', end - start + 1);
      return res.send(buffer.subarray(start, end + 1));
    }
    res.header('Content-Length', size);
    return res.send(buffer);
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
    return this.service.results(dto.pageId, dto.voiceId, user);
  }
}
