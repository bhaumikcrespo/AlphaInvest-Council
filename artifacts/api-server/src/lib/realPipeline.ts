import { randomUUID } from "crypto";
import {
  PHASE_ORDER,
  assignCouncilSlots,
  COUNCIL_ROLES,
  type MockModelRun,
  type MockPhaseResult,
  type MockPipelineResult,
  type PhaseType,
  type PipelineRunConfig,
  getCouncilRole,
} from "./mockPipeline.js";
import { getLlmRuntimeConfig } from "./llmRuntime.js";

type Direction = "bullish" | "bearish" | "neutral";

interface LlmPhasePayload {
  summary: string;
  direction: Direction;
  confidence: number;
  thesisPoints: string[];
  risks: string[];
  positionSize?: string | null;
  stopLossGuidance?: string | null;
  timeHorizon?: string | null;
  providerError?: string | null;
}

interface AnonymizedResponse {
  label: string;
  direction: string;
  confidence: number;
  text: string;
}

interface PeerReview {
  label: string;
  text: string;
}

interface ChairmanCompletion {
  modelName: string;
  result: LlmPhasePayload;
}

export class PipelinePausedError extends Error {
  constructor(public readonly phaseName: PhaseType) {
    super(`Pipeline paused before ${phaseName}`);
    this.name = "PipelinePausedError";
  }
}

function normalizeConfidence(value: unknown, fallback = 0.65): number {
  if (typeof value !== "number" || Number.isNaN(value)) return fallback;
  return Math.min(0.99, Math.max(0.4, value));
}

function computeAgreementScore(directions: Direction[]): number {
  const counts: Record<Direction, number> = { bullish: 0, bearish: 0, neutral: 0 };
  for (const direction of directions) counts[direction]++;
  return Math.max(...Object.values(counts)) / Math.max(directions.length, 1);
}

function dominantDirection(directions: Direction[]): Direction {
  const counts: Record<Direction, number> = { bullish: 0, bearish: 0, neutral: 0 };
  for (const direction of directions) counts[direction]++;
  return (Object.entries(counts) as Array<[Direction, number]>).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "neutral";
}

function deriveFinalDecision(
  portfolioDirections: Direction[],
  combinedConfidence: number,
  threshold: number,
): string {
  const bullish = portfolioDirections.filter((item) => item === "bullish").length;
  const bearish = portfolioDirections.filter((item) => item === "bearish").length;

  if (combinedConfidence < threshold) {
    return bullish === bearish ? "NO_ACTION" : "HOLD";
  }
  if (bullish > bearish) return combinedConfidence >= 0.97 ? "BUY" : "OVERWEIGHT";
  if (bearish > bullish) return combinedConfidence >= 0.97 ? "SELL" : "UNDERWEIGHT";
  return "HOLD";
}

function generateConvictionWindow(symbol: string, portfolioDirections: Direction[]) {
  const bullish = portfolioDirections.filter((item) => item === "bullish").length;
  const bearish = portfolioDirections.filter((item) => item === "bearish").length;
  const expectedSignal = bullish >= bearish ? "BUY" : "SELL";
  const now = new Date();
  const earliest = new Date(now);
  earliest.setDate(earliest.getDate() + 7);
  const likely = new Date(now);
  likely.setDate(likely.getDate() + 21);
  const latest = new Date(now);
  latest.setDate(latest.getDate() + 45);
  const recheck = new Date(now);
  recheck.setDate(recheck.getDate() + 10);

  return {
    earliestDate: earliest.toISOString().split("T")[0],
    mostLikelyDate: likely.toISOString().split("T")[0],
    latestDate: latest.toISOString().split("T")[0],
    expectedSignal,
    signalConfidence: 0.6,
    keyCatalysts: [
      `${symbol} earnings and guidance`,
      `${symbol} price confirmation versus the current range`,
      "Macro and sector regime confirmation",
    ],
    invalidationConditions: [
      "Material negative change to management guidance",
      "New evidence that directly breaks the thesis",
      "Broad market regime change against the setup",
    ],
    scheduledRecheckDate: recheck.toISOString().split("T")[0],
  };
}

