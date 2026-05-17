import {
  pgTable,
  text,
  integer,
  real,
  boolean,
  timestamp,
  jsonb,
  serial,
  pgEnum,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

// ── Enums ────────────────────────────────────────────────────────────────────

export const tradingSignalEnum = pgEnum("trading_signal", [
  "BUY",
  "OVERWEIGHT",
  "HOLD",
  "NO_ACTION",
  "UNDERWEIGHT",
  "SELL",
  "ABSTAIN",
]);

export const evaluationStatusEnum = pgEnum("evaluation_status", [
  "pending",
  "running",
  "paused",
  "completed",
  "failed",
  "cached",
]);

export const phaseTypeEnum = pgEnum("phase_type", [
  "fundamentals",
  "market_technical",
  "news",
  "social_sentiment",
  "bull_research",
  "bear_research",
  "trader",
  "risk_management",
  "portfolio_manager",
]);

export const freshnessStateEnum = pgEnum("freshness_state", [
  "fresh",
  "stale",
  "not_found",
  "force_run",
]);

export const edgeConfidenceEnum = pgEnum("edge_confidence", [
  "EXTRACTED",
  "INFERRED",
  "AMBIGUOUS",
]);

// ── Pipeline Config ──────────────────────────────────────────────────────────

export const pipelineConfigsTable = pgTable("pipeline_configs", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().default("Default"),
  confidenceThreshold: real("confidence_threshold").notNull().default(0.95),
  agreementWeight: real("agreement_weight").notNull().default(0.6),
  freshnessTtlEquityMinutes: integer("freshness_ttl_equity_minutes")
    .notNull()
    .default(1440),
  freshnessTtlCryptoMinutes: integer("freshness_ttl_crypto_minutes")
    .notNull()
    .default(120),
  freshnessTtlForexMinutes: integer("freshness_ttl_forex_minutes")
    .notNull()
    .default(240),
  maxDebateRounds: integer("max_debate_rounds").notNull().default(2),
  chairmanRotation: boolean("chairman_rotation").notNull().default(true),
  chairmanRotationScope: text("chairman_rotation_scope")
    .notNull()
    .default("per_phase"),
  partialRerunEnabled: boolean("partial_rerun_enabled").notNull().default(false),
  convictionWindowEnabled: boolean("conviction_window_enabled")
    .notNull()
    .default(true),
  autoScheduleRecheck: boolean("auto_schedule_recheck")
    .notNull()
    .default(true),
  phaseModelConfigs: jsonb("phase_model_configs").notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertPipelineConfigSchema = createInsertSchema(
  pipelineConfigsTable
).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertPipelineConfig = z.infer<typeof insertPipelineConfigSchema>;
export type PipelineConfig = typeof pipelineConfigsTable.$inferSelect;

// ── Symbol Evaluations ───────────────────────────────────────────────────────

export const symbolEvaluationsTable = pgTable("symbol_evaluations", {
  id: text("id").primaryKey(),
  symbol: text("symbol").notNull(),
  date: text("date").notNull(),
  status: evaluationStatusEnum("status").notNull().default("pending"),
  finalDecision: tradingSignalEnum("final_decision"),
  combinedConfidence: real("combined_confidence"),
  agreementScore: real("agreement_score"),
  precedentConfidence: real("precedent_confidence"),
  freshnessState: freshnessStateEnum("freshness_state"),
  freshnessAgeMinutes: real("freshness_age_minutes"),
  contentHash: text("content_hash").notNull(),
  forceRun: boolean("force_run").notNull().default(false),
  reusedFrom: text("reused_from"),
  executiveSummary: text("executive_summary"),
  investmentThesis: text("investment_thesis"),
  keyRisks: text("key_risks"),
  positionSize: text("position_size"),
  stopLossGuidance: text("stop_loss_guidance"),
  timeHorizon: text("time_horizon"),
  convictionWindow: jsonb("conviction_window"),
  configSnapshot: jsonb("config_snapshot"),
  requestedAt: timestamp("requested_at").notNull().defaultNow(),
  evaluatedAt: timestamp("evaluated_at"),
});

export const insertSymbolEvaluationSchema = createInsertSchema(
  symbolEvaluationsTable
).omit({ requestedAt: true });
export type InsertSymbolEvaluation = z.infer<
  typeof insertSymbolEvaluationSchema
>;
export type SymbolEvaluation = typeof symbolEvaluationsTable.$inferSelect;

// ── Phase Evaluations ────────────────────────────────────────────────────────

export const phaseEvaluationsTable = pgTable("phase_evaluations", {
  id: text("id").primaryKey(),
  evaluationId: text("evaluation_id")
    .notNull()
    .references(() => symbolEvaluationsTable.id, { onDelete: "cascade" }),
  phaseName: phaseTypeEnum("phase_name").notNull(),
  phaseOrder: integer("phase_order").notNull(),
  councilSize: integer("council_size").notNull().default(5),
  modelAssignments: jsonb("model_assignments").notNull().default([]),
  chairmanModel: text("chairman_model").notNull(),
  agreementScore: real("agreement_score"),
  precedentConfidence: real("precedent_confidence"),
  combinedConfidence: real("combined_confidence"),
  chairmanSummary: text("chairman_summary"),
  dissenterCount: integer("dissenter_count").notNull().default(0),
  graphifyContext: text("graphify_context"),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertPhaseEvaluationSchema = createInsertSchema(
  phaseEvaluationsTable
).omit({ createdAt: true });
export type InsertPhaseEvaluation = z.infer<typeof insertPhaseEvaluationSchema>;
export type PhaseEvaluation = typeof phaseEvaluationsTable.$inferSelect;

// ── Model Runs ───────────────────────────────────────────────────────────────

export const modelRunsTable = pgTable("model_runs", {
  id: text("id").primaryKey(),
  phaseEvaluationId: text("phase_evaluation_id")
    .notNull()
    .references(() => phaseEvaluationsTable.id, { onDelete: "cascade" }),
  modelName: text("model_name").notNull(),
  slotIndex: integer("slot_index").notNull(),
  inputSummary: text("input_summary").notNull(),
  outputText: text("output_text").notNull(),
  peerReviewText: text("peer_review_text"),
  confidence: real("confidence").notNull(),
  isChairman: boolean("is_chairman").notNull().default(false),
  dissentFlag: boolean("dissent_flag").notNull().default(false),
  direction: text("direction"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertModelRunSchema = createInsertSchema(modelRunsTable).omit({
  createdAt: true,
});
export type InsertModelRun = z.infer<typeof insertModelRunSchema>;
export type ModelRun = typeof modelRunsTable.$inferSelect;

// ── Knowledge Nodes ──────────────────────────────────────────────────────────

export const knowledgeNodesTable = pgTable("knowledge_nodes", {
  id: text("id").primaryKey(),
  nodeType: text("node_type").notNull(),
  label: text("label").notNull(),
  symbol: text("symbol"),
  contentHash: text("content_hash").notNull(),
  evaluationTrigger: text("evaluation_trigger"),
  data: jsonb("data").notNull().default({}),
  parentIds: jsonb("parent_ids").notNull().default([]),
  childIds: jsonb("child_ids").notNull().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertKnowledgeNodeSchema = createInsertSchema(
  knowledgeNodesTable
).omit({ createdAt: true, updatedAt: true });
export type InsertKnowledgeNode = z.infer<typeof insertKnowledgeNodeSchema>;
export type KnowledgeNode = typeof knowledgeNodesTable.$inferSelect;

// ── Knowledge Edges ──────────────────────────────────────────────────────────

export const knowledgeEdgesTable = pgTable("knowledge_edges", {
  id: serial("id").primaryKey(),
  sourceId: text("source_id")
    .notNull()
    .references(() => knowledgeNodesTable.id, { onDelete: "cascade" }),
  targetId: text("target_id")
    .notNull()
    .references(() => knowledgeNodesTable.id, { onDelete: "cascade" }),
  relation: text("relation").notNull(),
  confidence: edgeConfidenceEnum("confidence").notNull().default("EXTRACTED"),
  confidenceScore: real("confidence_score"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertKnowledgeEdgeSchema = createInsertSchema(
  knowledgeEdgesTable
).omit({ id: true, createdAt: true });
export type InsertKnowledgeEdge = z.infer<typeof insertKnowledgeEdgeSchema>;
export type KnowledgeEdge = typeof knowledgeEdgesTable.$inferSelect;
