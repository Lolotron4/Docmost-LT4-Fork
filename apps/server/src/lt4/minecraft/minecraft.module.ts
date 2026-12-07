// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { Module } from '@nestjs/common';
import { ShareModule } from '../../core/share/share.module';
import { Lt4ShareGuardModule } from '../share-guard/share-guard.module';
import { MinecraftController } from './minecraft.controller';
import { MinecraftService } from './minecraft.service';

@Module({
  imports: [ShareModule, Lt4ShareGuardModule],
  controllers: [MinecraftController],
  providers: [MinecraftService],
})
export class Lt4MinecraftModule {}