function parseStructuredOutput(text: string): LlmPhasePayload {
  const trimmed = text.trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  const jsonText = start >= 0 && end > start ? trimmed.slice(start, end + 1) : trimmed;
  let parsed: Partial<LlmPhasePayload>;

  try {
    parsed = JSON.parse(jsonText) as Partial<LlmPhasePayload>;
  } catch {
    return {
      summary: trimmed.slice(0, 4000),
      direction: "neutral",
      confidence: 0.55,
      thesisPoints: [],
      risks: ["The model did not return strict JSON; raw text was used as the phase summary."],
      positionSize: null,
      stopLossGuidance: null,
      timeHorizon: null,
      providerError: "Model returned non-JSON output.",
    };
  }
  const direction =
    parsed.direction === "bullish" || parsed.direction === "bearish" || parsed.direction === "neutral"
      ? parsed.direction
      : "neutral";

  return {
    summary: typeof parsed.summary === "string" ? parsed.summary.trim() : trimmed,
    direction,
    confidence: normalizeConfidence(parsed.confidence),
    thesisPoints: Array.isArray(parsed.thesisPoints) ? parsed.thesisPoints.filter((item): item is string => typeof item === "string") : [],
    risks: Array.isArray(parsed.risks) ? parsed.risks.filter((item): item is string => typeof item === "string") : [],
    positionSize: typeof parsed.positionSize === "string" ? parsed.positionSize : null,
    stopLossGuidance: typeof parsed.stopLossGuidance === "string" ? parsed.stopLossGuidance : null,
    timeHorizon: typeof parsed.timeHorizon === "string" ? parsed.timeHorizon : null,
    providerError: null,
  };
}

function buildSystemPrompt(): string {
  return [
    "You are a senior investment-council analyst.",
    "Return strict JSON only and no markdown.",
    'Use this schema exactly: {"summary":"string","direction":"bullish|bearish|neutral","confidence":0.0,"thesisPoints":["string"],"risks":["string"],"positionSize":"string|null","stopLossGuidance":"string|null","timeHorizon":"string|null"}',
    "confidence must be between 0.40 and 0.99.",
    "Do not claim you used live market data unless the prompt explicitly provides it.",
  ].join(" ");
}

function buildReviewerSystemPrompt(): string {
  return [
    "You are reviewing anonymized investment-council outputs.",
    "Return direct prose only. No markdown table.",
    "Do not infer or mention model names, providers, slots, or council-role mappings.",
    "Reference council outputs only by their response letters.",
  ].join(" ");
}

function buildUserPrompt(
  symbol: string,
  date: string,
  phaseName: PhaseType,
  phaseOrder: number,
  slotIndex: number,
  modelName: string,
  priorSummaries: Array<{ phaseName: string; chairmanSummary: string }>,
): string {
  const councilRole = getCouncilRole(slotIndex);
  const priorContext =
    priorSummaries.length === 0
      ? "No prior phase summaries."
      : priorSummaries.map((item) => `- ${item.phaseName}: ${item.chairmanSummary}`).join("\n");

  return [
    `Symbol: ${symbol}`,
    `Evaluation date: ${date}`,
    `Phase: ${phaseName}`,
    `Phase order: ${phaseOrder + 1} of ${PHASE_ORDER.length}`,
    `Council slot: ${slotIndex + 1}`,
    `Council role: ${councilRole.name}`,
    `Role instructions: ${councilRole.description}`,
    `Requested model: ${modelName}`,
    "",
    `Perform the ${phaseName} stage of an investment council review for ${symbol}.`,
    "Use financial reasoning, prior company knowledge, and the council context below.",
    "Lean fully into the assigned council role. Do not try to cover every angle; the other council members will cover their assigned lenses.",
    "Do not identify your model, provider, slot, or council role in the output. The next review stage must remain anonymous.",
    "Be explicit about uncertainty and avoid fabricated sourced facts.",
    "",
    "Prior council context:",
    priorContext,
  ].join("\n");
}

function stripModelHeader(outputText: string): string {
  return outputText.replace(/^\[[^\]\n]+\][^\n]*\n\s*/u, "").trim();
}

