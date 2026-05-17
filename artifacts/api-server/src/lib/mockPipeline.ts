import { randomUUID } from "crypto";
import { createHash } from "crypto";

// ── Available Models ─────────────────────────────────────────────────────────

export const AVAILABLE_MODELS = [
  {
    id: "gpt-4o",
    name: "GPT-4o",
    provider: "OpenAI",
    tier: "deep",
    description: "OpenAI's most capable multimodal model",
  },
  {
    id: "gpt-4o-mini",
    name: "GPT-4o Mini",
    provider: "OpenAI",
    tier: "quick",
    description: "Fast, cost-efficient OpenAI model",
  },
  {
    id: "claude-3-5-sonnet",
    name: "Claude 3.5 Sonnet",
    provider: "Anthropic",
    tier: "deep",
    description: "Anthropic's highest-capability model",
  },
  {
    id: "claude-3-haiku",
    name: "Claude 3 Haiku",
    provider: "Anthropic",
    tier: "quick",
    description: "Anthropic's fastest model",
  },
  {
    id: "gemini-1.5-pro",
    name: "Gemini 1.5 Pro",
    provider: "Google",
    tier: "deep",
    description: "Google's most capable model with long context",
  },
  {
    id: "gemini-flash",
    name: "Gemini Flash",
    provider: "Google",
    tier: "quick",
    description: "Google's fast inference model",
  },
  {
    id: "grok-3",
    name: "Grok-3",
    provider: "xAI",
    tier: "deep",
    description: "xAI's flagship reasoning model",
  },
  {
    id: "deepseek-r1",
    name: "DeepSeek R1",
    provider: "DeepSeek",
    tier: "deep",
    description: "DeepSeek's reasoning model",
  },
];

export const DEFAULT_COUNCIL_MODELS = [
  "gpt-4o",
  "claude-3-5-sonnet",
  "gemini-1.5-pro",
  "grok-3",
  "deepseek-r1",
];

// ── Phase Definitions ─────────────────────────────────────────────────────────

