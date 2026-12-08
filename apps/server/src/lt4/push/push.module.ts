// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { Module } from '@nestjs/common';
import { PushController, PushAppController } from './push.controller';
import { PushService } from './push.service';

@Module({
  controllers: [PushController, PushAppController],
  providers: [PushService],
  exports: [PushService],
})
export class Lt4PushModule {}