function shuffleForChairman(runs: MockModelRun[]): MockModelRun[] {
  const shuffled = [...runs];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function buildAnonymizedResponses(modelRuns: MockModelRun[]): AnonymizedResponse[] {
  return shuffleForChairman(modelRuns).map((run, index) => ({
    label: String.fromCharCode(65 + index),
    direction: run.direction ?? "neutral",
    confidence: Math.round(run.confidence * 100),
    text: stripModelHeader(run.outputText),
  }));
}

function formatAnonymizedResponses(responses: AnonymizedResponse[]): string {
  return responses
    .map((response) => [
      `Response ${response.label}:`,
      `Direction: ${response.direction}`,
      `Confidence: ${response.confidence}%`,
      response.text,
    ].join("\n"))
    .join("\n\n---\n\n");
}

function formatPeerReviews(peerReviews: PeerReview[]): string {
  const shuffled = [...peerReviews];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled
    .map((review, index) => [`Peer Review ${index + 1}:`, review.text].join("\n"))
    .join("\n\n---\n\n");
}

function buildPeerReviewPrompt(
  symbol: string,
  date: string,
  phaseName: PhaseType,
  phaseOrder: number,
  reviewerSlotIndex: number,
  anonymizedResponses: AnonymizedResponse[],
  priorSummaries: Array<{ phaseName: string; chairmanSummary: string }>,
): string {
  const reviewerRole = getCouncilRole(reviewerSlotIndex);
  const priorContext =
    priorSummaries.length === 0
      ? "No prior phase summaries."
      : priorSummaries.map((item) => `- ${item.phaseName}: ${item.chairmanSummary}`).join("\n");

  return [
    `Symbol: ${symbol}`,
    `Evaluation date: ${date}`,
    `Phase: ${phaseName}`,
    `Phase order: ${phaseOrder + 1} of ${PHASE_ORDER.length}`,
    `Reviewer role: ${reviewerRole.name}`,
    `Reviewer role instructions: ${reviewerRole.description}`,
    "",
    "You are reviewing shuffled anonymized outputs from the investment council.",
    "The response letters are randomized. Do not infer which model, provider, slot, or role produced any response.",
    "Do not mention your model, provider, slot, or reviewer role in the review text.",
    "Answer exactly these three questions:",
    "1. Which response is strongest and why?",
    "2. Which response has the biggest blind spot and what is it?",
    "3. What did all responses miss that the council should consider?",
    "Be specific and reference responses only by letter. Keep the review under 220 words.",
    "",
    "Prior council context:",
    priorContext,
    "",
    "Anonymized council responses:",
    formatAnonymizedResponses(anonymizedResponses),
  ].join("\n");
}

function buildChairmanPrompt(
  symbol: string,
  date: string,
  phaseName: PhaseType,
  phaseOrder: number,
  anonymizedResponses: AnonymizedResponse[],
  peerReviews: PeerReview[],
  priorSummaries: Array<{ phaseName: string; chairmanSummary: string }>,
): string {
  const priorContext =
    priorSummaries.length === 0
      ? "No prior phase summaries."
      : priorSummaries.map((item) => `- ${item.phaseName}: ${item.chairmanSummary}`).join("\n");

  return [
    `Symbol: ${symbol}`,
    `Evaluation date: ${date}`,
    `Phase: ${phaseName}`,
    `Phase order: ${phaseOrder + 1} of ${PHASE_ORDER.length}`,
    "",
    "You are the chairman of an investment LLM council.",
    "You are receiving shuffled anonymized council outputs. You must not infer or mention which model, provider, slot, or council role produced any response.",
    "You are also receiving anonymized peer reviews. Use them to identify strongest arguments, blind spots, and issues all responses missed.",
    "Synthesize the strongest decision from the anonymized analysis. The chairman may disagree with the majority if the minority reasoning is stronger.",
    "Focus on where the council agrees, where it clashes, any blind spots, and the phase-level recommendation.",
    "",
    "Prior council context:",
    priorContext,
    "",
    "Anonymized council responses:",
    formatAnonymizedResponses(anonymizedResponses),
    "",
    "Anonymized peer reviews:",
    peerReviews.length > 0 ? formatPeerReviews(peerReviews) : "No peer reviews available.",
  ].join("\n");
}

function combineSignals(abortSignal?: AbortSignal, timeoutMs = 180000): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (abortSignal) {
    return AbortSignal.any([abortSignal, timeoutSignal]);
  }
  return timeoutSignal;
}

