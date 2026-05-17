import { Router, type Request, type Response } from "express";
import { randomUUID } from "crypto";
import { db } from "@workspace/db";
import {
  symbolEvaluationsTable,
  phaseEvaluationsTable,
  modelRunsTable,
} from "@workspace/db";
import { eq, desc, and, like, count, lt, gte } from "drizzle-orm";
import { computeContentHash, runMockPipeline, type MockPhaseResult, type MockPipelineResult, type PipelineRunConfig } from "../lib/mockPipeline.js";
import { PipelinePausedError, runRealPipeline } from "../lib/realPipeline.js";
import { checkFreshness } from "../lib/freshness.js";
import { writeDecisionNode, writeAnalysisNode } from "../lib/knowledgeGraph.js";
import { getActiveConfig } from "./config.js";
import { getLlmRuntimeConfig } from "../lib/llmRuntime.js";
import { logger } from "../lib/logger.js";
import { validateTicker } from "../lib/tickerValidation.js";

const router = Router();
const PHASE_ORDER = [
  "fundamentals",
  "market_technical",
  "news",
  "social_sentiment",
  "bull_research",
  "bear_research",
  "trader",
  "risk_management",
  "portfolio_manager",
] as const;
const pauseBeforePhaseByEvaluation = new Map<string, number>();
const abortControllersByEvaluation = new Map<string, AbortController>();

