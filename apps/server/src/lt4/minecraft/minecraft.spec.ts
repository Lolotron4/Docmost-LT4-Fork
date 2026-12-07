// LT4-Fork: Tests für den Minecraft-Server-Status-Block (Protokoll, Parser, HTML-Rundreise).
import * as net from 'node:net';
import * as dgram from 'node:dgram';
import {
  mcChatToLegacy,
  parseMcAddress,
  parseMcBedrockPong,
  parseMcJavaStatus,
  parseMcMotd,
  stripMcCodes,
} from '@docmost/editor-ext';
import { htmlToJson, jsonToHtml } from '../../collaboration/collaboration.util';
import {
  bedrockPingPacket,
  decodeVarInt,
  encodeVarInt,
  isPrivateAddress,
  pingBedrock,
  pingJava,
  queryMinecraft,
  readBedrockPong,
} from './minecraft-ping';
import { findMinecraftBlocks } from './minecraft.service';

describe('Minecraft-Adressen', () => {
  it('liest Name, Port, IPv6 und URLs', () => {
    expect(parseMcAddress('Play.Example.de')).toEqual({ host: 'play.example.de', port: 0 });
    expect(parseMcAddress('play.example.de:25566')).toEqual({ host: 'play.example.de', port: 25566 });
    expect(parseMcAddress('[2001:db8::1]:19132')).toEqual({ host: '2001:db8::1', port: 19132 });
    expect(parseMcAddress('minecraft://mc.example.org/')).toEqual({ host: 'mc.example.org', port: 0 });
    expect(parseMcAddress('1.2.3.4')).toEqual({ host: '1.2.3.4', port: 0 });
    expect(parseMcAddress('bad host')).toBeNull();
    expect(parseMcAddress('x.de:99999')).toBeNull();
    expect(parseMcAddress('')).toBeNull();
  });

  it('erkennt private Adressen', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.178.20', '172.20.0.5', '100.64.1.1', '::1', 'fd00::1', 'fe80::1', '::ffff:192.168.1.1']) {
      expect(isPrivateAddress(ip)).toBe(true);
    }
    for (const ip of ['1.1.1.1', '88.99.10.20', '2a01:4f8::1', '172.32.0.1']) {
      expect(isPrivateAddress(ip)).toBe(false);
    }
  });
});

describe('MOTD', () => {
  it('wandelt JSON-Text in §-Codes und zerlegt sie', () => {
    const legacy = mcChatToLegacy({
      text: '',
      extra: [{ text: 'LT4 ', color: 'gold', bold: true }, { text: 'Server', color: '#12ab34' }, '\n', { text: 'Willkommen' }],
    });
    expect(stripMcCodes(legacy)).toBe('LT4 Server\nWillkommen');
    const lines = parseMcMotd(legacy);
    expect(lines).toHaveLength(2);
    expect(lines[0][0]).toMatchObject({ text: 'LT4 ', color: '#FFAA00', bold: true });
    expect(lines[0][1]).toMatchObject({ text: 'Server', color: '#12AB34', bold: false });
    expect(lines[1][0].text).toBe('Willkommen');
  });

  it('versteht klassische §-Codes', () => {
    const lines = parseMcMotd('§aGrün §lfett§r normal');
    expect(lines[0].map((s) => s.text)).toEqual(['Grün ', 'fett', ' normal']);
    expect(lines[0][1]).toMatchObject({ color: '#55FF55', bold: true });
    expect(lines[0][2].color).toBeNull();
  });
});

describe('Antworten', () => {
  it('Java-Status', () => {
    const r = parseMcJavaStatus(
      {
        version: { name: 'Paper 1.21.4', protocol: 769 },
        players: {
          online: 3,
          max: 20,
          sample: [
            { name: 'Steve', id: 'a' },
            { name: 'Alex', id: 'b' },
            { name: '§cWerbung', id: '00000000-0000-0000-0000-000000000000' },
          ],
        },
        description: '§6Hallo',
        favicon: 'data:image/png;base64,iVBORw0KGgo=',
      },
      { host: 'mc.example.org', port: 25565, latencyMs: 12 },
    );
    expect(r).toMatchObject({
      online: true,
      version: 'Paper 1.21.4',
      protocol: 769,
      playersOnline: 3,
      playersMax: 20,
      players: ['Steve', 'Alex'],
      motd: '§6Hallo',
      latencyMs: 12,
      error: null,
    });
    expect(r.favicon).toContain('data:image/png');
  });

  it('Bedrock-Pong', () => {
    const r = parseMcBedrockPong('MCPE;§bLT4 Bedrock;766;1.21.50;2;10;1234;Welt;Survival;1;19132;19133;', {
      host: 'b.example.org',
      port: 19132,
      latencyMs: 30,
    });
    expect(r).toMatchObject({ online: true, version: '1.21.50', playersOnline: 2, playersMax: 10, gameMode: 'Survival', map: 'Welt' });
    expect(parseMcBedrockPong('Quatsch', { host: 'x', port: 1, latencyMs: 1 }).error).toBe('protocol');
  });

  it('VarInt hin und zurück', () => {
    for (const n of [0, 1, 127, 128, 300, 25565, 2147483647, -1]) {
      expect(decodeVarInt(encodeVarInt(n), 0)!.value).toBe(n);
    }
  });
});