async function callOpenAiCompatibleChat(model: string, systemPrompt: string, userPrompt: string, abortSignal?: AbortSignal): Promise<string> {
  const runtime = getLlmRuntimeConfig();
  if (!runtime.apiKey || !runtime.baseUrl) {
    throw new Error(`Missing API key or base URL for backend '${runtime.mode}'`);
  }

  const response = await fetch(`${runtime.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${runtime.apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
    signal: combineSignals(abortSignal),
  });

  if (!response.ok) {
    throw new Error(`${runtime.providerLabel} request failed (${response.status}): ${await response.text()}`);
  }

  const payload = await response.json() as {
    choices?: Array<{ message?: { content?: string } }>;
  };

  const text = payload.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error(`${runtime.providerLabel} response did not include message content`);
  }
  return text;
}

async function callAnthropic(model: string, systemPrompt: string, userPrompt: string, abortSignal?: AbortSignal): Promise<string> {
  const runtime = getLlmRuntimeConfig();
  if (!runtime.apiKey || !runtime.baseUrl) {
    throw new Error("Missing Anthropic API configuration");
  }

  const response = await fetch(`${runtime.baseUrl}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": runtime.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 1200,
      temperature: 0.2,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    }),
    signal: combineSignals(abortSignal),
  });

  if (!response.ok) {
    throw new Error(`Anthropic request failed (${response.status}): ${await response.text()}`);
  }

  const payload = await response.json() as {
    content?: Array<{ type?: string; text?: string }>;
  };

  const text = payload.content?.filter((item) => item.type === "text").map((item) => item.text ?? "").join("\n").trim();
  if (!text) {
    throw new Error("Anthropic response did not include text content");
  }
  return text;
}

