// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Notenquelle für Freitext-Antworten: bewertete Antworten liefern ihre Punkte,
// abgegebene, aber noch nicht bewertete zählen als "offen" (points = null).
// Entwürfe und zur Überarbeitung zurückgegebene Antworten fehlen bewusst.
import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { freetextMaxPoints } from '@docmost/editor-ext';
import {
  GradeBlock,
  GradeResult,
  GradeSourceRegistry,
  Lt4GradeSource,
  gradeModeOf,
} from '../grades/grade-source';

@Injectable()
export class FreetextGradeSource implements Lt4GradeSource, OnModuleInit {
  readonly id = 'freetext';
  readonly nodeTypes = ['freetext'];

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly registry: GradeSourceRegistry,
  ) {}

  onModuleInit() {
    this.registry.register(this);
  }

  blockFromNode(node: { type: string; attrs?: Record<string, any> }, pageId: string): GradeBlock | null {
    const attrs = node.attrs ?? {};
    if (node.type !== 'freetext' || !attrs.freetextId) return null;
    const maxPoints = freetextMaxPoints(attrs);
    if (maxPoints <= 0) return null; // nur Feedback, keine Punkte
    return {
      source: this.id,
      type: 'freetext',
      blockId: String(attrs.freetextId),
      pageId,
      title: String(attrs.title || ''),
      mode: gradeModeOf(attrs.saveMode === 'group' ? 'group' : 'person'),
      groupIds: Array.isArray(attrs.groupIds) ? attrs.groupIds : [],
      maxPoints,
      attrs,
    };
  }

  async results(ctx: { workspaceId: string; blocks: GradeBlock[] }): Promise<GradeResult[]> {
    if (!ctx.blocks.length) return [];
    const byKey = new Map(ctx.blocks.map((b) => [`${b.pageId}:${b.blockId}`, b]));
    const pageIds = [...new Set(ctx.blocks.map((b) => b.pageId))];
    const rows = await this.db
      .selectFrom('lt4FreetextAnswers')
      .select(['pageId', 'freetextId', 'scopeKey', 'status', 'points', 'maxPoints', 'updatedAt'])
      .where('workspaceId', '=', ctx.workspaceId)
      .where('pageId', 'in', pageIds)
      .where('status', 'in', ['graded', 'submitted'])
      .execute();

    const out: GradeResult[] = [];
    for (const r of rows) {
      const block = byKey.get(`${r.pageId}:${r.freetextId}`);
      if (!block) continue;
      const graded = r.status === 'graded' && r.points !== null;
      out.push({
        blockId: block.blockId,
        pageId: block.pageId,
        scopeKey: r.scopeKey,
        points: graded ? Number(r.points) : null,
        maxPoints: graded && r.maxPoints ? Number(r.maxPoints) : null,
        updatedAt: r.updatedAt,
      });
    }
    return out;
  }
}