export const PHASE_ORDER = [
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

export type PhaseType = (typeof PHASE_ORDER)[number];

export const COUNCIL_ROLES = [
  {
    name: "Contrarian",
    description:
      "Actively looks for what is wrong, missing, fragile, or likely to fail. Its job is to surface the fatal flaw or hidden downside case.",
  },
  {
    name: "First Principles Thinker",
    description:
      "Strips away assumptions and asks what problem is actually being solved. Its job is to rebuild the analysis from base drivers instead of inherited narratives.",
  },
  {
    name: "Expansionist",
    description:
      "Looks for upside, adjacent opportunities, overlooked catalysts, and what could be bigger than consensus expects.",
  },
  {
    name: "Outsider",
    description:
      "Evaluates only what is in front of it with fresh eyes. Its job is to catch expert blind spots, confusing claims, and assumptions insiders may miss.",
  },
  {
    name: "Executor",
    description:
      "Focuses on what can actually be done next. Its job is to translate the analysis into practical action, timing, and implementation constraints.",
  },
];

export function getCouncilRole(slotIndex: number) {
  return COUNCIL_ROLES[slotIndex] ?? {
    name: `Council member ${slotIndex + 1}`,
    description: "Provides an independent council perspective.",
  };
}

// ── Content Hash ──────────────────────────────────────────────────────────────

export function computeContentHash(symbol: string, date: string): string {
  return createHash("sha256")
    .update(`${symbol}:${date}:v1`)
    .digest("hex")
    .substring(0, 16);
}

// ── Slot Assignment ───────────────────────────────────────────────────────────

export function assignCouncilSlots(
  configuredModels: string[],
  councilSize = 5
): string[] {
  if (configuredModels.length === 0) {
    return DEFAULT_COUNCIL_MODELS.slice(0, councilSize);
  }
  const modelPool = [...configuredModels];
  for (let index = modelPool.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [modelPool[index], modelPool[swapIndex]] = [modelPool[swapIndex], modelPool[index]];
  }
  const slots: string[] = [];
  for (let i = 0; i < councilSize; i++) {
    slots.push(modelPool[i % modelPool.length]);
  }
  return slots;
}

// ── Chairman Rotation ─────────────────────────────────────────────────────────

const chairmanCounters: Record<string, number> = {};

export function selectChairmanSlotIndex(
  slots: string[],
  phaseKey: string,
  rotate: boolean
): number {
  if (!rotate) return 0;
  const count = chairmanCounters[phaseKey] ?? 0;
  const chairmanSlotIndex = count % slots.length;
  chairmanCounters[phaseKey] = count + 1;
  return chairmanSlotIndex;
}

export function selectChairman(
  slots: string[],
  phaseKey: string,
  rotate: boolean
): string {
  return slots[selectChairmanSlotIndex(slots, phaseKey, rotate)];
}

// ── Mock Content Generators ───────────────────────────────────────────────────

type Direction = "bullish" | "bearish" | "neutral";

const SECTOR_CONTEXT: Record<string, string> = {
  NVDA: "semiconductor and AI infrastructure",
  AAPL: "consumer electronics and services",
  TSLA: "electric vehicles and energy",
  MSFT: "cloud computing and enterprise software",
  AMZN: "e-commerce and cloud services",
  GOOGL: "digital advertising and cloud",
  META: "social media and AR/VR",
  BTC: "cryptocurrency and digital assets",
  ETH: "smart contract blockchain",
  default: "technology",
};

function getSector(symbol: string): string {
  return SECTOR_CONTEXT[symbol.toUpperCase()] ?? SECTOR_CONTEXT.default;
}

function pickDirection(
  modelName: string,
  phaseName: PhaseType,
  symbol: string,
  seed: number
): Direction {
  const hash = modelName.charCodeAt(0) + phaseName.length + seed;
  const val = ((hash * 1103515245 + 12345) & 0x7fffffff) % 100;
  if (val < 55) return "bullish";
  if (val < 80) return "neutral";
  return "bearish";
}

function randomConfidence(
  base: number,
  variance: number,
  seed: number
): number {
  const jitter = ((seed * 1664525 + 1013904223) & 0xffffff) / 0xffffff;
  return Math.min(0.99, Math.max(0.4, base + (jitter - 0.5) * variance));
}

// ── Phase Output Templates ────────────────────────────────────────────────────

const PHASE_PROMPTS: Record<
  PhaseType,
  (
    model: string,
    symbol: string,
    direction: Direction,
    sector: string
  ) => string
> = {
  fundamentals: (m, s, d, sec) => `[${m}] Fundamental Analysis — ${s}

P/E Ratio vs Sector: ${d === "bullish" ? `Trading at discount to peers in ${sec}` : d === "bearish" ? "Elevated valuation relative to sector" : `In-line with ${sec} sector median`}
Revenue Growth (YoY): ${d === "bullish" ? "+23.4% — accelerating" : d === "bearish" ? "+4.2% — decelerating" : "+12.1% — stable"}
Gross Margin: ${d === "bullish" ? "68.3% — expanding" : d === "bearish" ? "52.1% — compressing" : "61.4% — stable"}
FCF Yield: ${d === "bullish" ? "4.8% — strong cash generation" : d === "bearish" ? "1.2% — limited FCF generation" : "3.1% — adequate"}
Debt/EBITDA: ${d === "bullish" ? "0.8x — conservatively leveraged" : d === "bearish" ? "3.2x — elevated leverage risk" : "1.6x — manageable"}
Insider Ownership: ${d === "bullish" ? "12.3% — strong alignment" : d === "bearish" ? "1.1% — low alignment" : "4.7% — moderate"}

Assessment: ${d === "bullish" ? `${s} demonstrates compelling fundamental quality in the ${sec} space. Revenue acceleration and expanding margins suggest pricing power. Recommend further investigation for long position.` : d === "bearish" ? `${s} shows signs of fundamental deterioration. Decelerating growth and margin compression are concerning. Current valuation does not reflect these risks.` : `${s} shows mixed fundamental signals. Growth is stable but not exceptional. Monitor for catalyst before initiating.`}

Confidence: ${d === "bullish" ? "High" : d === "bearish" ? "Medium-High" : "Medium"}`,

  market_technical: (m, s, d, _sec) => `[${m}] Technical Analysis — ${s}

RSI (14): ${d === "bullish" ? "42 — approaching oversold, setup forming" : d === "bearish" ? "71 — overbought, reversal risk" : "55 — neutral momentum"}
MACD: ${d === "bullish" ? "Bullish crossover on daily, signal line turning up" : d === "bearish" ? "Bearish divergence, histogram declining" : "Flat, no clear momentum signal"}
Bollinger Bands: ${d === "bullish" ? "Price near lower band — mean reversion setup" : d === "bearish" ? "Price above upper band — extended" : "Price at midline — indecision"}
Volume Profile: ${d === "bullish" ? "Rising volume on up days, declining on pullbacks — accumulation" : d === "bearish" ? "Distribution pattern — institutional selling detected" : "Below average volume — market waiting"}
50/200 SMA: ${d === "bullish" ? "Golden cross confirmed 3 weeks ago" : d === "bearish" ? "Death cross recently formed" : "Price between 50 and 200 SMA — watch for resolution"}
Support/Resistance: ${d === "bullish" ? "Strong support at $XXX, clean breakout above resistance" : d === "bearish" ? "Rejected at major resistance, support levels tested" : "Range-bound between support and resistance"}

Technical Verdict: ${d === "bullish" ? `${s} shows constructive technical setup. Entry on pullback to support with defined stop below recent swing low.` : d === "bearish" ? `${s} technical picture deteriorating. Multiple warning signals coexisting.` : `${s} lacks directional conviction. Wait for break of current range before committing.`}`,

  news: (m, s, d, sec) => `[${m}] News & Macro Analysis — ${s}

Recent Headlines:
${d === "bullish" ? `• ${s} beats earnings estimates by 12% — reported 3 days ago\n• Major contract win in ${sec} sector announced\n• Analyst upgrades: 4 upgrades in past 2 weeks\n• Management reaffirms full-year guidance` : d === "bearish" ? `• ${s} misses revenue estimates — guidance cut\n• Key executive departure raises succession concerns\n• Regulatory investigation announced in EU market\n• Sector headwinds: ${sec} spending slowdown reported` : `• ${s} reports in-line earnings — no surprises\n• Mixed analyst sentiment: 2 upgrades, 2 downgrades\n• Industry conference attendance was positive\n• Macro environment neutral for ${sec}`}

Macro Environment:
${d === "bullish" ? "Risk-on sentiment. Fed signals pause. Credit spreads tightening. Dollar weakness supports international revenue." : d === "bearish" ? "Risk-off environment. Yield curve inverted. Credit spreads widening. Dollar strength headwind." : "Mixed signals. Fed in data-dependent mode. Market pricing soft landing scenario."}

News Score: ${d === "bullish" ? "Strongly Positive" : d === "bearish" ? "Negative" : "Neutral"}`,

  social_sentiment: (m, s, d, _sec) => `[${m}] Social Sentiment Analysis — ${s}

Reddit (r/investing, r/stocks, r/wallstreetbets):
${d === "bullish" ? `Sentiment: Very positive (82% bullish posts)\nDiscussion volume: 340% above 30-day average\nKey themes: earnings beat, growth story intact, accumulation dips` : d === "bearish" ? `Sentiment: Negative (61% bearish posts)\nDiscussion volume: 180% above average — driven by concerns\nKey themes: guidance cut, executive drama, "dead money"` : `Sentiment: Mixed (52% bullish / 48% bearish)\nDiscussion volume: Near average levels\nKey themes: Waiting for catalyst, range-bound chop`}

X / Twitter (Financial Influencers):
${d === "bullish" ? "Trending positively among institutional-focused accounts. Notable mentions from respected macro analysts." : d === "bearish" ? "Several prominent accounts flagging fundamental concerns. Short thesis gaining traction." : "Low engagement from influential accounts. Not a current focus."}

Options Market Sentiment:
${d === "bullish" ? "Put/Call ratio: 0.62 (bullish). Options flow: Heavy call buying in next 30 days. IV relatively contained." : d === "bearish" ? "Put/Call ratio: 1.34 (bearish). Protective puts being accumulated. IV elevated — fear present." : "Put/Call ratio: 0.91 (neutral). Balanced options activity."}

Sentiment Score: ${d === "bullish" ? "Positive (76/100)" : d === "bearish" ? "Negative (31/100)" : "Neutral (52/100)"}`,

  bull_research: (m, s, d, sec) => `[${m}] Bull Research Case — ${s}

${d === "bearish" ? "[CHALLENGING POSITION — This model is assigned to construct the strongest possible bull case despite mixed signals]" : ""}

Primary Thesis:
${s} operates in the ${sec} space with structural tailwinds that are multi-year in duration. The market is underpricing the long-term earnings power at current levels.

Bull Arguments:
1. TAM Expansion: The addressable market in ${sec} is expanding at 18-25% CAGR through 2027. ${s} is well-positioned to capture disproportionate share.
2. Competitive Moat: ${s}'s technology advantages create switching costs that protect long-term margin structure.
3. Earnings Leverage: Operating leverage in the model means revenue growth translates to amplified EPS growth.
4. Valuation Support: On a forward P/E basis, the stock is ${d === "bullish" ? "attractively priced relative to its growth rate (PEG < 1)" : "not demanding when accounting for the quality premium and growth duration"}.
5. Catalyst Path: ${d === "bullish" ? "Near-term catalysts including earnings, product launches, and potential M&A activity" : "Medium-term re-rating catalyst is the upcoming product cycle and market share gains"}.

Bull Conviction: ${d === "bullish" ? "High — multiple confirming signals" : "Moderate — longer time horizon required"}`,

  bear_research: (m, s, d, sec) => `[${m}] Bear Research Case — ${s}

${d === "bullish" ? "[CHALLENGING POSITION — Constructing strongest bear case despite positive signals]" : ""}

Bear Thesis:
The consensus bull case for ${s} ignores several meaningful risks that could impair the investment thesis over the next 6-12 months.

Bear Arguments:
1. Valuation Risk: ${d === "bearish" ? `${s} trades at a significant premium to fair value. Any guidance miss will be met with severe multiple compression.` : `Even at current levels, the stock requires perfect execution. Margin for error is thin.`}
2. Competitive Threats: ${sec} space is attracting well-capitalized entrants who could compress ${s}'s margins and market share.
3. Macro Sensitivity: The business model has more macro exposure than consensus appreciates — a slowdown in ${sec} spending disproportionately impacts ${s}.
4. Execution Risk: Management has a mixed track record of meeting multi-year targets.
5. Technical Deterioration: ${d === "bearish" ? "Price action confirms the fundamental concerns. Institutional distribution is occurring." : "Even bulls must acknowledge the chart is not supportive of the thesis near term."}

Bear Conviction: ${d === "bearish" ? "High — multiple warning flags" : "Moderate — primarily a valuation and timing concern"}`,

  trader: (m, s, d, _sec) => `[${m}] Trader Synthesis — ${s}

Review of Analyst Inputs:
- Fundamentals: ${d === "bullish" ? "Positive" : d === "bearish" ? "Negative" : "Mixed"}
- Technical: ${d === "bullish" ? "Constructive setup" : d === "bearish" ? "Deteriorating" : "Range-bound"}
- News Flow: ${d === "bullish" ? "Favorable" : d === "bearish" ? "Headwinds" : "Neutral"}
- Sentiment: ${d === "bullish" ? "Positive" : d === "bearish" ? "Negative" : "Neutral"}

Research Team Output:
- Bull Case Strength: ${d === "bullish" ? "Strong" : d === "neutral" ? "Moderate" : "Weak"}
- Bear Case Strength: ${d === "bearish" ? "Strong" : d === "neutral" ? "Moderate" : "Weak"}

Trade Decision:
Direction: ${d === "bullish" ? "LONG" : d === "bearish" ? "SHORT/AVOID" : "NO NEW POSITION"}
Sizing: ${d === "bullish" ? "Full position — high conviction setup" : d === "bearish" ? "Avoid or reduce existing exposure" : "Wait for clearer signal before adding risk"}
Entry: ${d === "bullish" ? "Current levels or pullback to support" : d === "bearish" ? "N/A — not initiating long" : "Wait for directional confirmation"}
Risk Management: ${d === "bullish" ? "Stop below recent swing low. 2:1 minimum risk/reward." : d === "bearish" ? "Monitor for further deterioration." : "Reassess after next catalyst event."}

Trader Confidence: ${d === "bullish" ? "High" : d === "bearish" ? "Medium-High" : "Low — insufficient edge"}`,

  risk_management: (m, s, d, _sec) => `[${m}] Risk Assessment — ${s}

Portfolio Risk Metrics:
Volatility (30-day realized): ${d === "bullish" ? "18.4% — manageable" : d === "bearish" ? "34.2% — elevated" : "23.1% — moderate"}
Beta to SPY: ${d === "bullish" ? "1.18 — moderate market sensitivity" : d === "bearish" ? "1.62 — high market sensitivity" : "1.31 — above-average sensitivity"}
Liquidity: ${d === "bullish" ? "Excellent — $2.4B ADV, tight bid/ask" : d === "bearish" ? "Adequate — $800M ADV, some slippage risk at size" : "Good — $1.5B ADV"}

Key Risks:
1. Market Risk: ${d === "bullish" ? "Manageable — position size calibrated to portfolio vol budget" : d === "bearish" ? "HIGH — current market environment amplifies single-name risk" : "Moderate — beta exposure within policy limits"}
2. Event Risk: ${d === "bullish" ? "Positive event catalyst expected — risk is asymmetric to upside" : d === "bearish" ? "Earnings risk elevated — guidance track record poor" : "Neutral — no imminent high-impact events"}
3. Correlation Risk: ${d === "bullish" ? "Low — this position diversifies portfolio" : d === "bearish" ? "High — correlated with other book risk" : "Moderate"}
4. Tail Risk: ${d === "bullish" ? "Contained — max loss defined with stop" : d === "bearish" ? "Elevated — asymmetric downside possible" : "Moderate — monitor closely"}

Risk Management Recommendation:
${d === "bullish" ? "Approve trade. Position size: up to 3% of portfolio. Hard stop at -8% from entry." : d === "bearish" ? "Do not initiate. Reduce existing exposure if any. Wait for risk to abate." : "No new exposure. Current watchlist — re-evaluate after next catalyst."}`,

  portfolio_manager: (m, s, d, _sec) => `[${m}] Portfolio Manager Final Assessment — ${s}

Executive Summary:
${d === "bullish" ? `${s} presents a compelling risk-adjusted opportunity. The convergence of positive fundamental momentum, constructive technical setup, favorable news flow, and bullish sentiment creates a high-probability setup. The council has reached strong consensus on the bullish thesis.` : d === "bearish" ? `${s} does not meet our investment criteria at this time. Multiple council members have identified significant headwinds across fundamental, technical, and sentiment dimensions. Risk management has flagged elevated portfolio risk if a long position is initiated.` : `${s} is not actionable at this time. The evidence is balanced between bull and bear cases, and the confidence threshold has not been met. A premature position risks capital in an uncertain setup.`}

Investment Decision:
Signal: ${d === "bullish" ? "BUY" : d === "bearish" ? "SELL / NO ACTION" : "HOLD / NO ACTION"}
Conviction: ${d === "bullish" ? "High" : d === "bearish" ? "High" : "Low"}
Position Size: ${d === "bullish" ? "Full (up to 3% of portfolio)" : d === "bearish" ? "Zero" : "N/A"}
Time Horizon: ${d === "bullish" ? "3-6 months" : d === "bearish" ? "N/A" : "Reassess in 4-6 weeks"}

Five-Tier Rating: ${d === "bullish" ? "BUY" : d === "bearish" ? "UNDERWEIGHT" : "HOLD"}`,
};

// ── Agreement Score ────────────────────────────────────────────────────────────

function computeAgreementScore(directions: Direction[]): number {
  const counts: Record<Direction, number> = {
    bullish: 0,
    bearish: 0,
    neutral: 0,
  };
  for (const d of directions) counts[d]++;
  const max = Math.max(...Object.values(counts));
  return max / directions.length;
}

// ── Final Decision ─────────────────────────────────────────────────────────────

function deriveFinalDecision(
  portfolioDirections: Direction[],
  combinedConfidence: number,
  threshold: number
): string {
  const counts: Record<Direction, number> = {
    bullish: 0,
    bearish: 0,
    neutral: 0,
  };
  for (const d of portfolioDirections) counts[d]++;

  if (combinedConfidence < threshold) {
    const dominant =
      counts.bullish > counts.bearish
        ? "bullish"
        : counts.bearish > counts.bullish
          ? "bearish"
          : "neutral";
    if (dominant === "neutral") return "NO_ACTION";
    return "HOLD";
  }

  const dominant =
    counts.bullish > counts.bearish
      ? "bullish"
      : counts.bearish > counts.bullish
        ? "bearish"
        : "neutral";

  if (dominant === "bullish") {
    return combinedConfidence >= 0.97 ? "BUY" : "OVERWEIGHT";
  }
  if (dominant === "bearish") {
    return combinedConfidence >= 0.97 ? "SELL" : "UNDERWEIGHT";
  }
  return "HOLD";
}

// ── Conviction Window ─────────────────────────────────────────────────────────

function generateConvictionWindow(
  symbol: string,
  _date: string,
  decision: string,
  portfolioDirections: Direction[]
) {
  const bullish = portfolioDirections.filter((d) => d === "bullish").length;
  const bearish = portfolioDirections.filter((d) => d === "bearish").length;
  const expectedSignal = bullish >= bearish ? "BUY" : "SELL";

  const now = new Date();
  const earliest = new Date(now);
  earliest.setDate(earliest.getDate() + 10);
  const mostLikely = new Date(now);
  mostLikely.setDate(mostLikely.getDate() + 21);
  const latest = new Date(now);
  latest.setDate(latest.getDate() + 45);
  const recheck = new Date(now);
  recheck.setDate(recheck.getDate() + 9);

  return {
    earliestDate: earliest.toISOString().split("T")[0],
    mostLikelyDate: mostLikely.toISOString().split("T")[0],
    latestDate: latest.toISOString().split("T")[0],
    expectedSignal,
    signalConfidence: 0.68 + Math.random() * 0.15,
    keyCatalysts: [
      `${symbol} quarterly earnings release — needs to beat EPS estimate by >3%`,
      `RSI must reclaim 55 level with volume confirmation`,
      `Macro: Fed policy statement must signal pause or cut`,
      `Sector rotation into growth must sustain for 5+ trading days`,
    ],
    invalidationConditions: [
      `Break below 200-day moving average invalidates bullish thesis`,
      `VIX above 35 defers all new position entries`,
      `Guidance cut exceeding 10% triggers immediate re-evaluation`,
    ],
    scheduledRecheckDate: recheck.toISOString().split("T")[0],
  };
}

// ── Main Mock Pipeline ─────────────────────────────────────────────────────────

export interface PipelineRunConfig {
  confidenceThreshold: number;
  agreementWeight: number;
  phaseModelConfigs: Array<{ phase: string; models: string[] }>;
  chairmanRotation: boolean;
  chairmanRotationScope: string;
  maxDebateRounds: number;
  convictionWindowEnabled: boolean;
}

export interface MockPhaseResult {
  id: string;
  evaluationId: string;
  phaseName: string;
  phaseOrder: number;
  councilSize: number;
  modelAssignments: string[];
  chairmanModel: string;
  agreementScore: number;
  precedentConfidence: number;
  combinedConfidence: number;
  chairmanSummary: string;
  dissenterCount: number;
  graphifyContext: string | null;
  status: string;
  createdAt: string;
  modelRuns: MockModelRun[];
}

export interface MockModelRun {
  id: string;
  phaseEvaluationId: string;
  modelName: string;
  slotIndex: number;
  inputSummary: string;
  outputText: string;
  peerReviewText: string | null;
  confidence: number;
  isChairman: boolean;
  dissentFlag: boolean;
  direction: string | null;
  createdAt: string;
}

export interface MockPipelineResult {
  phases: MockPhaseResult[];
  finalDecision: string;
  combinedConfidence: number;
  agreementScore: number;
  precedentConfidence: number;
  executiveSummary: string;
  investmentThesis: string;
  keyRisks: string;
  positionSize: string;
  stopLossGuidance: string;
  timeHorizon: string;
  convictionWindow: object | null;
}

export function runMockPipeline(
  evaluationId: string,
  symbol: string,
  date: string,
  config: PipelineRunConfig,
  precedentConfidence: number
): MockPipelineResult {
  const sector = getSector(symbol);
  const seedBase = symbol.charCodeAt(0) + new Date(date).getTime() / 86400000;
  const phases: MockPhaseResult[] = [];

  let allDirections: Direction[] = [];
  let portfolioDirections: Direction[] = [];

  for (let phaseIdx = 0; phaseIdx < PHASE_ORDER.length; phaseIdx++) {
    const phaseName = PHASE_ORDER[phaseIdx];
    const phaseConfig = config.phaseModelConfigs.find(
      (p) => p.phase === phaseName
    );
    const configuredModels =
      phaseConfig?.models ?? DEFAULT_COUNCIL_MODELS;
    const slots = assignCouncilSlots(configuredModels, 5);

    const chairmanSlotIndex = selectChairmanSlotIndex(
      slots,
      `${symbol}:${phaseName}`,
      config.chairmanRotation
    );
    const chairman = slots[chairmanSlotIndex];

    const modelRuns: MockModelRun[] = [];
    const phaseDirections: Direction[] = [];
    const phaseId = randomUUID();

    for (let slotIdx = 0; slotIdx < slots.length; slotIdx++) {
      const modelName = slots[slotIdx];
      const councilRole = getCouncilRole(slotIdx);
      const direction = pickDirection(
        modelName,
        phaseName,
        symbol,
        seedBase + phaseIdx * 7 + slotIdx
      );
      phaseDirections.push(direction);
      const conf = randomConfidence(
        0.75,
        0.2,
        seedBase + phaseIdx * 13 + slotIdx
      );
      const isChairman = slotIdx === chairmanSlotIndex;

      const outputFn = PHASE_PROMPTS[phaseName];
      const output = outputFn(modelName, symbol, direction, sector);

      modelRuns.push({
        id: randomUUID(),
        phaseEvaluationId: phaseId,
        modelName,
        slotIndex: slotIdx,
        inputSummary: `${councilRole.name} analysis for ${symbol} on ${date} during ${phaseName}`,
        outputText: output,
        peerReviewText: null,
        confidence: conf,
        isChairman,
        dissentFlag: false,
        direction,
        createdAt: new Date().toISOString(),
      });
    }

    // Peer review pass
    const majorityDir = phaseDirections.reduce(
      (acc, d) => {
        acc[d] = (acc[d] ?? 0) + 1;
        return acc;
      },
      {} as Record<Direction, number>
    );
    const dominant = (
      Object.entries(majorityDir) as [Direction, number][]
    ).sort((a, b) => b[1] - a[1])[0][0];

    for (const run of modelRuns) {
      const isDissident = run.direction !== dominant;
      run.dissentFlag = isDissident;
      run.peerReviewText = [
        `Strongest response: The anonymized response closest to the ${dominant} council direction has the strongest support because it aligns across more evidence dimensions.`,
        `Biggest blind spot: The ${isDissident ? "dissenting" : "consensus"} view may underweight ${dominant === "bullish" ? "execution and valuation risk" : dominant === "bearish" ? "positive catalyst risk" : "a decisive directional catalyst"}.`,
        "What all responses missed: The council should explicitly state what new evidence would invalidate this phase view.",
      ].join("\n");
    }

    const agreementScore = computeAgreementScore(phaseDirections);
    const phaseConfidence = randomConfidence(
      0.7 + agreementScore * 0.2,
      0.1,
      seedBase + phaseIdx
    );
    const combined =
      config.agreementWeight * agreementScore +
      (1 - config.agreementWeight) * precedentConfidence;

    const dissenterCount = modelRuns.filter((r) => r.dissentFlag).length;
    const chairmanModelRun = modelRuns.find((r) => r.isChairman) ?? modelRuns[0];
    const chairmanSummary = `[CHAIRMAN SYNTHESIS — ${chairman}]\n\nAfter reviewing shuffled anonymized council analyses:\n\n${chairmanModelRun.outputText}\n\nCouncil Agreement: ${Math.round(agreementScore * 100)}% | Combined Confidence: ${Math.round(combined * 100)}% | Dissenters: ${dissenterCount}/5`;

    const graphifyContext =
      phaseIdx === 0
        ? `[GRAPHIFY CONTEXT] Precedent data for ${symbol}: ${Math.round(precedentConfidence * 100)}% of similar setups produced correct outcomes. Last evaluated ${Math.floor(Math.random() * 30) + 5} days ago. Dominant pattern: ${dominant} resolution in comparable market regime.`
        : null;

    phases.push({
      id: phaseId,
      evaluationId,
      phaseName,
      phaseOrder: phaseIdx,
      councilSize: 5,
      modelAssignments: slots,
      chairmanModel: chairman,
      agreementScore,
      precedentConfidence,
      combinedConfidence: combined,
      chairmanSummary,
      dissenterCount,
      graphifyContext,
      status: "completed",
      createdAt: new Date().toISOString(),
      modelRuns,
    });

    allDirections.push(...phaseDirections);
    if (phaseName === "portfolio_manager") {
      portfolioDirections = phaseDirections;
    }
  }

  // Final combined metrics from portfolio manager phase
  const portfolioPhase = phases[phases.length - 1];
  const finalAgreement = portfolioPhase.agreementScore;
  const finalCombined =
    config.agreementWeight * finalAgreement +
    (1 - config.agreementWeight) * precedentConfidence;

  const finalDecision = deriveFinalDecision(
    portfolioDirections,
    finalCombined,
    config.confidenceThreshold
  );

  const dir =
    portfolioDirections.filter((d) => d === "bullish").length >
    portfolioDirections.filter((d) => d === "bearish").length
      ? "bullish"
      : portfolioDirections.filter((d) => d === "bearish").length >
          portfolioDirections.filter((d) => d === "bullish").length
        ? "bearish"
        : "neutral";

  const convictionWindow =
    (finalDecision === "HOLD" || finalDecision === "NO_ACTION") &&
    config.convictionWindowEnabled
      ? generateConvictionWindow(symbol, date, finalDecision, portfolioDirections)
      : null;

  return {
    phases,
    finalDecision,
    combinedConfidence: finalCombined,
    agreementScore: finalAgreement,
    precedentConfidence,
    executiveSummary: `${symbol} has been evaluated across all ${PHASE_ORDER.length} pipeline phases by a ${finalAgreement > 0.8 ? "strongly aligned" : "moderately aligned"} council. Final signal: ${finalDecision} with ${Math.round(finalCombined * 100)}% combined confidence.`,
    investmentThesis:
      dir === "bullish"
        ? `${symbol} presents a compelling long opportunity driven by fundamental strength, positive technical setup, and favorable sentiment. The LLM Council reached ${Math.round(finalAgreement * 100)}% agreement across models.`
        : dir === "bearish"
          ? `${symbol} shows multiple deteriorating signals across fundamental, technical, and sentiment dimensions. The council recommends avoiding or reducing exposure.`
          : `${symbol} lacks sufficient directional conviction. The bull and bear cases are evenly matched. A HOLD or NO ACTION decision preserves optionality while awaiting a clearer catalyst.`,
    keyRisks:
      dir === "bullish"
        ? `1. Macro deterioration could reverse the positive momentum\n2. Execution risk on upcoming product roadmap\n3. Competitive pressure from well-funded entrants`
        : `1. Further downside if support levels break\n2. Sentiment can deteriorate faster than fundamentals recover\n3. Stop-loss execution risk in illiquid conditions`,
    positionSize:
      finalDecision === "BUY"
        ? "Up to 3% of portfolio"
        : finalDecision === "OVERWEIGHT"
          ? "Up to 1.5% of portfolio"
          : "0%",
    stopLossGuidance:
      finalDecision === "BUY" || finalDecision === "OVERWEIGHT"
        ? "Place stop at -8% below entry. Review position if RSI drops below 40."
        : "No active position — monitor for re-entry opportunity.",
    timeHorizon:
      finalDecision === "BUY"
        ? "3-6 months"
        : finalDecision === "OVERWEIGHT"
          ? "6-12 months"
          : "N/A — reassess after next catalyst",
    convictionWindow,
  };
}