async function callGemini(model: string, systemPrompt: string, userPrompt: string, abortSignal?: AbortSignal): Promise<string> {
  const runtime = getLlmRuntimeConfig();
  if (!runtime.apiKey || !runtime.baseUrl) {
    throw new Error("Missing Gemini API configuration");
  }

  const response = await fetch(
    `${runtime.baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(runtime.apiKey)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 1200,
        },
      }),
      signal: combineSignals(abortSignal),
    },
  );

  if (!response.ok) {
    throw new Error(`Gemini request failed (${response.status}): ${await response.text()}`);
  }

  const payload = await response.json() as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string }>;
      };
    }>;
  };

  const text = payload.candidates?.[0]?.content?.parts?.map((item) => item.text ?? "").join("\n").trim();
  if (!text) {
    throw new Error("Gemini response did not include text content");
  }
  return text;
}

async function runProviderCompletion(model: string, systemPrompt: string, userPrompt: string, abortSignal?: AbortSignal): Promise<LlmPhasePayload> {
  const runtime = getLlmRuntimeConfig();
  const rawText =
    runtime.mode === "anthropic"
      ? await callAnthropic(model, systemPrompt, userPrompt, abortSignal)
      : runtime.mode === "gemini"
        ? await callGemini(model, systemPrompt, userPrompt, abortSignal)
        : await callOpenAiCompatibleChat(model, systemPrompt, userPrompt, abortSignal);
  return parseStructuredOutput(rawText);
}

async function runProviderText(model: string, systemPrompt: string, userPrompt: string, abortSignal?: AbortSignal): Promise<string> {
  const runtime = getLlmRuntimeConfig();
  return runtime.mode === "anthropic"
    ? await callAnthropic(model, systemPrompt, userPrompt, abortSignal)
    : runtime.mode === "gemini"
      ? await callGemini(model, systemPrompt, userPrompt, abortSignal)
      : await callOpenAiCompatibleChat(model, systemPrompt, userPrompt, abortSignal);
}

function sampleModels(pool: string[], count: number): string[] {
  const uniquePool = [...new Set(pool)];
  const shuffled = [...uniquePool];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled.slice(0, Math.min(count, shuffled.length));
}

function shuffleModels(pool: string[]): string[] {
  const shuffled = [...new Set(pool)];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function selectPhaseModels(configuredModels: string[]): string[] {
  const runtime = getLlmRuntimeConfig();
  const set = new Set(runtime.models);
  const selectedPool = configuredModels.filter((item) => set.has(item));
  if (selectedPool.length > 0) {
    return sampleModels(selectedPool, runtime.phaseModelCount);
  }
  if (runtime.models.length === 0) {
    throw new Error(`No real models configured for backend '${runtime.mode}'`);
  }
  const defaultPool = runtime.defaultModels.length > 0 ? runtime.defaultModels : runtime.models;
  return sampleModels(defaultPool, runtime.phaseModelCount);
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function retryDelayMs(error: unknown, attempt: number): number {
  const message = errorToMessage(error);
  const retryAfterMatch = message.match(/"retry_after_seconds"\s*:\s*([0-9.]+)/i)
    ?? message.match(/Retry-After"?\s*:?"?\s*([0-9.]+)/i);
  const retryAfterSeconds = retryAfterMatch ? Number(retryAfterMatch[1]) : Number.NaN;
  const fallbackSeconds = 2 ** attempt;
  const seconds = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? retryAfterSeconds : fallbackSeconds;
  return Math.min(30_000, Math.max(1_000, Math.ceil(seconds * 1000)));
}

async function delay(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function runChairmanCompletionWithRetry(
  modelCandidates: string[],
  systemPrompt: string,
  chairmanPrompt: string,
  abortSignal?: AbortSignal,
): Promise<ChairmanCompletion> {
  const candidates = shuffleModels(modelCandidates);
  if (candidates.length === 0) {
    throw new Error("No chairman model candidates are configured");
  }

  let lastError: unknown = null;
  const maxAttempts = Math.max(3, candidates.length * 2);

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const modelName = candidates[attempt % candidates.length];
    try {
      return {
        modelName,
        result: await runProviderCompletion(modelName, systemPrompt, chairmanPrompt, abortSignal),
      };
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts - 1) {
        await delay(retryDelayMs(error, attempt));
      }
    }
  }

  throw new Error(`Chairman synthesis failed after ${maxAttempts} attempts: ${errorToMessage(lastError)}`);
}

export async function runRealPipeline(
  evaluationId: string,
  symbol: string,
  date: string,
  config: PipelineRunConfig,
  precedentConfidence: number,
  options: {
    onPhaseComplete?: (phase: MockPhaseResult) => Promise<void> | void;
    shouldPause?: (phaseName: PhaseType, phaseOrder: number) => Promise<boolean> | boolean;
    startPhaseIndex?: number;
    existingPhases?: MockPhaseResult[];
    priorPhaseSummaries?: Array<{ phaseName: string; chairmanSummary: string }>;
    abortSignal?: AbortSignal;
  } = {},
): Promise<MockPipelineResult> {
  const runtime = getLlmRuntimeConfig();
  const systemPrompt = buildSystemPrompt();
  const phases: MockPhaseResult[] = [...(options.existingPhases ?? [])];
  const priorPhaseSummaries: Array<{ phaseName: string; chairmanSummary: string }> = [...(options.priorPhaseSummaries ?? [])];
  let portfolioDirections: Direction[] = [];

  for (let phaseIdx = options.startPhaseIndex ?? 0; phaseIdx < PHASE_ORDER.length; phaseIdx++) {
    const phaseName = PHASE_ORDER[phaseIdx];
    if (await options.shouldPause?.(phaseName, phaseIdx)) {
      throw new PipelinePausedError(phaseName);
    }
    const phaseConfig = config.phaseModelConfigs.find((item) => item.phase === phaseName);
    const configuredModels = selectPhaseModels(phaseConfig?.models ?? []);
    const councilSize = COUNCIL_ROLES.length;
    const slots = assignCouncilSlots(configuredModels, councilSize);
    const phaseId = randomUUID();
    const modelRuns = await Promise.all(slots.map(async (modelName, slotIdx): Promise<MockModelRun> => {
      const councilRole = getCouncilRole(slotIdx);
      const userPrompt = buildUserPrompt(
        symbol,
        date,
        phaseName,
        phaseIdx,
        slotIdx,
        modelName,
        priorPhaseSummaries,
      );
      const result = await runProviderCompletion(modelName, systemPrompt, userPrompt, options.abortSignal).catch(
        (error: unknown): LlmPhasePayload => {
          if (error instanceof Error && error.name === "AbortError") {
            throw error;
          }
          return {
            summary: `${runtime.providerLabel} model call failed for ${modelName}.`,
          direction: "neutral",
          confidence: 0.4,
          thesisPoints: [],
          risks: ["This model run failed and was treated as neutral for this phase."],
          positionSize: null,
          stopLossGuidance: null,
          timeHorizon: null,
          providerError: errorToMessage(error),
        };
      });
      const outputLines = [
        `[${runtime.providerLabel}: ${modelName}] ${phaseName} assessment for ${symbol}`,
        "",
        result.summary,
      ];

      if (result.thesisPoints.length > 0) {
        outputLines.push("", "Key thesis points:");
        for (const point of result.thesisPoints) outputLines.push(`- ${point}`);
      }
      if (result.risks.length > 0) {
        outputLines.push("", "Key risks:");
        for (const risk of result.risks) outputLines.push(`- ${risk}`);
      }
      if (result.providerError) {
        outputLines.push("", "Provider error:");
        outputLines.push(result.providerError);
      }

      return {
        id: randomUUID(),
        phaseEvaluationId: phaseId,
        modelName,
        slotIndex: slotIdx,
        inputSummary: `${councilRole.name} ${runtime.providerLabel} analysis for ${symbol} on ${date} during ${phaseName}`,
        outputText: outputLines.join("\n"),
        peerReviewText: null,
        confidence: result.confidence,
        isChairman: false,
        dissentFlag: false,
        direction: result.direction,
        createdAt: new Date().toISOString(),
      };
    }));

    const phaseDirections = modelRuns
      .map((run) => run.direction)
      .filter((direction): direction is Direction => direction === "bullish" || direction === "bearish" || direction === "neutral");

    const agreementScore = computeAgreementScore(phaseDirections);
    const combinedConfidence = config.agreementWeight * agreementScore + (1 - config.agreementWeight) * precedentConfidence;
    const dominant = dominantDirection(phaseDirections);

    for (const run of modelRuns) {
      run.dissentFlag = run.direction !== dominant;
    }

    const anonymizedResponses = buildAnonymizedResponses(modelRuns);
    const reviewerSystemPrompt = buildReviewerSystemPrompt();
    const peerReviews = await Promise.all(modelRuns.map(async (run): Promise<PeerReview> => {
      const peerReviewPrompt = buildPeerReviewPrompt(
        symbol,
        date,
        phaseName,
        phaseIdx,
        run.slotIndex,
        anonymizedResponses,
        priorPhaseSummaries,
      );
      const text = await runProviderText(run.modelName, reviewerSystemPrompt, peerReviewPrompt, options.abortSignal).catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") {
          throw error;
        }
        return `Peer review failed for this reviewer: ${errorToMessage(error)}`;
      });
      run.peerReviewText = text;
      return {
        label: String.fromCharCode(65 + run.slotIndex),
        text,
      };
    }));

    const dissenterCount = modelRuns.filter((item) => item.dissentFlag).length;
    const chairmanPrompt = buildChairmanPrompt(
      symbol,
      date,
      phaseName,
      phaseIdx,
      anonymizedResponses,
      peerReviews,
      priorPhaseSummaries,
    );
    const chairmanCompletion = await runChairmanCompletionWithRetry(
      configuredModels,
      systemPrompt,
      chairmanPrompt,
      options.abortSignal,
    );
    const chairman = chairmanCompletion.modelName;
    const chairmanResult = chairmanCompletion.result;
    const chairmanSummary = [
      `[CHAIRMAN SYNTHESIS — ${chairman}]`,
      chairmanResult.summary,
      chairmanResult.thesisPoints.length > 0
        ? ["Key thesis points:", ...chairmanResult.thesisPoints.map((point) => `- ${point}`)].join("\n")
        : null,
      chairmanResult.risks.length > 0
        ? ["Key risks:", ...chairmanResult.risks.map((risk) => `- ${risk}`)].join("\n")
        : null,
      chairmanResult.providerError ? `Provider error:\n${chairmanResult.providerError}` : null,
      `Council Agreement: ${Math.round(agreementScore * 100)}% | Combined Confidence: ${Math.round(combinedConfidence * 100)}% | Dissenters: ${dissenterCount}/${councilSize}`,
    ].filter((line): line is string => Boolean(line)).join("\n\n");

    modelRuns.push({
      id: randomUUID(),
      phaseEvaluationId: phaseId,
      modelName: chairman,
      slotIndex: councilSize,
      inputSummary: `Chairman synthesis for ${symbol} on ${date} during ${phaseName}`,
      outputText: chairmanSummary,
      peerReviewText: null,
      confidence: chairmanResult.confidence,
      isChairman: true,
      dissentFlag: false,
      direction: chairmanResult.direction,
      createdAt: new Date().toISOString(),
    });

    const phaseResult: MockPhaseResult = {
      id: phaseId,
      evaluationId,
      phaseName,
      phaseOrder: phaseIdx,
      councilSize,
      modelAssignments: slots,
      chairmanModel: chairman,
      agreementScore,
      precedentConfidence,
      combinedConfidence,
      chairmanSummary,
      dissenterCount,
      graphifyContext:
        phaseIdx === 0
          ? `[GRAPHIFY CONTEXT] Historical precedent confidence for ${symbol}: ${Math.round(precedentConfidence * 100)}%.`
          : null,
      status: "completed",
      createdAt: new Date().toISOString(),
      modelRuns,
    };

    phases.push(phaseResult);
    await options.onPhaseComplete?.(phaseResult);

    priorPhaseSummaries.push({ phaseName, chairmanSummary });
    if (phaseName === "portfolio_manager") {
      portfolioDirections = phaseDirections;
    }
  }

  const portfolioPhase = phases[phases.length - 1];
  const finalAgreement = portfolioPhase.agreementScore;
  const finalCombined = config.agreementWeight * finalAgreement + (1 - config.agreementWeight) * precedentConfidence;
  const finalDecision = deriveFinalDecision(portfolioDirections, finalCombined, config.confidenceThreshold);
  const convictionWindow =
    (finalDecision === "HOLD" || finalDecision === "NO_ACTION") && config.convictionWindowEnabled
      ? generateConvictionWindow(symbol, portfolioDirections)
      : null;
  const finalNarrative = priorPhaseSummaries[priorPhaseSummaries.length - 1]?.chairmanSummary ?? "";

  return {
    phases,
    finalDecision,
    combinedConfidence: finalCombined,
    agreementScore: finalAgreement,
    precedentConfidence,
    executiveSummary: `${symbol} completed ${PHASE_ORDER.length} council phases. Final signal: ${finalDecision}. Combined confidence: ${Math.round(finalCombined * 100)}%.`,
    investmentThesis: finalNarrative || `${symbol} completed a real LLM-backed council run.`,
    keyRisks:
      convictionWindow?.invalidationConditions.join("\n") ||
      "This run used model reasoning only. Live prices, filings, and news feeds are not yet connected.",
    positionSize:
      finalDecision === "BUY"
        ? "Up to 3% of portfolio"
        : finalDecision === "OVERWEIGHT"
          ? "Up to 1.5% of portfolio"
          : "0%",
    stopLossGuidance:
      finalDecision === "BUY" || finalDecision === "OVERWEIGHT"
        ? "Use a defined stop based on thesis invalidation and price structure."
        : "No active long position recommended.",
    timeHorizon:
      finalDecision === "BUY" || finalDecision === "OVERWEIGHT"
        ? "1-6 months"
        : "Reassess after a new catalyst or new information.",
    convictionWindow,
  };
}
