// LT4-Fork: Tests für Push-Benachrichtigungen (Texte, Kategorien, Ruhezeiten, Endpunkte).
import {
  isInQuietHours,
  minutesInTimezone,
  normalizePushSettings,
  pushCategoryOf,
  renderPushText,
} from './push-text';
import { isAllowedPushEndpoint, normalizePairCode, proxyFor } from './push.service';

describe('LT4 Push', () => {
  it('normalisiert Einstellungen mit Standardwerten', () => {
    const s = normalizePushSettings({ categories: { pageUpdates: true, tasks: false, foo: true }, quietFrom: '22:00' });
    expect(s.categories.pageUpdates).toBe(true);
    expect(s.categories.tasks).toBe(false);
    expect(s.categories.mentions).toBe(true);
    expect((s.categories as any).foo).toBeUndefined();
    // Ruhezeit nur mit Anfang UND Ende
    expect(s.quietFrom).toBeNull();
    expect(normalizePushSettings(null).categories.pageUpdates).toBe(false);
    expect(normalizePushSettings({ quietFrom: '22:00', quietTo: '7:00' }).quietFrom).toBeNull();
    expect(normalizePushSettings({ quietFrom: '22:00', quietTo: '07:00' }).quietTo).toBe('07:00');
  });

  it('ordnet Benachrichtigungen Kategorien zu', () => {
    expect(pushCategoryOf('comment.user_mention')).toBe('mentions');
    expect(pushCategoryOf('lt4.task_due')).toBe('tasks');
    expect(pushCategoryOf('lt4.peer_review')).toBe('feedback');
    expect(pushCategoryOf('page.approval_requested')).toBe('reviews');
    expect(pushCategoryOf('base.import_failed')).toBe('system');
    expect(pushCategoryOf('lt4.irgendwas_neues')).toBe('other');
  });

  it('erkennt Ruhezeiten, auch über Mitternacht', () => {
    const s = normalizePushSettings({ quietFrom: '22:00', quietTo: '07:00' });
    expect(isInQuietHours(s, 23 * 60)).toBe(true);
    expect(isInQuietHours(s, 6 * 60 + 59)).toBe(true);
    expect(isInQuietHours(s, 7 * 60)).toBe(false);
    expect(isInQuietHours(s, 12 * 60)).toBe(false);
    const day = normalizePushSettings({ quietFrom: '08:00', quietTo: '13:00' });
    expect(isInQuietHours(day, 9 * 60)).toBe(true);
    expect(isInQuietHours(day, 14 * 60)).toBe(false);
  });

  it('rechnet die Uhrzeit in der Zeitzone der Person', () => {
    const d = new Date('2026-12-08T12:30:00Z');
    expect(minutesInTimezone(d, 'Europe/Berlin')).toBe(13 * 60 + 30);
    expect(minutesInTimezone(d, 'Kaputt/Zone')).toBe(12 * 60 + 30);
  });

  it('baut Texte auf Deutsch und Englisch', () => {
    const de = renderPushText({ type: 'lt4.task_assigned', data: {}, actorName: 'Anna', pageTitle: 'Projekt', locale: 'de-DE' });
    expect(de).toEqual({ title: 'Projekt', body: 'Anna hat dir eine Aufgabe zugewiesen' });
    const en = renderPushText({ type: 'comment.user_mention', data: {}, actorName: 'Ben', pageTitle: '', locale: 'en-US' });
    expect(en).toEqual({ title: 'Untitled page', body: 'Ben mentioned you in a comment' });
    const anon = renderPushText({ type: 'lt4.peer_review', data: { anonymous: true }, actorName: 'Ben', pageTitle: 'A', locale: null });
    expect(anon.body).toBe('Du hast Feedback bekommen');
    const due = renderPushText({ type: 'lt4.task_due', data: { kind: 'overdue' }, actorName: null, pageTitle: null, locale: 'de' });
    expect(due).toEqual({ title: 'LT4-Docs', body: 'Eine Aufgabe ist überfällig' });
    const hidden = renderPushText({ type: 'page.updated', data: {}, actorName: 'X', pageTitle: 'Geheim', locale: 'de', hideContent: true });
    expect(hidden).toEqual({ title: 'LT4-Docs', body: 'Du hast eine neue Benachrichtigung.' });
    const unknown = renderPushText({ type: 'lt4.neu', data: {}, actorName: null, pageTitle: null, locale: 'de' });
    expect(unknown.body).toBe('Neue Benachrichtigung');
  });

  it('lässt nur bekannte Push-Dienste zu', () => {
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isAllowedPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true);
    expect(isAllowedPushEndpoint('https://web.push.apple.com/abc')).toBe(true);
    expect(isAllowedPushEndpoint('https://wns2-db5p.notify.windows.com/w/?token=1')).toBe(true);
    expect(isAllowedPushEndpoint('http://fcm.googleapis.com/x')).toBe(false);
    expect(isAllowedPushEndpoint('https://192.168.1.10/push')).toBe(false);
    expect(isAllowedPushEndpoint('https://evilfcm.googleapis.com.example.org/')).toBe(false);
    expect(isAllowedPushEndpoint('https://push.example.org/x', true)).toBe(true);
    expect(isAllowedPushEndpoint('kein url')).toBe(false);
  });

  it('normalisiert Kopplungscodes', () => {
    expect(normalizePairCode('abcd-ef23')).toBe('ABCDEF23');
    expect(normalizePairCode(' AB CD EF 23 ')).toBe('ABCDEF23');
  });

  it('nutzt den Proxy nur außerhalb von NO_PROXY', () => {
    const env = { HTTPS_PROXY: 'http://proxy:3128', NO_PROXY: 'localhost,.intern.de' } as any;
    expect(proxyFor('https://fcm.googleapis.com/x', env)).toBe('http://proxy:3128');
    expect(proxyFor('https://localhost:8443/x', env)).toBeUndefined();
    expect(proxyFor('https://push.intern.de/x', env)).toBeUndefined();
    expect(proxyFor('https://fcm.googleapis.com/x', {} as any)).toBeUndefined();
  });
});
