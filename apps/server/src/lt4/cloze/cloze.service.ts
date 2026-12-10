// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Lückentext: Antworten speichern – je nach Block pro Person, pro Gruppe oder
// gemeinsam für alle. Ausgewertet wird immer gegen den aktuellen Seiteninhalt,
// damit spätere Korrekturen an den Lösungen zählen.
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { sql } from 'kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { Page, User } from '@docmost/db/types/entity.types';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { PageAccessService } from '../../core/page/page-access/page-access.service';
import { ReadConfirmationService } from '../read-confirmation/read-confirmation.service';
import { EXAM_ANSWERS_LOCKED, assertExamAnswersOpen, examAnswersOpen } from '../exam/exam-gate';
import {
  CLOZE_MAX_ANSWER_LENGTH,
  CLOZE_MAX_GAPS,
  clozeGaps,
  decodeMatchingAnswer,
  decodeQuizSelection,
  matchingScoredItems,
  matchingTask,
  normalizeQuizQuestions,
  quizAnswerableQuestions,
  quizVisibleOptions,
  scoreCloze,
  scoreMatching,
  scoreMathTask,
  scorePlotTask,
  scoreQuiz,
  SCIENCE_ID_ATTR,
  isScienceBlockType,
  scoreScienceBlock,
} from '@docmost/editor-ext';

export type ClozeScope = 'person' | 'group' | 'all';

// Lückentexte ("cloze"), Auswahlfragen ("quiz") und Zuordnungs-/Reihenfolge-
// Aufgaben ("matching") teilen sich Tabelle und Speicherlogik; nur die
// Auswertung unterscheidet sich.
type ClozeNodeAttrs = {
  blockType: 'cloze' | 'quiz' | 'matching' | 'plot' | 'mathtask' | 'chemeq' | 'physcalc' | 'molecule' | 'circuit' | 'network';
  clozeId?: string;
  quizId?: string;
  matchingId?: string;
  questions?: unknown;
  kind?: unknown;
  targets?: unknown;
  items?: unknown;
  title?: string;
  text?: string;
  caseSensitive?: boolean;
  saveMode?: string;
  groupIds?: string[];
};

type GroupRef = { id: string; name: string };

