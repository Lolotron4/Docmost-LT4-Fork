// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { guestBlocked } from './guest-access';

describe('guestBlocked (Gast-Freigabe für Seiten mit eigenen Rechten)', () => {
  it('ohne Einschränkung immer sichtbar', () => {
    expect(guestBlocked(null, null)).toBe(false);
    expect(guestBlocked(undefined, 2)).toBe(false);
  });

  it('Einschränkung ohne Freigabe sperrt', () => {
    expect(guestBlocked(0, null)).toBe(true);
    expect(guestBlocked(3, undefined)).toBe(true);
  });

  it('Freigabe auf der Seite oder unterhalb der Einschränkung erlaubt', () => {
    expect(guestBlocked(0, 0)).toBe(false);
    // Vorfahre (Tiefe 2) eingeschränkt, Seite selbst (Tiefe 0) freigegeben
    expect(guestBlocked(2, 0)).toBe(false);
  });

  it('Freigabe weiter oben deckt eingeschränkte Unterseiten nicht ab', () => {
    // Seite selbst eingeschränkt (0), Freigabe nur auf Elternseite (1)
    expect(guestBlocked(0, 1)).toBe(true);
  });
});