describe('Abfrage gegen einen Test-Server', () => {
  let javaServer: net.Server;
  let javaPort = 0;
  let udp: dgram.Socket;
  let udpPort = 0;

  beforeAll(async () => {
    javaServer = net.createServer((sock) => {
      let buf = Buffer.alloc(0);
      sock.on('data', (d: Buffer) => {
        buf = Buffer.concat([buf, d]);
        while (buf.length) {
          const len = decodeVarInt(buf, 0);
          if (!len || buf.length < len.size + len.value) return;
          const body = buf.subarray(len.size, len.size + len.value);
          buf = buf.subarray(len.size + len.value);
          const id = decodeVarInt(body, 0)!.value;
          if (id === 0 && body.length === 1) {
            const json = Buffer.from(
              JSON.stringify({
                version: { name: '1.21.4', protocol: 769 },
                players: { online: 1, max: 5, sample: [{ name: 'Mario', id: 'x' }] },
                description: { text: 'Test-Server', color: 'green' },
              }),
            );
            const payload = Buffer.concat([Buffer.from([0]), encodeVarInt(json.length), json]);
            sock.write(Buffer.concat([encodeVarInt(payload.length), payload]));
          } else if (id === 1) {
            const payload = Buffer.concat([Buffer.from([1]), body.subarray(1)]);
            sock.write(Buffer.concat([encodeVarInt(payload.length), payload]));
          }
        }
      });
    });
    await new Promise<void>((r) => javaServer.listen(0, '127.0.0.1', () => r()));
    javaPort = (javaServer.address() as net.AddressInfo).port;

    udp = dgram.createSocket('udp4');
    udp.on('message', (msg, rinfo) => {
      if (msg[0] !== 0x01) return;
      const text = Buffer.from('MCPE;Bedrock Test;766;1.21.50;0;8;99;Welt;Creative;1;');
      const out = Buffer.alloc(35 + text.length);
      out[0] = 0x1c;
      msg.copy(out, 1, 1, 9);
      out.writeBigInt64BE(42n, 9);
      msg.copy(out, 17, 9, 25);
      out.writeUInt16BE(text.length, 33);
      text.copy(out, 35);
      udp.send(out, rinfo.port, rinfo.address);
    });
    await new Promise<void>((r) => udp.bind(0, '127.0.0.1', () => r()));
    udpPort = udp.address().port;
  });

  afterAll(() => {
    javaServer.close();
    udp.close();
  });

  it('Java', async () => {
    const r = await pingJava({ host: 'localhost', port: javaPort, ip: '127.0.0.1' }, 'localhost');
    expect(r.online).toBe(true);
    expect(r.players).toEqual(['Mario']);
    expect(stripMcCodes(r.motd)).toBe('Test-Server');
    expect(r.latencyMs).not.toBeNull();
  });

  it('Bedrock', async () => {
    expect(readBedrockPong(bedrockPingPacket())).toBeNull();
    const r = await pingBedrock({ host: 'localhost', port: udpPort, ip: '127.0.0.1' }, 'localhost');
    expect(r).toMatchObject({ online: true, playersMax: 8, gameMode: 'Creative' });
  });

  it('private Adressen nur mit Erlaubnis', async () => {
    const blocked = await queryMinecraft({ host: '127.0.0.1', port: javaPort, edition: 'java', allowPrivate: false });
    expect(blocked).toMatchObject({ online: false, error: 'blocked' });
    const ok = await queryMinecraft({ host: '127.0.0.1', port: javaPort, edition: 'java', allowPrivate: true });
    expect(ok.online).toBe(true);
  });

  it('geschlossener Port = offline', async () => {
    const tmp = net.createServer();
    await new Promise<void>((r) => tmp.listen(0, '127.0.0.1', () => r()));
    const port = (tmp.address() as net.AddressInfo).port;
    await new Promise<void>((r) => tmp.close(() => r()));
    const r = await queryMinecraft({ host: '127.0.0.1', port, edition: 'java', allowPrivate: true });
    expect(r).toMatchObject({ online: false, error: 'refused' });
  });
});

describe('HTML-Rundreise', () => {
  it('behält Adresse und Optionen', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'minecraftStatus',
          attrs: {
            blockId: 'b1',
            title: 'Unser Server',
            host: 'mc.example.org',
            port: 25566,
            edition: 'java',
            showPlayers: true,
            showNames: false,
            showMotd: true,
            showVersion: false,
            showAddress: true,
            refreshSec: 120,
          },
        },
      ],
    };
    const back = htmlToJson(jsonToHtml(doc));
    expect(back.content[0].attrs).toMatchObject(doc.content[0].attrs);
    expect(findMinecraftBlocks(back).get('b1')?.host).toBe('mc.example.org');
  });
});