@Injectable()
export class ClozeService {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly pageRepo: PageRepo,
    private readonly pageAccessService: PageAccessService,
    private readonly readConfirmationService: ReadConfirmationService,
  ) {}

  private async loadPage(pageId: string, user: User, withContent = false): Promise<Page> {
    const page = await this.pageRepo.findById(pageId, { includeContent: withContent });
    if (!page || page.deletedAt || page.workspaceId !== user.workspaceId) {
      throw new NotFoundException('Page not found');
    }
    await this.pageAccessService.validateCanView(page, user, { lt4AllowExam: true });
    return page;
  }

  private async canEdit(page: Page, user: User) {
    try {
      await this.pageAccessService.validateCanEdit(page, user);
      return true;
    } catch {
      return false;
    }
  }

  /** Lückentext- bzw. Auswahlfragen-Block im (gespeicherten) Seiteninhalt. */
  private findBlock(content: any, clozeId: string): ClozeNodeAttrs | null {
    let found: ClozeNodeAttrs | null = null;
    const walk = (node: any) => {
      if (found || !node || typeof node !== 'object') return;
      if (node.type === 'cloze' && node.attrs?.clozeId === clozeId) {
        found = { ...node.attrs, blockType: 'cloze' };
        return;
      }
      if (node.type === 'quiz' && node.attrs?.quizId === clozeId) {
        found = { ...node.attrs, blockType: 'quiz' };
        return;
      }
      if (node.type === 'matching' && node.attrs?.matchingId === clozeId) {
        found = { ...node.attrs, blockType: 'matching' };
        return;
      }
      // Funktionen-Block im Aufgabenmodus: Speicherart steht in attrs.task
      if (node.type === 'plot' && node.attrs?.plotId === clozeId) {
        const task = node.attrs.task ?? {};
        found = {
          ...node.attrs,
          blockType: 'plot',
          saveMode: task.saveMode,
          groupIds: task.groupIds,
        };
        return;
      }
      // Rechenaufgaben mit Zufallszahlen
      if (node.type === 'mathtask' && node.attrs?.mathTaskId === clozeId) {
        found = { ...node.attrs, blockType: 'mathtask' };
        return;
      }
      // Chemie/Physik: Reaktionsgleichung, Physik-Formel, Molekül (LT4 v1.28.0)
      if (isScienceBlockType(node.type) && node.attrs?.[SCIENCE_ID_ATTR[node.type]] === clozeId) {
        found = { ...node.attrs, blockType: node.type };
        return;
      }
      if (Array.isArray(node.content)) node.content.forEach(walk);
    };
    walk(content);
    return found;
  }

  private cleanAnswers(answers: unknown): string[] {
    if (!Array.isArray(answers)) return [];
    return answers
      .slice(0, CLOZE_MAX_GAPS)
      .map((a) => (typeof a === 'string' ? a.slice(0, CLOZE_MAX_ANSWER_LENGTH) : ''));
  }

  /** Gruppen der Person (ohne die Standardgruppe "Jeder"). */
  private async userGroups(user: User): Promise<GroupRef[]> {
    return this.db
      .selectFrom('groupUsers')
      .innerJoin('groups', 'groups.id', 'groupUsers.groupId')
      .select(['groups.id', 'groups.name'])
      .where('groupUsers.userId', '=', user.id)
      .where('groups.workspaceId', '=', user.workspaceId)
      .where('groups.isDefault', '=', false)
      .orderBy('groups.name')
      .execute();
  }

  /** Prüft, wohin gespeichert werden darf, und liefert den Schlüssel. */
  private async resolveScope(
    page: Page,
    user: User,
    scope: ClozeScope,
    groupId: string | null | undefined,
    clozeId: string,
    write: boolean,
  ): Promise<{ scopeKey: string; groupId: string | null }> {
    if (scope === 'person') return { scopeKey: `u:${user.id}`, groupId: null };
    if (scope === 'all') {
      // "Für alle – Lösungen": nur mit Schreibrecht; "Für alle – Bearbeitung": alle Lesenden
      if (write && !(await this.canEdit(page, user))) {
        const full = await this.pageRepo.findById(page.id, { includeContent: true });
        if (this.findBlock(full?.content, clozeId)?.saveMode !== 'allEdit') {
          throw new ForbiddenException();
        }
      }
      return { scopeKey: 'all', groupId: null };
    }
    if (!groupId) throw new BadRequestException('groupId required');
    const groups = await this.userGroups(user);
    if (!groups.some((g) => g.id === groupId)) throw new ForbiddenException();
    if (write) {
      const full = await this.pageRepo.findById(page.id, { includeContent: true });
      const block = this.findBlock(full?.content, clozeId);
      const allowed = block?.groupIds;
      if (Array.isArray(allowed) && allowed.length && !allowed.includes(groupId)) {
        throw new ForbiddenException();
      }
    }
    return { scopeKey: `g:${groupId}`, groupId };
  }

  /** Eigene, Gruppen- und gemeinsame Antworten für alle Lückentexte einer Seite. */
  async mine(pageId: string, user: User) {
    const page = await this.loadPage(pageId, user);
    const groups = await this.userGroups(user);
    const keys = [`u:${user.id}`, 'all', ...groups.map((g) => `g:${g.id}`)];
    const rows = await this.db
      .selectFrom('lt4ClozeAnswers')
      .leftJoin('users', 'users.id', 'lt4ClozeAnswers.userId')
      .select([
        'lt4ClozeAnswers.clozeId',
        'lt4ClozeAnswers.scopeKey',
        'lt4ClozeAnswers.answers',
        'lt4ClozeAnswers.checkCount',
        'lt4ClozeAnswers.lastCheckedAt',
        'lt4ClozeAnswers.updatedAt',
        'users.name as updatedByName',
      ])
      .where('lt4ClozeAnswers.pageId', '=', page.id)
      .where('lt4ClozeAnswers.scopeKey', 'in', keys)
      .execute();
    return {
      canEdit: await this.canEdit(page, user),
      groups,
      items: rows.map((r) => ({ ...r, answers: this.cleanAnswers(r.answers) })),
    };
  }

  async save(
    dto: {
      pageId: string;
      clozeId: string;
      scope: ClozeScope;
      groupId?: string | null;
      answers: string[];
      checked?: boolean;
    },
    user: User,
  ) {
    const page = await this.loadPage(dto.pageId, user);
    const { scopeKey, groupId } = await this.resolveScope(
      page,
      user,
      dto.scope,
      dto.groupId,
      dto.clozeId,
      true,
    );
    const answers = this.cleanAnswers(dto.answers);
    const json = JSON.stringify(answers);
    // LT4: Prüfungsmodus – nach der Abgabe nichts mehr ändern (gleicher Stand ist ok,
    // z. B. "Prüfen" nach der Freigabe)
    if (!(await examAnswersOpen(page, user.id))) {
      const stored = await this.db
        .selectFrom('lt4ClozeAnswers')
        .select(['clozeId', 'scopeKey', 'answers', 'checkCount', 'lastCheckedAt', 'updatedAt'])
        .where('pageId', '=', page.id)
        .where('clozeId', '=', dto.clozeId)
        .where('scopeKey', '=', scopeKey)
        .executeTakeFirst();
      const same = JSON.stringify(this.cleanAnswers(stored?.answers ?? [])) === json;
      if (!same) throw new ForbiddenException(EXAM_ANSWERS_LOCKED);
      return { ...(stored ?? { clozeId: dto.clozeId, scopeKey }), answers };
    }
    const now = new Date();
    const checked = !!dto.checked;
    const row = await this.db
      .insertInto('lt4ClozeAnswers')
      .values({
        workspaceId: page.workspaceId,
        pageId: page.id,
        clozeId: dto.clozeId,
        scopeKey,
        userId: user.id,
        groupId,
        answers: sql`${json}::text::jsonb`,
        checkCount: checked ? 1 : 0,
        lastCheckedAt: checked ? now : null,
        updatedAt: now,
      })
      .onConflict((oc) =>
        oc.columns(['pageId', 'clozeId', 'scopeKey']).doUpdateSet({
          answers: sql`${json}::text::jsonb`,
          userId: user.id,
          updatedAt: now,
          ...(checked
            ? {
                checkCount: sql`lt4_cloze_answers.check_count + 1`,
                lastCheckedAt: now,
              }
            : {}),
        }),
      )
      .returning(['clozeId', 'scopeKey', 'answers', 'checkCount', 'lastCheckedAt', 'updatedAt'])
      .executeTakeFirst();
    return { ...row, answers: this.cleanAnswers(row?.answers) };
  }

  /**
   * Antworten löschen: die eigenen bzw. der eigenen Gruppe (bei "alle" nur mit
   * Schreibrecht). Mit scopeKey (aus der Übersicht) nur mit Schreibrecht.
   */
  async reset(
    dto: {
      pageId: string;
      clozeId: string;
      scope?: ClozeScope;
      groupId?: string | null;
      scopeKey?: string | null;
    },
    user: User,
  ) {
    const page = await this.loadPage(dto.pageId, user);
    let scopeKey: string;
    if (dto.scopeKey) {
      if (!(await this.canEdit(page, user))) throw new ForbiddenException();
      scopeKey = dto.scopeKey;
    } else {
      scopeKey = (
        await this.resolveScope(page, user, dto.scope || 'person', dto.groupId, dto.clozeId, true)
      ).scopeKey;
      await assertExamAnswersOpen(page, user);
    }
    await this.db
      .deleteFrom('lt4ClozeAnswers')
      .where('pageId', '=', page.id)
      .where('clozeId', '=', dto.clozeId)
      .where('scopeKey', '=', scopeKey)
      .execute();
    return { success: true };
  }

  /** Übersicht für alle, die die Seite bearbeiten dürfen. */
  async results(pageId: string, clozeId: string, user: User) {
    const page = await this.loadPage(pageId, user, true);
    if (!(await this.canEdit(page, user))) throw new ForbiddenException();

    const block = this.findBlock(page.content, clozeId);
    const isQuiz = block?.blockType === 'quiz';
    const isMatching = block?.blockType === 'matching';
    const task = isMatching ? matchingTask(block) : null;
    const gaps = block && block.blockType === 'cloze' ? clozeGaps(block.text) : [];
    const questions = isQuiz ? quizAnswerableQuestions(normalizeQuizQuestions(block.questions)) : [];
    const mode = (block?.saveMode as string) || 'person';

    const rows = await this.db
      .selectFrom('lt4ClozeAnswers')
      .leftJoin('users', 'users.id', 'lt4ClozeAnswers.userId')
      .leftJoin('groups', 'groups.id', 'lt4ClozeAnswers.groupId')
      .select([
        'lt4ClozeAnswers.scopeKey',
        'lt4ClozeAnswers.userId',
        'lt4ClozeAnswers.groupId',
        'lt4ClozeAnswers.answers',
        'lt4ClozeAnswers.checkCount',
        'lt4ClozeAnswers.lastCheckedAt',
        'lt4ClozeAnswers.updatedAt',
        'users.name as userName',
        'users.avatarUrl',
        'groups.name as groupName',
      ])
      .where('lt4ClozeAnswers.pageId', '=', page.id)
      .where('lt4ClozeAnswers.clozeId', '=', clozeId)
      .execute();

    const kindOf = (key: string) =>
      key === 'all' ? 'all' : key.startsWith('g:') ? 'group' : 'person';

    const result = rows
      .filter((r) => kindOf(r.scopeKey) !== 'person' || r.userId)
      .map((r) => {
        const answers = this.cleanAnswers(r.answers);
        const score = !block
          ? { correct: 0, total: 0, filled: 0, results: [] as boolean[] }
          : isQuiz
            ? scoreQuiz(questions, answers)
            : task
              ? scoreMatching(task, answers)
              : block.blockType === 'plot'
                ? scorePlotTask(block as any, answers)
              : block.blockType === 'mathtask'
                ? // Zufallszahlen hängen am Speicherschlüssel (Person/Gruppe/alle)
                  scoreMathTask(block as any, answers, r.scopeKey)
              : isScienceBlockType(block.blockType)
                ? scoreScienceBlock(block.blockType, block, answers, r.scopeKey)
              : scoreCloze(block.text, answers, { caseSensitive: !!block.caseSensitive });
        const kind = kindOf(r.scopeKey);
        return {
          scopeKey: r.scopeKey,
          kind,
          label:
            kind === 'all' ? null : kind === 'group' ? r.groupName : r.userName,
          avatarUrl: kind === 'person' ? r.avatarUrl : null,
          updatedByName: r.userName,
          answers,
          ...score,
          checkCount: r.checkCount,
          lastCheckedAt: r.lastCheckedAt,
          updatedAt: r.updatedAt,
        };
      })
      .sort((a, b) => {
        // aktueller Modus zuerst, dann nach Name
        const am = a.kind === mode ? 0 : 1;
        const bm = b.kind === mode ? 0 : 1;
        return am - bm || String(a.label ?? '').localeCompare(String(b.label ?? ''), 'de');
      });

    // Wer fehlt noch? Personen (Modus Person) bzw. Gruppen (Modus Gruppe)
    let missing: { id: string; name: string | null }[] = [];
    try {
      if (mode === 'person') {
        const answered = new Set(result.filter((r) => r.kind === 'person').map((r) => r.scopeKey));
        missing = (await this.readConfirmationService.audience(page))
          .filter((u) => !answered.has(`u:${u.id}`))
          .map((u) => ({ id: u.id, name: u.name }));
      } else if (mode === 'group') {
        const answered = new Set(result.filter((r) => r.kind === 'group').map((r) => r.scopeKey));
        let q = this.db
          .selectFrom('groups')
          .select(['id', 'name'])
          .where('workspaceId', '=', page.workspaceId)
          .where('isDefault', '=', false);
        const allowed = Array.isArray(block?.groupIds) ? block.groupIds : [];
        if (allowed.length) q = q.where('id', 'in', allowed);
        const groups = await q.orderBy('name').execute();
        missing = groups.filter((g) => !answered.has(`g:${g.id}`));
      }
    } catch {
      missing = [];
    }

    // Auswahlfragen: wie oft wurde welche Antwort gewählt (nur aktueller Modus)
    const quizQuestions = questions.map((q) => {
      const counts = new Map<string, number>();
      let answered = 0;
      for (const r of result) {
        if (r.kind !== mode && !(mode === 'allEdit' && r.kind === 'all')) continue;
        const picked = decodeQuizSelection(r.answers)[q.id] ?? [];
        if (picked.length) answered += 1;
        for (const id of picked) counts.set(id, (counts.get(id) ?? 0) + 1);
      }
      return {
        id: q.id,
        text: q.text,
        multiple: q.multiple,
        explanation: q.explanation ?? '',
        answered,
        options: quizVisibleOptions(q).map((o) => ({
          id: o.id,
          text: o.text,
          correct: o.correct,
          count: counts.get(o.id) ?? 0,
        })),
      };
    });

    // Zuordnen/Reihenfolge: pro Karte, wie oft sie richtig lag und wohin sie
    // sonst gelegt wurde (nur aktueller Modus)
    let matching: {
      kind: string;
      targets: { id: string; text: string }[];
      items: {
        id: string;
        text: string;
        targetId: string | null;
        position: number;
        answered: number;
        correct: number;
        wrong: { targetId: string; count: number }[];
      }[];
    } | null = null;
    if (task) {
      const scored = matchingScoredItems(task);
      const modeRows = result.filter(
        (r) => r.kind === mode || (mode === 'allEdit' && r.kind === 'all'),
      );
      const decoded = modeRows.map((r) => decodeMatchingAnswer(task, r.answers));
      matching = {
        kind: task.kind,
        targets: task.targets,
        items: scored.map((it, idx) => {
          let answered = 0;
          let correct = 0;
          const wrong = new Map<string, number>();
          for (const a of decoded) {
            if (task.kind === 'order') {
              if (!a.order.length) continue;
              answered += 1;
              if (a.order[idx] === it.id) correct += 1;
              else {
                // wohin die Karte stattdessen sortiert wurde (Position ab 1)
                const pos = String(a.order.indexOf(it.id) + 1);
                wrong.set(pos, (wrong.get(pos) ?? 0) + 1);
              }
            } else {
              const tid = a.placed[it.id];
              if (!tid) continue;
              answered += 1;
              if (tid === it.targetId) correct += 1;
              else wrong.set(tid, (wrong.get(tid) ?? 0) + 1);
            }
          }
          return {
            id: it.id,
            text: it.text,
            targetId: it.targetId,
            position: idx,
            answered,
            correct,
            wrong: [...wrong.entries()]
              .map(([targetId, count]) => ({ targetId, count }))
              .sort((a, b) => b.count - a.count),
          };
        }),
      };
    }

    return {
      found: !!block,
      blockType: block?.blockType ?? null,
      matching,
      mode,
      title: block?.title ?? '',
      gaps: gaps.map((g) => g.answers),
      questions: quizQuestions,
      rows: result,
      missing,
    };
  }

  /** Gruppen zur Auswahl im Bearbeiten-Dialog. */
  async groups(user: User) {
    return this.db
      .selectFrom('groups')
      .select(['id', 'name'])
      .where('workspaceId', '=', user.workspaceId)
      .where('isDefault', '=', false)
      .orderBy('name')
      .execute();
  }
}
