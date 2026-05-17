import { randomUUID } from "crypto";
import { db } from "@workspace/db";
import {
  knowledgeNodesTable,
  knowledgeEdgesTable,
  symbolEvaluationsTable,
} from "@workspace/db";
import { eq, desc } from "drizzle-orm";

export async function writeDecisionNode(
  evaluationId: string,
  symbol: string,
  finalDecision: string,
  combinedConfidence: number,
  contentHash: string,
  convictionWindow: object | null,
  evaluationTrigger: string
): Promise<string> {
  const id = `decision:${symbol}:${evaluationId}`;
  await db
    .insert(knowledgeNodesTable)
    .values({
      id,
      nodeType: "DecisionNode",
      label: `${symbol} — ${finalDecision}`,
      symbol: symbol.toUpperCase(),
      contentHash,
      evaluationTrigger,
      data: {
        evaluationId,
        finalDecision,
        combinedConfidence,
        convictionWindow,
        timestamp: new Date().toISOString(),
      },
      parentIds: [],
      childIds: [],
    })
    .onConflictDoUpdate({
      target: knowledgeNodesTable.id,
      set: {
        data: {
          evaluationId,
          finalDecision,
          combinedConfidence,
          convictionWindow,
          timestamp: new Date().toISOString(),
        },
        contentHash,
        updatedAt: new Date(),
      },
    });
  return id;
}

export async function writeAnalysisNode(
  evaluationId: string,
  symbol: string,
  phaseName: string,
  agreementScore: number,
  combinedConfidence: number,
  chairmanSummary: string,
  parentId: string | null
): Promise<string> {
  const id = `analysis:${symbol}:${phaseName}:${evaluationId}`;
  await db
    .insert(knowledgeNodesTable)
    .values({
      id,
      nodeType: "AnalysisNode",
      label: `${symbol} — ${phaseName}`,
      symbol: symbol.toUpperCase(),
      contentHash: `${phaseName}:${evaluationId}`,
      evaluationTrigger: "pipeline",
      data: {
        evaluationId,
        phaseName,
        agreementScore,
        combinedConfidence,
        chairmanSummary: chairmanSummary.substring(0, 500),
        timestamp: new Date().toISOString(),
      },
      parentIds: parentId ? [parentId] : [],
      childIds: [],
    })
    .onConflictDoUpdate({
      target: knowledgeNodesTable.id,
      set: {
        data: {
          evaluationId,
          phaseName,
          agreementScore,
          combinedConfidence,
          chairmanSummary: chairmanSummary.substring(0, 500),
          timestamp: new Date().toISOString(),
        },
        updatedAt: new Date(),
      },
    });

  if (parentId) {
    await db
      .insert(knowledgeEdgesTable)
      .values({
        sourceId: parentId,
        targetId: id,
        relation: "feeds_into",
        confidence: "EXTRACTED",
        confidenceScore: 1.0,
      })
      .onConflictDoNothing();
  }

  return id;
}

export async function getKnowledgeGraphForSymbol(symbol: string) {
  const upper = symbol.toUpperCase();
  const nodes = await db
    .select()
    .from(knowledgeNodesTable)
    .where(eq(knowledgeNodesTable.symbol, upper))
    .orderBy(desc(knowledgeNodesTable.createdAt))
    .limit(100);

  if (nodes.length === 0) {
    return {
      symbol: upper,
      nodes: [],
      edges: [],
      totalDecisions: 0,
      lastUpdated: null,
    };
  }

  const nodeIds = nodes.map((n) => n.id);
  const edges = [];
  for (const nodeId of nodeIds) {
    const nodeEdges = await db
      .select()
      .from(knowledgeEdgesTable)
      .where(eq(knowledgeEdgesTable.sourceId, nodeId));
    edges.push(...nodeEdges);
  }

  const decisions = await db
    .select()
    .from(symbolEvaluationsTable)
    .where(eq(symbolEvaluationsTable.symbol, upper));

  const lastUpdated =
    nodes.length > 0 ? nodes[0].updatedAt?.toISOString() ?? null : null;

  return {
    symbol: upper,
    nodes: nodes.map((n) => ({
      id: n.id,
      nodeType: n.nodeType,
      label: n.label,
      symbol: n.symbol,
      createdAt: n.createdAt.toISOString(),
      updatedAt: n.updatedAt?.toISOString() ?? n.createdAt.toISOString(),
      contentHash: n.contentHash,
      data: n.data as Record<string, unknown>,
      parentIds: (n.parentIds as string[]) ?? [],
      childIds: (n.childIds as string[]) ?? [],
    })),
    edges: edges.map((e) => ({
      source: e.sourceId,
      target: e.targetId,
      relation: e.relation,
      confidence: e.confidence as "EXTRACTED" | "INFERRED" | "AMBIGUOUS",
      confidenceScore: e.confidenceScore,
    })),
    totalDecisions: decisions.length,
    lastUpdated,
  };
}
