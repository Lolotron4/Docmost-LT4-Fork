// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Notenquelle für Sprachaufnahmen: bewertete Aufnahmen liefern ihre Punkte,
// abgegebene, aber noch nicht bewertete zählen als "offen" (points = null).
import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { voiceMaxPoints } from '@docmost/editor-ext';
import {
  GradeBlock,
  GradeResult,
  GradeSourceRegistry,
  Lt4GradeSource,
  gradeModeOf,
} from '../grades/grade-source';

@Injectable()
export class VoiceGradeSource implements Lt4GradeSource, OnModuleInit {
  readonly id = 'voice';
  readonly nodeTypes = ['voiceAnswer'];

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly registry: GradeSourceRegistry,
  ) {}

  onModuleInit() {
    this.registry.register(this);
  }

  blockFromNode(node: { type: string; attrs?: Record<string, any> }, pageId: string): GradeBlock | null {
    const attrs = node.attrs ?? {};
    if (node.type !== 'voiceAnswer' || !attrs.voiceId) return null;
    const maxPoints = voiceMaxPoints(attrs);
    if (maxPoints <= 0) return null; // nur Feedback, keine Punkte
    return {
      source: this.id,
      type: 'voiceAnswer',
      blockId: String(attrs.voiceId),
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
      .selectFrom('lt4VoiceAnswers')
      .select(['pageId', 'voiceId', 'scopeKey', 'status', 'points', 'maxPoints', 'updatedAt'])
      .where('workspaceId', '=', ctx.workspaceId)
      .where('pageId', 'in', pageIds)
      .where('status', 'in', ['graded', 'submitted'])
      .execute();

    const out: GradeResult[] = [];
    for (const r of rows) {
      const block = byKey.get(`${r.pageId}:${r.voiceId}`);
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
