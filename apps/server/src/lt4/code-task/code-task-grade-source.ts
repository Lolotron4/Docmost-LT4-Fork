// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Notenquelle für Programmieraufgaben (Code-Block mit Tests und Abgabe):
// bewertete Abgaben liefern ihre Punkte, abgegebene, aber noch nicht geprüfte
// zählen als "offen" (points = null). Entwürfe fehlen bewusst.
import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { codeTaskMaxPoints, normalizeCodeRunTask } from '@docmost/editor-ext';
import { GradeBlock, GradeResult, GradeSourceRegistry, Lt4GradeSource } from '../grades/grade-source';

@Injectable()
export class CodeTaskGradeSource implements Lt4GradeSource, OnModuleInit {
  readonly id = 'codeRun';
  readonly nodeTypes = ['codeRun'];

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly registry: GradeSourceRegistry,
  ) {}

  onModuleInit() {
    this.registry.register(this);
  }

  blockFromNode(node: { type: string; attrs?: Record<string, any> }, pageId: string): GradeBlock | null {
    const attrs = node.attrs ?? {};
    if (node.type !== 'codeRun' || !attrs.codeId) return null;
    const task = normalizeCodeRunTask(attrs.task);
    if (!task.submit) return null;
    const maxPoints = codeTaskMaxPoints(task);
    if (maxPoints <= 0) return null;
    return {
      source: this.id,
      type: 'codeRun',
      blockId: String(attrs.codeId),
      pageId,
      title: String(attrs.title || task.instruction.split('\n')[0] || '').slice(0, 120),
      mode: task.saveMode === 'group' ? 'group' : 'person',
      groupIds: task.groupIds,
      maxPoints,
      attrs,
    };
  }

  async results(ctx: { workspaceId: string; blocks: GradeBlock[] }): Promise<GradeResult[]> {
    if (!ctx.blocks.length) return [];
    const byKey = new Map(ctx.blocks.map((b) => [`${b.pageId}:${b.blockId}`, b]));
    const pageIds = [...new Set(ctx.blocks.map((b) => b.pageId))];
    const rows = await this.db
      .selectFrom('lt4CodeSubmissions')
      .select(['pageId', 'codeId', 'scopeKey', 'status', 'points', 'maxPoints', 'updatedAt'])
      .where('workspaceId', '=', ctx.workspaceId)
      .where('pageId', 'in', pageIds)
      .where('status', 'in', ['graded', 'submitted'])
      .execute();

    const out: GradeResult[] = [];
    for (const r of rows) {
      const block = byKey.get(`${r.pageId}:${r.codeId}`);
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
