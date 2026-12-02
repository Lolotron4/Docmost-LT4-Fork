// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { EnvironmentService } from '../../integrations/environment/environment.service';
import { LOCAL_STORAGE_PATH } from '../../common/helpers';

/**
 * Prüft beim Start, ob der lokale Dateispeicher beschreibbar ist.
 * Typischer Fall: Der Host-Ordner hinter dem Bind-Mount wurde von Docker als root
 * angelegt, die App läuft aber als "node" (UID 1000). Dann scheitert jeder Upload
 * mit "Error uploading file to drive", ohne dass der Grund sichtbar ist.
 */
@Injectable()
export class StorageCheckService implements OnApplicationBootstrap {
  private readonly logger = new Logger('LT4 Speicherprüfung');

  constructor(private readonly environmentService: EnvironmentService) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.environmentService.getStorageDriver().toLowerCase() !== 'local') {
      return;
    }
    const probe = join(LOCAL_STORAGE_PATH, `.lt4-write-test-${randomUUID()}`);
    try {
      await mkdir(LOCAL_STORAGE_PATH, { recursive: true });
      await writeFile(probe, 'ok');
      await unlink(probe);
    } catch (err: any) {
      const uid = typeof process.getuid === 'function' ? process.getuid() : '?';
      const gid = typeof process.getgid === 'function' ? process.getgid() : '?';
      this.logger.error(
        `Dateispeicher ${LOCAL_STORAGE_PATH} ist NICHT beschreibbar ` +
          `(${err?.code ?? ''} ${err?.message ?? err}). Uploads von Bildern und ` +
          `Dateien sowie Sicherungen schlagen fehl. Die App läuft als UID ${uid}:${gid}. ` +
          `Abhilfe auf dem Host: sudo chown -R ${uid}:${gid} <DATA_DIR>/docmost ` +
          `(Ordner hinter /app/data/storage).`,
      );
    }
  }
}
