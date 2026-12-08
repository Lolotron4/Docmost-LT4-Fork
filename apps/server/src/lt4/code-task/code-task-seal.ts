// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Versteckte Tests und Musterlösung einer Programmieraufgabe stehen
// verschlüsselt im Seiteninhalt (AES-256-GCM, Schlüssel aus APP_SECRET). So
// wandern sie beim Kopieren, Duplizieren und als Vorlage mit, Lernende können
// sie aber auch über die Entwicklertools nicht lesen. Die Workspace-ID ist als
// "Associated Data" gebunden: Ein Text aus einem anderen Workspace lässt sich
// nicht entschlüsseln.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { normalizeCodeTaskSecret, type CodeTaskSecret } from '@docmost/editor-ext';

const PREFIX = 'lt4ct1:';

function keyFrom(appSecret: string) {
  return createHash('sha256').update(`${appSecret}:lt4-code-task`).digest();
}

export function sealCodeTaskSecret(secret: CodeTaskSecret, appSecret: string, workspaceId: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFrom(appSecret), iv);
  cipher.setAAD(Buffer.from(workspaceId, 'utf8'));
  const data = Buffer.concat([cipher.update(JSON.stringify(secret), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, data]).toString('base64');
}

/** null = kein gültiger Text (anderer Server, anderer Workspace, beschädigt) */
export function unsealCodeTaskSecret(sealed: string, appSecret: string, workspaceId: string): CodeTaskSecret | null {
  if (!sealed || !sealed.startsWith(PREFIX)) return null;
  try {
    const raw = Buffer.from(sealed.slice(PREFIX.length), 'base64');
    if (raw.length < 29) return null;
    const decipher = createDecipheriv('aes-256-gcm', keyFrom(appSecret), raw.subarray(0, 12));
    decipher.setAAD(Buffer.from(workspaceId, 'utf8'));
    decipher.setAuthTag(raw.subarray(12, 28));
    const text = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
    return normalizeCodeTaskSecret(JSON.parse(text));
  } catch {
    return null;
  }
}