function getRouteParam(req: Request, name: string): string {
  const value = req.params[name];
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function phaseOrderFor(phaseName: string): number {
  return PHASE_ORDER.indexOf(phaseName as (typeof PHASE_ORDER)[number]);
}

// ── List Evaluations ─────────────────────────────────────────────────────────

router.get("/evaluations", async (req: Request, res: Response): Promise<void> => {
  try {
    const { symbol, limit = "20", offset = "0" } = req.query as Record<string, string>;
    const lim = Math.min(parseInt(limit), 100);
    const off = parseInt(offset);

    const where = symbol
      ? eq(symbolEvaluationsTable.symbol, symbol.toUpperCase())
      : undefined;

    const [items, [{ value: total }]] = await Promise.all([
      db
        .select()
        .from(symbolEvaluationsTable)
        .where(where)
        .orderBy(desc(symbolEvaluationsTable.requestedAt))
        .limit(lim)
        .offset(off),
      db
        .select({ value: count() })
        .from(symbolEvaluationsTable)
        .where(where),
    ]);

    res.json({
      items: items.map(serializeSummary),
      total: Number(total),
      limit: lim,
      offset: off,
    });
  } catch (err) {
    res.status(500).json({ error: "internal_error", message: String(err) });
  }
});

// ── Create Evaluation ────────────────────────────────────────────────────────

router.post("/evaluations", async (req: Request, res: Response): Promise<void> => {
  let evaluationId: string | null = null;
  try {
    const { symbol, date, forceRun = false, configOverride } = req.body as {
      symbol: string;
      date?: string;
      forceRun?: boolean;
      configOverride?: Record<string, unknown>;
    };

    if (!symbol) {
      res.status(400).json({ error: "validation_error", message: "symbol is required" });
      return;
    }

    const upperSymbol = symbol.toUpperCase();

    const isValidTicker = await validateTicker(upperSymbol);
    if (!isValidTicker) {
      res.status(400).json({ error: "validation_error", message: `Invalid ticker symbol: ${upperSymbol}. Please provide a valid market ticker.` });
      return;
    }

    const evalDate = date ?? new Date().toISOString().split("T")[0];
    const contentHash = computeContentHash(upperSymbol, evalDate);

    const dbConfig = await getActiveConfig();
    const pipelineConfig = {
      confidenceThreshold: (configOverride?.confidenceThreshold as number) ?? dbConfig.confidenceThreshold,
      agreementWeight: (configOverride?.agreementWeight as number) ?? dbConfig.agreementWeight,
      phaseModelConfigs: ((configOverride?.phaseModelConfigs ?? dbConfig.phaseModelConfigs) as Array<{ phase: string; models: string[] }>),
      chairmanRotation: dbConfig.chairmanRotation,
      chairmanRotationScope: dbConfig.chairmanRotationScope,
      maxDebateRounds: dbConfig.maxDebateRounds,
      convictionWindowEnabled: dbConfig.convictionWindowEnabled,
      freshnessTtlEquityMinutes: dbConfig.freshnessTtlEquityMinutes,
      freshnessTtlCryptoMinutes: dbConfig.freshnessTtlCryptoMinutes,
      freshnessTtlForexMinutes: dbConfig.freshnessTtlForexMinutes,
    };
    const runtime = getLlmRuntimeConfig();
    const configSnapshot = {
      ...pipelineConfig,
      llmRuntime: {
        mode: runtime.mode,
        provider: runtime.providerLabel,
      },
    };

    // Freshness check
    const freshness = await checkFreshness(
      upperSymbol,
      contentHash,
      forceRun,
      pipelineConfig
    );

    // If fresh, return cached evaluation
    if (freshness.state === "fresh" && freshness.lastEvaluationId) {
      const [cached] = await db
        .select()
        .from(symbolEvaluationsTable)
        .where(eq(symbolEvaluationsTable.id, freshness.lastEvaluationId));

      if (cached) {
        const phases = await db
          .select()
          .from(phaseEvaluationsTable)
          .where(eq(phaseEvaluationsTable.evaluationId, cached.id))
          .orderBy(phaseEvaluationsTable.phaseOrder);

        res.json(await serializeFull(cached, phases));
        return;
      }
    }

    // Create a new evaluation record
    evaluationId = randomUUID();

    await db.insert(symbolEvaluationsTable).values({
      id: evaluationId,
      symbol: upperSymbol,
      date: evalDate,
      status: "running",
      forceRun,
      contentHash,
      freshnessState: freshness.state,
      freshnessAgeMinutes: freshness.ageMinutes ?? null,
      reusedFrom: null,
      configSnapshot,
    });

    // Compute a simulated precedent confidence from prior evaluations
    const priorEvals = await db
      .select()
      .from(symbolEvaluationsTable)
      .where(
        and(
          eq(symbolEvaluationsTable.symbol, upperSymbol),
          eq(symbolEvaluationsTable.status, "completed")
        )
      )
      .limit(10);

    const precedentConfidence =
      priorEvals.length > 0
        ? 0.55 + Math.min(priorEvals.length * 0.04, 0.35)
        : 0.45;

    void runEvaluationInBackground({
      evaluationId,
      symbol: upperSymbol,
      date: evalDate,
      pipelineConfig,
      precedentConfidence,
      contentHash,
      forceRun,
      runtimeMode: runtime.mode,
    });

    const [running] = await db
      .select()
      .from(symbolEvaluationsTable)
      .where(eq(symbolEvaluationsTable.id, evaluationId));

    res.status(202).json(await serializeFull(running, []));
  } catch (err) {
    logger.error({ err }, "Evaluation pipeline failed");
    if (evaluationId) {
      await db
        .update(symbolEvaluationsTable)
        .set({ status: "failed", evaluatedAt: new Date() })
        .where(eq(symbolEvaluationsTable.id, evaluationId))
        .catch((updateErr: unknown) => {
          logger.error({ err: updateErr, evaluationId }, "Failed to mark evaluation as failed");
        });
    }
    res.status(500).json({ error: "internal_error", message: String(err) });
  }
});

async function persistPhase(evaluationId: string, phase: MockPhaseResult): Promise<void> {
  await db.insert(phaseEvaluationsTable).values({
    id: phase.id,
    evaluationId,
    phaseName: phase.phaseName as any,
    phaseOrder: phase.phaseOrder,
    councilSize: phase.councilSize,
    modelAssignments: phase.modelAssignments,
    chairmanModel: phase.chairmanModel,
    agreementScore: phase.agreementScore,
    precedentConfidence: phase.precedentConfidence,
    combinedConfidence: phase.combinedConfidence,
    chairmanSummary: phase.chairmanSummary,
    dissenterCount: phase.dissenterCount,
    graphifyContext: phase.graphifyContext,
    status: "completed",
  });

  for (const run of phase.modelRuns) {
    await db.insert(modelRunsTable).values({
      id: run.id,
      phaseEvaluationId: phase.id,
      modelName: run.modelName,
      slotIndex: run.slotIndex,
      inputSummary: run.inputSummary,
      outputText: run.outputText,
      peerReviewText: run.peerReviewText,
      confidence: run.confidence,
      isChairman: run.isChairman,
      dissentFlag: run.dissentFlag,
      direction: run.direction,
    });
  }
}

async function completeEvaluation(
  evaluationId: string,
  result: MockPipelineResult,
): Promise<void> {
  await db
    .update(symbolEvaluationsTable)
    .set({
      status: "completed",
      finalDecision: result.finalDecision as any,
      combinedConfidence: result.combinedConfidence,
      agreementScore: result.agreementScore,
      precedentConfidence: result.precedentConfidence,
      executiveSummary: result.executiveSummary,
      investmentThesis: result.investmentThesis,
      keyRisks: result.keyRisks,
      positionSize: result.positionSize,
      stopLossGuidance: result.stopLossGuidance,
      timeHorizon: result.timeHorizon,
      convictionWindow: result.convictionWindow as any,
      evaluatedAt: new Date(),
    })
    .where(eq(symbolEvaluationsTable.id, evaluationId));
}

async function buildPipelineConfigFromEvaluation(evaluation: typeof symbolEvaluationsTable.$inferSelect): Promise<PipelineRunConfig> {
  const dbConfig = await getActiveConfig();
  const snapshot = (evaluation.configSnapshot ?? {}) as Partial<PipelineRunConfig>;
  return {
    confidenceThreshold: snapshot.confidenceThreshold ?? dbConfig.confidenceThreshold,
    agreementWeight: snapshot.agreementWeight ?? dbConfig.agreementWeight,
    phaseModelConfigs: snapshot.phaseModelConfigs ?? dbConfig.phaseModelConfigs as Array<{ phase: string; models: string[] }>,
    chairmanRotation: snapshot.chairmanRotation ?? dbConfig.chairmanRotation,
    chairmanRotationScope: snapshot.chairmanRotationScope ?? dbConfig.chairmanRotationScope,
    maxDebateRounds: snapshot.maxDebateRounds ?? dbConfig.maxDebateRounds,
    convictionWindowEnabled: snapshot.convictionWindowEnabled ?? dbConfig.convictionWindowEnabled,
  };
}

async function getExistingCompletedPhases(evaluationId: string, beforePhaseOrder: number): Promise<MockPhaseResult[]> {
  const phases = await db
    .select()
    .from(phaseEvaluationsTable)
    .where(
      and(
        eq(phaseEvaluationsTable.evaluationId, evaluationId),
        lt(phaseEvaluationsTable.phaseOrder, beforePhaseOrder)
      )
    )
    .orderBy(phaseEvaluationsTable.phaseOrder);

  return phases.map((phase) => ({
    id: phase.id,
    evaluationId,
    phaseName: phase.phaseName,
    phaseOrder: phase.phaseOrder,
    councilSize: phase.councilSize,
    modelAssignments: Array.isArray(phase.modelAssignments) ? phase.modelAssignments as string[] : [],
    chairmanModel: phase.chairmanModel,
    agreementScore: phase.agreementScore ?? 0,
    precedentConfidence: phase.precedentConfidence ?? 0,
    combinedConfidence: phase.combinedConfidence ?? 0,
    chairmanSummary: phase.chairmanSummary ?? "",
    dissenterCount: phase.dissenterCount,
    graphifyContext: phase.graphifyContext,
    status: phase.status,
    createdAt: phase.createdAt.toISOString(),
    modelRuns: [],
  }));
}

async function runEvaluationInBackground(args: {
  evaluationId: string;
  symbol: string;
  date: string;
  pipelineConfig: PipelineRunConfig;
  precedentConfidence: number;
  contentHash: string;
  forceRun: boolean;
  runtimeMode: string;
  startPhaseIndex?: number;
}): Promise<void> {
  let lastAnalysisNodeId: string | null = null;
  const startPhaseIndex = args.startPhaseIndex ?? 0;
  const existingPhases = await getExistingCompletedPhases(args.evaluationId, startPhaseIndex);
  const priorPhaseSummaries = existingPhases.map((phase) => ({
    phaseName: phase.phaseName,
    chairmanSummary: phase.chairmanSummary,
  }));

  async function shouldPause(phaseName: string, phaseOrder: number): Promise<boolean> {
    const pauseBefore = pauseBeforePhaseByEvaluation.get(args.evaluationId);
    if (pauseBefore !== undefined && phaseOrder >= pauseBefore) return true;

    const [evaluation] = await db
      .select({ status: symbolEvaluationsTable.status })
      .from(symbolEvaluationsTable)
      .where(eq(symbolEvaluationsTable.id, args.evaluationId));

    return evaluation?.status === "paused";
  }

  async function persistCompletedPhase(phase: MockPhaseResult): Promise<void> {
    await persistPhase(args.evaluationId, phase);
    lastAnalysisNodeId = await writeAnalysisNode(
      args.evaluationId,
      args.symbol,
      phase.phaseName,
      phase.agreementScore,
      phase.combinedConfidence,
      phase.chairmanSummary,
      lastAnalysisNodeId,
    );
  }

  const abortController = new AbortController();
  abortControllersByEvaluation.set(args.evaluationId, abortController);

  try {
    const result =
      args.runtimeMode === "mock"
        ? runMockPipeline(
            args.evaluationId,
            args.symbol,
            args.date,
            args.pipelineConfig,
            args.precedentConfidence,
          )
        : await runRealPipeline(
            args.evaluationId,
            args.symbol,
            args.date,
            args.pipelineConfig,
            args.precedentConfidence,
            {
              onPhaseComplete: persistCompletedPhase,
              shouldPause,
              startPhaseIndex,
              existingPhases,
              priorPhaseSummaries,
              abortSignal: abortController.signal,
            },
          );

    if (args.runtimeMode === "mock") {
      for (const phase of result.phases) {
        await persistCompletedPhase(phase);
      }
    }

    await writeDecisionNode(
      args.evaluationId,
      args.symbol,
      result.finalDecision,
      result.combinedConfidence,
      args.contentHash,
      result.convictionWindow,
      args.forceRun ? "force_run" : "user_request",
    );

    await completeEvaluation(args.evaluationId, result);
    pauseBeforePhaseByEvaluation.delete(args.evaluationId);
  } catch (err: unknown) {
    if (err instanceof PipelinePausedError || (err instanceof Error && err.name === "AbortError")) {
      logger.info({ evaluationId: args.evaluationId, phaseName: err instanceof PipelinePausedError ? err.phaseName : "unknown" }, "Background evaluation pipeline paused/aborted");
      await db
        .update(symbolEvaluationsTable)
        .set({ status: "paused" })
        .where(eq(symbolEvaluationsTable.id, args.evaluationId));
      return;
    }
    logger.error({ err, evaluationId: args.evaluationId }, "Background evaluation pipeline failed");
    await db
      .update(symbolEvaluationsTable)
      .set({ status: "failed", evaluatedAt: new Date() })
      .where(eq(symbolEvaluationsTable.id, args.evaluationId));
  } finally {
    abortControllersByEvaluation.delete(args.evaluationId);
  }
}

// ── Get Single Evaluation ────────────────────────────────────────────────────

router.get("/evaluations/:id", async (req: Request, res: Response): Promise<void> => {
  try {
    const id = getRouteParam(req, "id");
    const [evaluation] = await db
      .select()
      .from(symbolEvaluationsTable)
      .where(eq(symbolEvaluationsTable.id, id));

    if (!evaluation) {
      res.status(404).json({ error: "not_found", message: "Evaluation not found" });
      return;
    }

    const phases = await db
      .select()
      .from(phaseEvaluationsTable)
      .where(eq(phaseEvaluationsTable.evaluationId, evaluation.id))
      .orderBy(phaseEvaluationsTable.phaseOrder);

    res.json(await serializeFull(evaluation, phases));
  } catch (err) {
    res.status(500).json({ error: "internal_error", message: String(err) });
  }
});

// ── Phase Pipeline Controls ─────────────────────────────────────────────────

router.post("/evaluations/:id/phases/:phase/control", async (req: Request, res: Response): Promise<void> => {
  try {
    const id = getRouteParam(req, "id");
    const phase = getRouteParam(req, "phase");
    const { action } = req.body as { action?: "stop" | "resume" | "reevaluate" };
    const phaseOrder = phaseOrderFor(phase);

    if (phaseOrder < 0) {
      res.status(400).json({ error: "validation_error", message: "Unknown phase" });
      return;
    }
    if (action !== "stop" && action !== "resume" && action !== "reevaluate") {
      res.status(400).json({ error: "validation_error", message: "action must be stop, resume, or reevaluate" });
      return;
    }

    const [evaluation] = await db
      .select()
      .from(symbolEvaluationsTable)
      .where(eq(symbolEvaluationsTable.id, id));

    if (!evaluation) {
      res.status(404).json({ error: "not_found", message: "Evaluation not found" });
      return;
    }

    if (action === "stop") {
      pauseBeforePhaseByEvaluation.set(id, phaseOrder);
      const controller = abortControllersByEvaluation.get(id);
      if (controller) {
        controller.abort();
      }
      
      if (evaluation.status !== "paused" && evaluation.status !== "completed" && evaluation.status !== "failed") {
        await db
          .update(symbolEvaluationsTable)
          .set({ status: "paused" })
          .where(eq(symbolEvaluationsTable.id, id));
      }

      const phases = await db
        .select()
        .from(phaseEvaluationsTable)
        .where(eq(phaseEvaluationsTable.evaluationId, id))
        .orderBy(phaseEvaluationsTable.phaseOrder);
      const [updated] = await db
        .select()
        .from(symbolEvaluationsTable)
        .where(eq(symbolEvaluationsTable.id, id));
      res.json(await serializeFull(updated, phases));
      return;
    }

    if (evaluation.status === "running" || evaluation.status === "pending") {
      res.status(409).json({ error: "pipeline_running", message: "Stop the running pipeline before resuming or re-evaluating a phase." });
      return;
    }

    pauseBeforePhaseByEvaluation.delete(id);
    await db
      .delete(phaseEvaluationsTable)
      .where(
        and(
          eq(phaseEvaluationsTable.evaluationId, id),
          gte(phaseEvaluationsTable.phaseOrder, phaseOrder)
        )
      );

    await db
      .update(symbolEvaluationsTable)
      .set({
        status: "running",
        finalDecision: null,
        combinedConfidence: null,
        agreementScore: null,
        executiveSummary: null,
        investmentThesis: null,
        keyRisks: null,
        positionSize: null,
        stopLossGuidance: null,
        timeHorizon: null,
        convictionWindow: null,
        evaluatedAt: null,
      })
      .where(eq(symbolEvaluationsTable.id, id));

    const pipelineConfig = await buildPipelineConfigFromEvaluation(evaluation);
    const runtime = getLlmRuntimeConfig();
    void runEvaluationInBackground({
      evaluationId: id,
      symbol: evaluation.symbol,
      date: evaluation.date,
      pipelineConfig,
      precedentConfidence: evaluation.precedentConfidence ?? 0.45,
      contentHash: evaluation.contentHash,
      forceRun: true,
      runtimeMode: runtime.mode,
      startPhaseIndex: phaseOrder,
    });

    const phases = await db
      .select()
      .from(phaseEvaluationsTable)
      .where(eq(phaseEvaluationsTable.evaluationId, id))
      .orderBy(phaseEvaluationsTable.phaseOrder);
    const [updated] = await db
      .select()
      .from(symbolEvaluationsTable)
      .where(eq(symbolEvaluationsTable.id, id));

    res.status(202).json(await serializeFull(updated, phases));
  } catch (err) {
    logger.error({ err }, "Phase control failed");
    res.status(500).json({ error: "internal_error", message: String(err) });
  }
});

// ── Get Phase Results ────────────────────────────────────────────────────────

router.get("/evaluations/:id/phases", async (req: Request, res: Response): Promise<void> => {
  try {
    const id = getRouteParam(req, "id");
    const phases = await db
      .select()
      .from(phaseEvaluationsTable)
      .where(eq(phaseEvaluationsTable.evaluationId, id))
      .orderBy(phaseEvaluationsTable.phaseOrder);

    const phasesWithDirection = await Promise.all(
      phases.map(async (p) => {
        const [chairmanRun] = await db
          .select({ direction: modelRunsTable.direction })
          .from(modelRunsTable)
          .where(
            and(
              eq(modelRunsTable.phaseEvaluationId, p.id),
              eq(modelRunsTable.isChairman, true)
            )
          )
          .limit(1);
        return serializePhase(p, chairmanRun?.direction);
      })
    );
    res.json(phasesWithDirection);
  } catch (err) {
    res.status(500).json({ error: "internal_error", message: String(err) });
  }
});

// ── Get Phase Model Runs ─────────────────────────────────────────────────────

router.get("/evaluations/:id/phases/:phase/models", async (req: Request, res: Response): Promise<void> => {
  try {
    const id = getRouteParam(req, "id");
    const phase = getRouteParam(req, "phase");
    const phases = await db
      .select()
      .from(phaseEvaluationsTable)
      .where(
        and(
          eq(phaseEvaluationsTable.evaluationId, id),
          eq(phaseEvaluationsTable.phaseName, phase as any)
        )
      )
      .limit(1);

    if (!phases.length) {
      res.status(404).json({ error: "not_found", message: "Phase not found" });
      return;
    }

    const runs = await db
      .select()
      .from(modelRunsTable)
      .where(eq(modelRunsTable.phaseEvaluationId, phases[0].id))
      .orderBy(modelRunsTable.slotIndex);

    res.json(runs.map(serializeModelRun));
  } catch (err) {
    res.status(500).json({ error: "internal_error", message: String(err) });
  }
});

// ── Get Transcript ───────────────────────────────────────────────────────────

router.get("/evaluations/:id/transcript", async (req: Request, res: Response): Promise<void> => {
  try {
    const id = getRouteParam(req, "id");
    const [evaluation] = await db
      .select()
      .from(symbolEvaluationsTable)
      .where(eq(symbolEvaluationsTable.id, id));

    if (!evaluation) {
      res.status(404).json({ error: "not_found", message: "Evaluation not found" });
      return;
    }

    const phases = await db
      .select()
      .from(phaseEvaluationsTable)
      .where(eq(phaseEvaluationsTable.evaluationId, evaluation.id))
      .orderBy(phaseEvaluationsTable.phaseOrder);

    const transcriptPhases = await Promise.all(
      phases.map(async (phase) => {
        const runs = await db
          .select()
          .from(modelRunsTable)
          .where(eq(modelRunsTable.phaseEvaluationId, phase.id))
          .orderBy(modelRunsTable.slotIndex);

        return {
          phaseName: phase.phaseName,
          phaseOrder: phase.phaseOrder,
          chairmanModel: phase.chairmanModel,
          chairmanSummary: phase.chairmanSummary ?? "",
          agreementScore: phase.agreementScore ?? 0,
          combinedConfidence: phase.combinedConfidence ?? 0,
          modelRuns: runs.map(serializeModelRun),
          graphifyContext: phase.graphifyContext ?? null,
        };
      })
    );

    res.json({
      evaluationId: evaluation.id,
      symbol: evaluation.symbol,
      date: evaluation.date,
      generatedAt: new Date().toISOString(),
      phases: transcriptPhases,
      finalDecision: evaluation.finalDecision ?? null,
      combinedConfidence: evaluation.combinedConfidence ?? null,
      convictionWindow: evaluation.convictionWindow ?? null,
    });
  } catch (err) {
    res.status(500).json({ error: "internal_error", message: String(err) });
  }
});

// ── Freshness Check ──────────────────────────────────────────────────────────

router.get("/evaluations/symbol/:symbol/freshness", async (req: Request, res: Response): Promise<void> => {
  try {
    const symbol = getRouteParam(req, "symbol").toUpperCase();
    const dbConfig = await getActiveConfig();
    const contentHash = computeContentHash(symbol, new Date().toISOString().split("T")[0]);
    const freshness = await checkFreshness(symbol, contentHash, false, dbConfig);
    res.json({ symbol, ...freshness });
  } catch (err) {
    res.status(500).json({ error: "internal_error", message: String(err) });
  }
});

// ── Serializers ──────────────────────────────────────────────────────────────

function serializeSummary(e: typeof symbolEvaluationsTable.$inferSelect) {
  const runMetadata = getRunMetadata(e.configSnapshot);
  return {
    id: e.id,
    symbol: e.symbol,
    date: e.date,
    status: e.status,
    finalDecision: e.finalDecision ?? null,
    combinedConfidence: e.combinedConfidence ?? null,
    agreementScore: e.agreementScore ?? null,
    precedentConfidence: e.precedentConfidence ?? null,
    freshnessState: e.freshnessState ?? null,
    evaluatedAt: e.evaluatedAt?.toISOString() ?? null,
    requestedAt: e.requestedAt.toISOString(),
    reusedFrom: e.reusedFrom ?? null,
    runMode: runMetadata.mode,
    runProvider: runMetadata.provider,
  };
}

async function serializeFull(
  e: typeof symbolEvaluationsTable.$inferSelect,
  phases: (typeof phaseEvaluationsTable.$inferSelect)[]
) {
  const runMetadata = getRunMetadata(e.configSnapshot);
  return {
    id: e.id,
    symbol: e.symbol,
    date: e.date,
    status: e.status,
    finalDecision: e.finalDecision ?? null,
    combinedConfidence: e.combinedConfidence ?? null,
    agreementScore: e.agreementScore ?? null,
    precedentConfidence: e.precedentConfidence ?? null,
    freshnessState: e.freshnessState ?? null,
    freshnessAgeMinutes: e.freshnessAgeMinutes ?? null,
    evaluatedAt: e.evaluatedAt?.toISOString() ?? null,
    requestedAt: e.requestedAt.toISOString(),
    runMode: runMetadata.mode,
    runProvider: runMetadata.provider,
    forceRun: e.forceRun,
    reusedFrom: e.reusedFrom ?? null,
    contentHash: e.contentHash,
    phases: await Promise.all(phases.map(async p => {
      const [chairmanRun] = await db
          .select({ direction: modelRunsTable.direction })
          .from(modelRunsTable)
          .where(
            and(
              eq(modelRunsTable.phaseEvaluationId, p.id),
              eq(modelRunsTable.isChairman, true)
            )
          )
          .limit(1);
      return serializePhase(p, chairmanRun?.direction);
    })),
    convictionWindow: e.convictionWindow ?? null,
    executiveSummary: e.executiveSummary ?? null,
    investmentThesis: e.investmentThesis ?? null,
    keyRisks: e.keyRisks ?? null,
    positionSize: e.positionSize ?? null,
    stopLossGuidance: e.stopLossGuidance ?? null,
    timeHorizon: e.timeHorizon ?? null,
  };
}

function getRunMetadata(configSnapshot: unknown): { mode: string | null; provider: string | null } {
  if (!configSnapshot || typeof configSnapshot !== "object") {
    return { mode: null, provider: null };
  }
  const snapshot = configSnapshot as { llmRuntime?: { mode?: unknown; provider?: unknown } };
  const mode = typeof snapshot.llmRuntime?.mode === "string" ? snapshot.llmRuntime.mode : null;
  const provider = typeof snapshot.llmRuntime?.provider === "string" ? snapshot.llmRuntime.provider : null;
  return { mode, provider };
}

function serializePhase(p: typeof phaseEvaluationsTable.$inferSelect, chairmanDirection?: string | null) {
  return {
    id: p.id,
    evaluationId: p.evaluationId,
    phaseName: p.phaseName,
    phaseOrder: p.phaseOrder,
    councilSize: p.councilSize,
    chairmanModel: p.chairmanModel,
    chairmanDirection: chairmanDirection ?? null,
    agreementScore: p.agreementScore ?? null,
    precedentConfidence: p.precedentConfidence ?? null,
    combinedConfidence: p.combinedConfidence ?? null,
    chairmanSummary: p.chairmanSummary ?? "",
    modelAssignments: (p.modelAssignments as string[]) ?? [],
    dissenterCount: p.dissenterCount,
    status: p.status,
    createdAt: p.createdAt.toISOString(),
  };
}

function serializeModelRun(r: typeof modelRunsTable.$inferSelect) {
  return {
    id: r.id,
    phaseEvaluationId: r.phaseEvaluationId,
    modelName: r.modelName,
    slotIndex: r.slotIndex,
    inputSummary: r.inputSummary,
    outputText: r.outputText,
    peerReviewText: r.peerReviewText ?? null,
    confidence: r.confidence,
    isChairman: r.isChairman,
    dissentFlag: r.dissentFlag,
    direction: r.direction ?? null,
    createdAt: r.createdAt.toISOString(),
  };
}

export default router;
