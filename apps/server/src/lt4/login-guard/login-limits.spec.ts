import { loginAccountTracker, loginFailKey } from './login-limits';
import { parseTrustedProxies, resolveClientIp } from '../../common/helpers/client-ip.utils';

describe('loginAccountTracker', () => {
  it('trennt Konten hinter derselben IP', async () => {
    const a = await loginAccountTracker({ ip: '203.0.113.7', body: { email: 'anna@x.de' } });
    const b = await loginAccountTracker({ ip: '203.0.113.7', body: { email: 'ben@x.de' } });
    expect(a).not.toBe(b);
    expect(a.startsWith('203.0.113.7|')).toBe(true);
  });

  it('ignoriert Groß-/Kleinschreibung und Leerzeichen', async () => {
    const a = await loginAccountTracker({ ip: '1.2.3.4', body: { email: ' Anna@X.de ' } });
    const b = await loginAccountTracker({ ip: '1.2.3.4', body: { email: 'anna@x.de' } });
    expect(a).toBe(b);
  });

  it('nutzt beim LDAP-Login den Benutzernamen', async () => {
    const a = await loginAccountTracker({ ip: '1.2.3.4', body: { username: 'anna' } });
    const b = await loginAccountTracker({ ip: '1.2.3.4', body: { username: 'ben' } });
    expect(a).not.toBe(b);
  });

  it('kommt ohne Body aus', async () => {
    await expect(loginAccountTracker({ ip: '1.2.3.4' })).resolves.toMatch(/^1\.2\.3\.4\|/);
  });
});

describe('loginFailKey', () => {
  it('ist pro Workspace und Konto eindeutig', () => {
    expect(loginFailKey('w1', 'Anna@x.de')).toBe(loginFailKey('w1', 'anna@x.de'));
    expect(loginFailKey('w1', 'anna@x.de')).not.toBe(loginFailKey('w2', 'anna@x.de'));
    expect(loginFailKey('w1', 'a')).toMatch(/^lt4:login:fail:w1:/);
  });
});

describe('parseTrustedProxies', () => {
  it('nimmt ohne Angabe die privaten Netze', () => {
    expect(parseTrustedProxies(undefined)).toContain('uniquelocal');
    expect(parseTrustedProxies('  ')).toContain('uniquelocal');
  });

  it('übernimmt eine gültige Liste', () => {
    expect(parseTrustedProxies('loopback, 172.20.0.0/16')).toEqual(['loopback', '172.20.0.0/16']);
  });

  it('fällt bei ungültiger Angabe auf den Standard zurück', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(parseTrustedProxies('kein-netz')).toContain('uniquelocal');
    warn.mockRestore();
  });
});

describe('resolveClientIp hinter NPM', () => {
  it('nimmt die von NPM angehängte IP, nicht die gefälschte', () => {
    const req = {
      socket: { remoteAddress: '172.20.0.5' },
      headers: { 'x-forwarded-for': '9.9.9.9, 198.51.100.20' },
    } as any;
    expect(resolveClientIp(req)).toBe('198.51.100.20');
  });
});
