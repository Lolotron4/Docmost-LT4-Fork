// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Notenquelle für Lückentexte ("cloze", 1 Punkt je Lücke) und Auswahlfragen
// ("quiz", 1 Punkt je Frage) sowie Zuordnen/Reihenfolge ("matching", 1 Punkt
// je Karte), Funktionen-Aufgaben ("plot", 1 Punkt je gesuchtem Term) und
// Rechenaufgaben ("mathtask", 1 Punkt je Aufgabe), Chemie/Physik ("chemeq",
// "physcalc", "molecule"). Alle speichern in lt4_cloze_answers und werden
// gegen den aktuellen Seiteninhalt ausgewertet, damit spätere Korrekturen an
// den Lösungen zählen.
import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import {
  clozeGaps,
  matchingTask,
  normalizeQuizQuestions,
  quizAnswerableQuestions,
  scoreCloze,
  plotTaskItems,
  scoreMatching,
  scorePlotTask,
  scoreMathTask,
  mathTaskTotal,
  scoreQuiz,
  SCIENCE_ID_ATTR,
  isScienceBlockType,
  scienceBlockTotal,
  scoreScienceBlock,
} from '@docmost/editor-ext';
import {
  GradeBlock,
  GradeResult,
  GradeSourceRegistry,
  Lt4GradeSource,
  gradeModeOf,
} from './grade-source';

function answersOf(value: unknown): string[] {
  return Array.isArray(value) ? value.map((a) => (typeof a === 'string' ? a : '')) : [];
}

@Injectable()
export class ClozeGradeSource implements Lt4GradeSource, OnModuleInit {
  readonly id = 'cloze';
  readonly nodeTypes = ['cloze', 'quiz', 'matching', 'plot', 'mathtask', 'chemeq', 'physcalc', 'molecule', 'circuit', 'network'];

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly registry: GradeSourceRegistry,
  ) {}

  onModuleInit() {
    this.registry.register(this);
  }

  blockFromNode(node: { type: string; attrs?: Record<string, any> }, pageId: string): GradeBlock | null {
    const attrs = node.attrs ?? {};
    if (node.type === 'cloze') {
      if (!attrs.clozeId) return null;
      return {
        source: this.id,
        type: 'cloze',
        blockId: String(attrs.clozeId),
        pageId,
        title: String(attrs.title || ''),
        mode: gradeModeOf(attrs.saveMode),
        groupIds: Array.isArray(attrs.groupIds) ? attrs.groupIds : [],
        maxPoints: clozeGaps(attrs.text).length,
        attrs,
      };
    }
    if (node.type === 'quiz') {
      if (!attrs.quizId) return null;
      const questions = quizAnswerableQuestions(normalizeQuizQuestions(attrs.questions));
      return {
        source: this.id,
        type: 'quiz',
        blockId: String(attrs.quizId),
        pageId,
        title: String(attrs.title || ''),
        mode: gradeModeOf(attrs.saveMode),
        groupIds: Array.isArray(attrs.groupIds) ? attrs.groupIds : [],
        maxPoints: questions.length,
        attrs: { ...attrs, questions },
      };
    }
    if (node.type === 'matching') {
      if (!attrs.matchingId) return null;
      const task = matchingTask(attrs);
      return {
        source: this.id,
        type: 'matching',
        blockId: String(attrs.matchingId),
        pageId,
        title: String(attrs.title || ''),
        mode: gradeModeOf(attrs.saveMode),
        groupIds: Array.isArray(attrs.groupIds) ? attrs.groupIds : [],
        maxPoints: scoreMatching(task, []).total,
        attrs: { ...attrs, task },
      };
    }
    // Funktionen-Block: 1 Punkt je gesuchtem Funktionsterm
    if (node.type === 'plot') {
      if (!attrs.plotId) return null;
      const items = plotTaskItems(attrs);
      if (!items.length) return null;
      return {
        source: this.id,
        type: 'plot',
        blockId: String(attrs.plotId),
        pageId,
        title: String(attrs.title || ''),
        mode: gradeModeOf(attrs.task?.saveMode),
        groupIds: Array.isArray(attrs.task?.groupIds) ? attrs.task.groupIds : [],
        maxPoints: items.length,
        attrs,
      };
    }
    // Rechenaufgaben: 1 Punkt je Aufgabe und Durchgang
    if (node.type === 'mathtask') {
      if (!attrs.mathTaskId) return null;
      const total = mathTaskTotal(attrs);
      if (!total) return null;
      return {
        source: this.id,
        type: 'mathtask',
        blockId: String(attrs.mathTaskId),
        pageId,
        title: String(attrs.title || ''),
        mode: gradeModeOf(attrs.saveMode),
        groupIds: Array.isArray(attrs.groupIds) ? attrs.groupIds : [],
        maxPoints: total,
        attrs,
      };
    }
    // Chemie/Physik (1 Punkt je Gleichung, Aufgabe bzw. Molekül)
    if (isScienceBlockType(node.type)) {
      const id = attrs[SCIENCE_ID_ATTR[node.type]];
      if (!id) return null;
      const total = scienceBlockTotal(node.type, attrs);
      if (!total) return null;
      return {
        source: this.id,
        type: node.type,
        blockId: String(id),
        pageId,
        title: String(attrs.title || attrs.name || ''),
        mode: gradeModeOf(attrs.saveMode),
        groupIds: Array.isArray(attrs.groupIds) ? attrs.groupIds : [],
        maxPoints: total,
        attrs,
      };
    }
    return null;
  }

  async results(ctx: { workspaceId: string; blocks: GradeBlock[] }): Promise<GradeResult[]> {
    if (!ctx.blocks.length) return [];
    const byKey = new Map(ctx.blocks.map((b) => [`${b.pageId}:${b.blockId}`, b]));
    const pageIds = [...new Set(ctx.blocks.map((b) => b.pageId))];
    const rows = await this.db
      .selectFrom('lt4ClozeAnswers')
      .select(['pageId', 'clozeId', 'scopeKey', 'answers', 'updatedAt'])
      .where('workspaceId', '=', ctx.workspaceId)
      .where('pageId', 'in', pageIds)
      .execute();

    const out: GradeResult[] = [];
    for (const r of rows) {
      const block = byKey.get(`${r.pageId}:${r.clozeId}`);
      if (!block) continue;
      const answers = answersOf(r.answers);
      const score =
        block.type === 'quiz'
          ? scoreQuiz(block.attrs.questions, answers)
          : block.type === 'matching'
            ? scoreMatching(block.attrs.task, answers)
            : block.type === 'plot'
              ? scorePlotTask(block.attrs, answers)
              : block.type === 'mathtask'
                ? scoreMathTask(block.attrs, answers, r.scopeKey)
              : isScienceBlockType(block.type)
                ? scoreScienceBlock(block.type, block.attrs, answers, r.scopeKey)
            : scoreCloze(block.attrs.text, answers, { caseSensitive: !!block.attrs.caseSensitive });
      // Leere Antworten (nichts ausgefüllt) zählen wie "nicht bearbeitet"
      if (!score.filled) continue;
      out.push({
        blockId: block.blockId,
        pageId: block.pageId,
        scopeKey: r.scopeKey,
        points: score.correct,
        updatedAt: r.updatedAt,
      });
    }
    return out;
  }
}
