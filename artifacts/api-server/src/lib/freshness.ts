import { db } from "@workspace/db";
import { symbolEvaluationsTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";

export interface FreshnessResult {
  state: "fresh" | "stale" | "not_found" | "force_run";
  lastEvaluationId: string | null;
  lastEvaluatedAt: string | null;
  ageMinutes: number | null;
  ttlMinutes: number;
  contentHashMatch: boolean;
  lastDecision: string | null;
  lastConfidence: number | null;
}

export function getTtlForSymbol(
  symbol: string,
  config: {
    freshnessTtlEquityMinutes: number;
    freshnessTtlCryptoMinutes: number;
    freshnessTtlForexMinutes: number;
  }
): number {
  const upper = symbol.toUpperCase();
  const cryptoSymbols = ["BTC", "ETH", "SOL", "DOGE", "ADA", "XRP", "MATIC"];
  const forexPairs = ["EUR", "GBP", "JPY", "AUD", "CAD"];

  if (cryptoSymbols.some((c) => upper.includes(c))) {
    return config.freshnessTtlCryptoMinutes;
  }
  if (forexPairs.some((f) => upper.includes(f))) {
    return config.freshnessTtlForexMinutes;
  }
  return config.freshnessTtlEquityMinutes;
}

export async function checkFreshness(
  symbol: string,
  currentHash: string,
  forceRun: boolean,
  config: {
    freshnessTtlEquityMinutes: number;
    freshnessTtlCryptoMinutes: number;
    freshnessTtlForexMinutes: number;
  }
): Promise<FreshnessResult> {
  const ttlMinutes = getTtlForSymbol(symbol, config);

  if (forceRun) {
    return {
      state: "force_run",
      lastEvaluationId: null,
      lastEvaluatedAt: null,
      ageMinutes: null,
      ttlMinutes,
      contentHashMatch: false,
      lastDecision: null,
      lastConfidence: null,
    };
  }

  const [latest] = await db
    .select()
    .from(symbolEvaluationsTable)
    .where(eq(symbolEvaluationsTable.symbol, symbol.toUpperCase()))
    .orderBy(desc(symbolEvaluationsTable.requestedAt))
    .limit(1);

  if (
    !latest ||
    latest.status !== "completed"
  ) {
    return {
      state: "not_found",
      lastEvaluationId: null,
      lastEvaluatedAt: null,
      ageMinutes: null,
      ttlMinutes,
      contentHashMatch: false,
      lastDecision: null,
      lastConfidence: null,
    };
  }

  const evaluatedAt = latest.evaluatedAt ?? latest.requestedAt;
  const ageMs = Date.now() - evaluatedAt.getTime();
  const ageMinutes = ageMs / 60000;
  const hashMatch = latest.contentHash === currentHash;
  const isFresh = ageMinutes < ttlMinutes && hashMatch;

  return {
    state: isFresh ? "fresh" : "stale",
    lastEvaluationId: latest.id,
    lastEvaluatedAt: evaluatedAt.toISOString(),
    ageMinutes,
    ttlMinutes,
    contentHashMatch: hashMatch,
    lastDecision: latest.finalDecision ?? null,
    lastConfidence: latest.combinedConfidence ?? null,
  };
}
