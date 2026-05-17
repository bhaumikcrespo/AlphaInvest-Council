import { useState } from "react";
import { useParams, useLocation } from "wouter";
import {
  useGetEvaluation,
  useGetEvaluationPhases,
  useListEvaluations,
  useCreateEvaluation,
  getGetEvaluationQueryKey,
  getGetEvaluationPhasesQueryKey,
  getListEvaluationsQueryKey,
  getCheckFreshnessQueryKey,
  useCheckFreshness,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  RefreshCw, ChevronRight, Shield, TrendingUp, TrendingDown,
  Crown, Flame, Clock, Target, AlertTriangle, BookOpen, FileText, Download,
} from "lucide-react";
import { format } from "date-fns";
import { cleanReportText } from "@/lib/report-text";

const PHASE_ORDER = [
  "fundamentals", "market_technical", "news", "social_sentiment",
  "bull_research", "bear_research", "trader", "risk_management", "portfolio_manager",
];

const PHASE_LABELS: Record<string, string> = {
  fundamentals: "FUNDAMENTALS",
  market_technical: "MKT TECHNICAL",
  news: "NEWS FLOW",
  social_sentiment: "SENTIMENT",
  bull_research: "BULL CASE",
  bear_research: "BEAR CASE",
  trader: "TRADER",
  risk_management: "RISK MGMT",
  portfolio_manager: "PORT. MGR",
};

const SIGNAL_CONFIG: Record<string, { color: string; bg: string; border: string; label: string }> = {
  BUY: { color: "text-green-400", bg: "bg-green-400/10", border: "border-green-400/40", label: "BUY" },
  OVERWEIGHT: { color: "text-teal-400", bg: "bg-teal-400/10", border: "border-teal-400/40", label: "OVERWEIGHT" },
  HOLD: { color: "text-amber-400", bg: "bg-amber-400/10", border: "border-amber-400/40", label: "HOLD" },
  NO_ACTION: { color: "text-zinc-400", bg: "bg-zinc-400/10", border: "border-zinc-400/30", label: "NO ACTION" },
  UNDERWEIGHT: { color: "text-orange-400", bg: "bg-orange-400/10", border: "border-orange-400/40", label: "UNDERWEIGHT" },
  SELL: { color: "text-red-400", bg: "bg-red-400/10", border: "border-red-400/40", label: "SELL" },
  ABSTAIN: { color: "text-slate-400", bg: "bg-slate-400/10", border: "border-slate-400/30", label: "ABSTAIN" },
};

function ConfidenceGauge({ value, size = "md" }: { value: number; size?: "sm" | "md" | "lg" }) {
  const pct = Math.round(value * 100);
  const r = size === "lg" ? 38 : size === "md" ? 28 : 20;
  const strokeWidth = size === "lg" ? 5 : 4;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference - (pct / 100) * circumference;
  const color = pct >= 90 ? "#4ade80" : pct >= 70 ? "#fbbf24" : pct >= 50 ? "#fb923c" : "#f87171";
  const svgSize = (r + strokeWidth) * 2 + 4;

  return (
    <div className="flex flex-col items-center gap-0.5">
      <svg width={svgSize} height={svgSize} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={svgSize / 2} cy={svgSize / 2} r={r} fill="none" stroke="#27272a" strokeWidth={strokeWidth} />
        <motion.circle
          cx={svgSize / 2} cy={svgSize / 2} r={r}
          fill="none" stroke={color} strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          strokeLinecap="round"
        />
      </svg>
      <span className={`font-mono font-bold ${size === "lg" ? "text-lg" : size === "md" ? "text-sm" : "text-xs"}`} style={{ color }}>
        {pct}%
      </span>
    </div>
  );
}

function PhaseNode({
  phase, index, isLast, evaluationStatus, controlsDisabled, onClick, onControl,
}: {
  phase: { phaseName: string; agreementScore: number | null | undefined; combinedConfidence: number | null | undefined; dissenterCount: number | undefined; chairmanModel: string | undefined; chairmanDirection?: string | null; status?: string };
  index: number;
  isLast: boolean;
  evaluationStatus?: string;
  controlsDisabled?: boolean;
  onClick?: () => void;
  onControl?: (phaseName: string, action: "stop" | "resume" | "reevaluate") => void;
}) {
  const isPending = phase.status === "pending";
  const isPipelineRunning = evaluationStatus === "running" || evaluationStatus === "pending";
  const isPipelinePaused = evaluationStatus === "paused";
  const conf = phase.combinedConfidence ?? 0;
  const agree = phase.agreementScore ?? 0;
  const confPct = Math.round(conf * 100);
  const agreePct = Math.round(agree * 100);
  const confColor = confPct >= 80 ? "text-green-400" : confPct >= 60 ? "text-amber-400" : "text-red-400";

  return (
    <div className="flex items-center">
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: index * 0.07 }}
        onClick={onClick}
        className={`flex-shrink-0 w-40 border transition-all group p-3 ${isPending
            ? "border-border/30 bg-card/50 opacity-60 cursor-default"
            : "border-border/60 hover:border-primary/60 bg-card hover:bg-primary/5 cursor-pointer"
          }`}
        data-testid={`phase-node-${phase.phaseName}`}
      >
        <div className="text-xs font-mono font-bold text-muted-foreground group-hover:text-primary transition-colors tracking-wider mb-2">
          {PHASE_LABELS[phase.phaseName] ?? phase.phaseName.toUpperCase()}
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-muted-foreground">AGREE</span>
            <span className="text-xs font-mono text-foreground">{isPending ? "—" : `${agreePct}%`}</span>
          </div>
          <div className="h-0.5 bg-zinc-800 rounded-full overflow-hidden">
            <motion.div
              className={`h-full rounded-full ${agreePct >= 80 ? "bg-green-400" : agreePct >= 60 ? "bg-amber-400" : "bg-red-400"}`}
              initial={{ width: 0 }}
              animate={{ width: isPending ? "0%" : `${agreePct}%` }}
              transition={{ delay: index * 0.07 + 0.3, duration: 0.5 }}
            />
          </div>
          <div className="flex items-center justify-between">
            <span className={`text-xs font-mono font-bold ${isPending ? "text-muted-foreground" : confColor}`}>{isPending ? "PENDING" : `${confPct}%`}</span>
            {(phase.dissenterCount ?? 0) > 0 && (
              <span className="text-xs font-mono text-red-400 flex items-center gap-0.5">
                <Flame className="h-2.5 w-2.5" />{phase.dissenterCount}
              </span>
            )}
          </div>
          <div className="text-xs font-mono text-muted-foreground truncate" title={phase.chairmanModel ?? ""}>
            <Crown className="h-2.5 w-2.5 inline text-primary mr-0.5" />
            {isPending ? "awaiting phase" : (phase.chairmanModel ?? "—").split("-").slice(0, 2).join("-")}
          </div>
          <div className="flex items-center justify-between pt-0.5">
            <span className="text-[10px] font-mono text-muted-foreground">CHAIRMAN</span>
            <span className={`text-[10px] font-mono font-bold ${!isPending && phase.chairmanDirection ? SIGNAL_CONFIG[phase.chairmanDirection.toUpperCase()]?.color ?? "text-muted-foreground" : "text-muted-foreground"}`}>
              {isPending ? "—" : (phase.chairmanDirection?.toUpperCase() ?? "—")}
            </span>
          </div>
          <div className="flex gap-1 pt-1">
            {isPipelineRunning && (
              <button
                type="button"
                disabled={controlsDisabled}
                onClick={(event) => {
                  event.stopPropagation();
                  onControl?.(phase.phaseName, "stop");
                }}
                className="border border-red-400/40 px-1.5 py-0.5 text-[10px] font-mono text-red-300 hover:bg-red-400/10 disabled:opacity-40"
              >
                STOP
              </button>
            )}
            {isPipelinePaused && (
              <button
                type="button"
                disabled={controlsDisabled}
                onClick={(event) => {
                  event.stopPropagation();
                  onControl?.(phase.phaseName, "resume");
                }}
                className="border border-green-400/40 px-1.5 py-0.5 text-[10px] font-mono text-green-300 hover:bg-green-400/10 disabled:opacity-40"
              >
                RESUME
              </button>
            )}
            {!isPipelineRunning && (
              <button
                type="button"
                disabled={controlsDisabled}
                onClick={(event) => {
                  event.stopPropagation();
                  onControl?.(phase.phaseName, "reevaluate");
                }}
                className="border border-primary/40 px-1.5 py-0.5 text-[10px] font-mono text-primary hover:bg-primary/10 disabled:opacity-40"
              >
                RERUN
              </button>
            )}
          </div>
        </div>
      </motion.div>
      {!isLast && (
        <div className="flex items-center flex-shrink-0">
          <div className="w-4 h-px bg-border/60" />
          <ChevronRight className="h-3 w-3 text-border/60 flex-shrink-0" />
          <div className="w-1 h-px bg-border/60" />
        </div>
      )}
    </div>
  );
}

export default function Evaluation() {
  const { symbol } = useParams<{ symbol: string }>();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const [showThesis, setShowThesis] = useState(false);
  const [phaseControlPending, setPhaseControlPending] = useState<string | null>(null);

  const upperSymbol = symbol?.toUpperCase() ?? "";

  // Find latest evaluation for this symbol — fetch once, no polling needed here
  const { data: listData, isLoading: listLoading } = useListEvaluations(
    { symbol: upperSymbol, limit: 1 },
    {
      query: {
        queryKey: getListEvaluationsQueryKey({ symbol: upperSymbol, limit: 1 }),
      },
    }
  );

  const latestId = listData?.items[0]?.id;
  const latestListStatus = listData?.items[0]?.status;
  const isActive = latestListStatus === "running" || latestListStatus === "pending";

  const { data: evaluation, isLoading: evalLoading } = useGetEvaluation(
    latestId ?? "",
    {
      query: {
        enabled: !!latestId,
        queryKey: getGetEvaluationQueryKey(latestId ?? ""),
        refetchInterval: isActive ? 3000 : false,
      },
    }
  );
  const latestStatus = evaluation?.status;

  const { data: phases, isLoading: phasesLoading } = useGetEvaluationPhases(
    latestId ?? "",
    {
      query: {
        enabled: !!latestId,
        queryKey: getGetEvaluationPhasesQueryKey(latestId ?? ""),
        refetchInterval: isActive ? 3000 : false,
      },
    }
  );

  const { data: freshness } = useCheckFreshness(
    upperSymbol,
    { query: { queryKey: getCheckFreshnessQueryKey(upperSymbol) } }
  );

  const createEvaluation = useCreateEvaluation({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListEvaluationsQueryKey({ symbol: upperSymbol, limit: 1 }) });
        if (latestId) queryClient.invalidateQueries({ queryKey: getGetEvaluationQueryKey(latestId) });
      },
    },
  });

  const isLoading = listLoading || evalLoading;
  const decision = (evaluation?.finalDecision as string | null | undefined) ?? null;
  const sig = decision ? SIGNAL_CONFIG[decision] : null;
  const isMockRun = evaluation?.runMode === "mock" || (evaluation?.executiveSummary ?? "").startsWith("MOCK RUN:");
  const isRunning = latestStatus === "running" || latestStatus === "pending";
  const isPaused = latestStatus === "paused";
  const isFailed = latestStatus === "failed";

  function handleRerun() {
    createEvaluation.mutate({ data: { symbol: upperSymbol, forceRun: true } });
  }

  function navigateToPhase(phaseName: string) {
    setLocation(`/evaluate/${upperSymbol}/phases/${phaseName}`);
  }

  async function handlePhaseControl(phaseName: string, action: "stop" | "resume" | "reevaluate") {
    if (!latestId) return;
    const key = `${phaseName}:${action}`;
    setPhaseControlPending(key);
    try {
      const response = await fetch(`/api/evaluations/${latestId}/phases/${phaseName}/control`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!response.ok) {
        throw new Error(await response.text());
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getListEvaluationsQueryKey({ symbol: upperSymbol, limit: 1 }) }),
        queryClient.invalidateQueries({ queryKey: getGetEvaluationQueryKey(latestId) }),
        queryClient.invalidateQueries({ queryKey: getGetEvaluationPhasesQueryKey(latestId) }),
      ]);
    } finally {
      setPhaseControlPending(null);
    }
  }

  function downloadReport() {
    if (!evaluation) return;
    const lines: string[] = [
      `═══════════════════════════════════════════════════════════════`,
      `  ALPHAINVEST — LLM COUNCIL RESEARCH REPORT`,
      `═══════════════════════════════════════════════════════════════`,
      `  Symbol        : ${evaluation.symbol}`,
      `  Date          : ${evaluation.date}`,
      `  Evaluated At  : ${evaluation.evaluatedAt ?? "—"}`,
      `  Final Signal  : ${evaluation.finalDecision ?? "—"}`,
      `  Confidence    : ${Math.round((evaluation.combinedConfidence ?? 0) * 100)}%`,
      `  Agreement     : ${Math.round((evaluation.agreementScore ?? 0) * 100)}%`,
      `  Precedent     : ${Math.round((evaluation.precedentConfidence ?? 0) * 100)}%`,
      ``,
      `───────────────────────────────────────────────────────────────`,
      `  EXECUTIVE SUMMARY`,
      `───────────────────────────────────────────────────────────────`,
      `  ${cleanReportText(evaluation.executiveSummary) || "N/A"}`,
      ``,
      `───────────────────────────────────────────────────────────────`,
      `  INVESTMENT THESIS`,
      `───────────────────────────────────────────────────────────────`,
      `  ${cleanReportText(evaluation.investmentThesis) || "N/A"}`,
      ``,
      `───────────────────────────────────────────────────────────────`,
      `  KEY RISKS`,
      `───────────────────────────────────────────────────────────────`,
      `  ${cleanReportText(evaluation.keyRisks) || "N/A"}`,
      ``,
      `───────────────────────────────────────────────────────────────`,
      `  POSITION PARAMETERS`,
      `───────────────────────────────────────────────────────────────`,
      `  Position Size : ${evaluation.positionSize ?? "N/A"}`,
      `  Stop-Loss     : ${evaluation.stopLossGuidance ?? "N/A"}`,
      `  Time Horizon  : ${evaluation.timeHorizon ?? "N/A"}`,
    ];

    if (evaluation.convictionWindow) {
      const cw = (evaluation.convictionWindow as unknown) as Record<string, unknown>;
      lines.push(
        ``,
        `───────────────────────────────────────────────────────────────`,
        `  CONVICTION WINDOW`,
        `───────────────────────────────────────────────────────────────`,
        `  Expected Signal : ${String(cw.expectedSignal ?? "—")} (${Math.round(Number(cw.signalConfidence ?? 0) * 100)}% conf)`,
        `  Earliest Date   : ${String(cw.earliestDate ?? "—")}`,
        `  Most Likely     : ${String(cw.mostLikelyDate ?? "—")}`,
        `  Latest Date     : ${String(cw.latestDate ?? "—")}`,
        `  Recheck         : ${String(cw.scheduledRecheckDate ?? "—")}`,
      );
      const catalysts = cw.keyCatalysts as string[] | undefined;
      if (catalysts?.length) {
        lines.push(``, `  CATALYSTS:`);
        catalysts.forEach((c, i) => lines.push(`  ${i + 1}. ${c}`));
      }
      const invalidation = cw.invalidationConditions as string[] | undefined;
      if (invalidation?.length) {
        lines.push(``, `  INVALIDATION CONDITIONS:`);
        invalidation.forEach((c, i) => lines.push(`  ${i + 1}. ${c}`));
      }
    }

    if (orderedPhases.length > 0) {
      lines.push(
        ``,
        `───────────────────────────────────────────────────────────────`,
        `  9-PHASE PIPELINE SUMMARY`,
        `───────────────────────────────────────────────────────────────`,
      );
      orderedPhases.forEach((p, i) => {
        const phaseName = (PHASE_LABELS[p.phaseName] ?? p.phaseName).padEnd(18);
        const agree = String(Math.round((p.agreementScore ?? 0) * 100) + "%").padStart(4);
        const conf = String(Math.round((p.combinedConfidence ?? 0) * 100) + "%").padStart(4);
        lines.push(`  ${String(i + 1).padStart(2)}. ${phaseName}  AGR:${agree}  CONF:${conf}  DISS:${p.dissenterCount}  CHAIR: ${p.chairmanModel}`);
      });
    }

    lines.push(
      ``,
      `═══════════════════════════════════════════════════════════════`,
      `  Generated by ALPHAINVEST LLM Council v1 — ${new Date().toISOString()}`,
      `═══════════════════════════════════════════════════════════════`,
    );

    const content = lines.join("\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${evaluation.symbol}_research_${evaluation.date}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const orderedPhases = PHASE_ORDER
    .map(name => phases?.find(p => p.phaseName === name))
    .filter(Boolean) as NonNullable<typeof phases>[number][];
  const phaseNodes = PHASE_ORDER.map((name) => (
    phases?.find((p) => p.phaseName === name) ?? {
      phaseName: name,
      agreementScore: null,
      combinedConfidence: null,
      dissenterCount: 0,
      chairmanModel: undefined,
      status: "pending",
    }
  ));

  if (isLoading) {
    return (
      <div className="p-6 space-y-4">
        <div className="h-8 w-48 bg-secondary/50 animate-pulse rounded" />
        <div className="h-32 bg-secondary/30 animate-pulse rounded" />
        <div className="h-48 bg-secondary/20 animate-pulse rounded" />
      </div>
    );
  }

  if (!evaluation) {
    return (
      <div className="p-6 flex flex-col items-center justify-center h-full gap-6">
        <div className="text-center space-y-2">
          <h2 className="text-xl font-mono font-bold">{upperSymbol}</h2>
          <p className="text-sm font-mono text-muted-foreground">No evaluation found for this symbol.</p>
        </div>
        <Button
          onClick={() => createEvaluation.mutate({ data: { symbol: upperSymbol } })}
          disabled={createEvaluation.isPending}
          className="font-mono tracking-wider"
          data-testid="button-run-pipeline"
        >
          {createEvaluation.isPending ? <><RefreshCw className="h-3 w-3 animate-spin mr-2" />RUNNING...</> : "RUN PIPELINE"}
        </Button>
      </div>
    );
  }

  return (
    <div className="p-6 h-full overflow-auto space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-mono font-bold tracking-tight">{upperSymbol}</h1>
            {sig && decision && (
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className={`px-3 py-1 border font-mono font-bold text-sm tracking-wider ${sig.color} ${sig.bg} ${sig.border}`}
              >
                {sig.label}
              </motion.div>
            )}
          </div>
          <div className="flex items-center gap-4 text-xs font-mono text-muted-foreground">
            <span>DATE: {evaluation.date}</span>
            <span>EVALUATED: {evaluation.evaluatedAt ? format(new Date(evaluation.evaluatedAt), "yyyy-MM-dd HH:mm:ss") : "—"}</span>
            {freshness && (
              <span className={freshness.state === "fresh" ? "text-green-400" : freshness.state === "stale" ? "text-amber-400" : "text-zinc-500"}>
                ● {freshness.state.toUpperCase()} ({Math.round(freshness.ageMinutes ?? 0)}min)
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0 no-print">
          <Button variant="outline" size="sm" className="font-mono text-xs" asChild>
            <Link href={`/evaluate/${upperSymbol}/transcript`}>
              <FileText className="h-3 w-3 mr-1.5" />TRANSCRIPT
            </Link>
          </Button>
          <Button variant="outline" size="sm" className="font-mono text-xs" asChild>
            <Link href={`/knowledge/${upperSymbol}`}>
              <BookOpen className="h-3 w-3 mr-1.5" />GRAPH
            </Link>
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="font-mono text-xs"
            onClick={downloadReport}
            disabled={!evaluation}
          >
            <Download className="h-3 w-3 mr-1.5" />EXPORT
          </Button>
          <Button
            size="sm"
            className="font-mono text-xs"
            onClick={handleRerun}
            disabled={createEvaluation.isPending}
            data-testid="button-rerun"
          >
            <RefreshCw className={`h-3 w-3 mr-1.5 ${createEvaluation.isPending ? "animate-spin" : ""}`} />
            RERUN
          </Button>
        </div>
      </div>

      {/* Confidence Row */}
      {isRunning && (
        <Card className="border-blue-400/40 bg-blue-400/5">
          <CardContent className="py-3">
            <div className="flex items-center gap-2 text-blue-300">
              <RefreshCw className="h-4 w-4 animate-spin" />
              <span className="text-xs font-mono font-bold tracking-wider">PIPELINE RUNNING</span>
            </div>
            <p className="mt-1 text-xs font-mono text-blue-200/80">
              This symbol is currently being evaluated. You can navigate elsewhere while this page refreshes automatically.
            </p>
          </CardContent>
        </Card>
      )}

      {isPaused && (
        <Card className="border-amber-400/40 bg-amber-400/5">
          <CardContent className="py-3">
            <div className="flex items-center gap-2 text-amber-300">
              <Clock className="h-4 w-4" />
              <span className="text-xs font-mono font-bold tracking-wider">PIPELINE PAUSED</span>
            </div>
            <p className="mt-1 text-xs font-mono text-amber-200/80">
              Resume from any phase, or re-run a completed phase and all downstream phases.
            </p>
          </CardContent>
        </Card>
      )}

      {isFailed && (
        <Card className="border-red-400/40 bg-red-400/5">
          <CardContent className="py-3">
            <div className="flex items-center gap-2 text-red-300">
              <AlertTriangle className="h-4 w-4" />
              <span className="text-xs font-mono font-bold tracking-wider">PIPELINE FAILED</span>
            </div>
            <p className="mt-1 text-xs font-mono text-red-200/80">
              The latest evaluation failed. Rerun the pipeline after checking the API server log for the provider error.
            </p>
          </CardContent>
        </Card>
      )}

      {isMockRun && (
        <Card className="border-amber-400/40 bg-amber-400/5">
          <CardContent className="py-3">
            <div className="flex items-center gap-2 text-amber-300">
              <AlertTriangle className="h-4 w-4" />
              <span className="text-xs font-mono font-bold tracking-wider">SIMULATED MOCK RUN</span>
            </div>
            <p className="mt-1 text-xs font-mono text-amber-200/80">
              This evaluation came from the local mock pipeline, not a live provider API.
            </p>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "COMBINED CONFIDENCE", value: evaluation.combinedConfidence ?? 0 },
          { label: "AGREEMENT SCORE", value: evaluation.agreementScore ?? 0 },
          { label: "PRECEDENT CONFIDENCE", value: evaluation.precedentConfidence ?? 0 },
        ].map(m => (
          <Card key={m.label} className="border-border/50">
            <CardContent className="pt-4 pb-3 flex items-center gap-4">
              <ConfidenceGauge value={m.value} size="md" />
              <div>
                <p className="text-xs font-mono text-muted-foreground tracking-wider">{m.label}</p>
                <p className="text-xs font-mono text-muted-foreground mt-1">
                  {m.value >= 0.95 ? "THRESHOLD MET" : m.value >= 0.7 ? "APPROACHING" : "BELOW THRESHOLD"}
                </p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* 9-Phase Pipeline DAG */}
      <Card className="border-border/50">
        <CardHeader className="pb-3">
          <CardTitle className="font-mono text-sm tracking-wider text-muted-foreground flex items-center gap-2">
            <Target className="h-3 w-3 text-primary" />
            9-PHASE LLM COUNCIL PIPELINE
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {phasesLoading ? (
            <div className="flex gap-2">
              {[...Array(9)].map((_, i) => (
                <div key={i} className="w-36 h-24 bg-secondary/30 animate-pulse rounded" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto pb-2">
              <div className="flex items-center min-w-max">
                {phaseNodes.map((phase, i) => (
                  <PhaseNode
                    key={phase.phaseName}
                    phase={phase as { phaseName: string; agreementScore: number | null | undefined; combinedConfidence: number | null | undefined; dissenterCount: number | undefined; chairmanModel: string | undefined; chairmanDirection?: string | null; status?: string }}
                    index={i}
                    isLast={i === phaseNodes.length - 1}
                    evaluationStatus={latestStatus}
                    controlsDisabled={phaseControlPending !== null}
                    onControl={handlePhaseControl}
                    onClick={phase.status === "pending" ? undefined : () => navigateToPhase(phase.phaseName)}
                  />
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Phase Chairman Summaries */}
      {orderedPhases.some(p => p.chairmanSummary) && (
        <div className="space-y-3">
          <h2 className="font-mono text-xs tracking-wider text-muted-foreground flex items-center gap-2 px-1">
            <Crown className="h-3 w-3 text-primary" /> PHASE SYNTHESIS
          </h2>
          <div className="grid grid-cols-1 gap-3">
            {orderedPhases.filter(p => p.chairmanSummary).map((phase) => (
              <Card key={phase.phaseName} className="border-border/50 bg-card">
                <CardHeader className="pb-2">
                  <CardTitle className="font-mono text-xs tracking-wider text-primary flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      {PHASE_LABELS[phase.phaseName] ?? phase.phaseName.toUpperCase()}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      CHAIRMAN: {phase.chairmanModel}
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  <p className="text-sm font-mono text-foreground/80 whitespace-pre-line leading-relaxed">
                    {cleanReportText(phase.chairmanSummary)}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Executive Summary + Investment Details */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {evaluation.executiveSummary && (
          <Card className="border-border/50">
            <CardHeader className="pb-2">
              <CardTitle className="font-mono text-xs tracking-wider text-muted-foreground flex items-center gap-2">
                <Shield className="h-3 w-3 text-primary" />EXECUTIVE SUMMARY
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <p className="text-sm font-mono text-foreground/80 leading-relaxed">{cleanReportText(evaluation.executiveSummary)}</p>
            </CardContent>
          </Card>
        )}

        <div className="space-y-3">
          {[
            { label: "POSITION SIZE", value: evaluation.positionSize, icon: TrendingUp },
            { label: "STOP-LOSS", value: evaluation.stopLossGuidance, icon: AlertTriangle },
            { label: "TIME HORIZON", value: evaluation.timeHorizon, icon: Clock },
          ].map(item => item.value && (
            <Card key={item.label} className="border-border/50">
              <CardContent className="pt-3 pb-3 flex items-start gap-3">
                <item.icon className="h-3.5 w-3.5 text-primary mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-xs font-mono text-muted-foreground tracking-wider">{item.label}</p>
                  <p className="text-sm font-mono text-foreground mt-0.5">{item.value}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      {/* Investment Thesis */}
      {evaluation.investmentThesis && (
        <Card className="border-border/50">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="font-mono text-xs tracking-wider text-muted-foreground flex items-center gap-2">
                <TrendingUp className="h-3 w-3 text-green-400" />INVESTMENT THESIS
              </CardTitle>
              <button onClick={() => setShowThesis(!showThesis)} className="text-xs font-mono text-muted-foreground hover:text-primary transition-colors">
                {showThesis ? "COLLAPSE" : "EXPAND"}
              </button>
            </div>
          </CardHeader>
          <AnimatePresence>
            {showThesis && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
                <CardContent className="pt-0 space-y-3">
                  <p className="text-sm font-mono text-foreground/80 leading-relaxed">{cleanReportText(evaluation.investmentThesis)}</p>
                  {evaluation.keyRisks && (
                    <>
                      <Separator />
                      <div>
                        <p className="text-xs font-mono text-red-400 tracking-wider mb-2">KEY RISKS</p>
                        <p className="text-sm font-mono text-foreground/80 whitespace-pre-line leading-relaxed">{evaluation.keyRisks}</p>
                      </div>
                    </>
                  )}
                </CardContent>
              </motion.div>
            )}
          </AnimatePresence>
        </Card>
      )}

      {/* Conviction Window */}
      {evaluation.convictionWindow && (
        <Card className="border-amber-400/20 bg-amber-400/5">
          <CardHeader className="pb-2">
            <CardTitle className="font-mono text-xs tracking-wider text-amber-400 flex items-center gap-2">
              <Clock className="h-3 w-3" />CONVICTION WINDOW — HOLD CONDITIONS
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 space-y-3">
            <div className="grid grid-cols-3 gap-3 text-center">
              {[
                { label: "EARLIEST", value: evaluation.convictionWindow.earliestDate },
                { label: "MOST LIKELY", value: evaluation.convictionWindow.mostLikelyDate },
                { label: "LATEST", value: evaluation.convictionWindow.latestDate },
              ].map(d => (
                <div key={d.label} className="border border-amber-400/20 p-2">
                  <p className="text-xs font-mono text-amber-400/70">{d.label}</p>
                  <p className="text-sm font-mono font-bold text-amber-400">{d.value}</p>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono text-muted-foreground">EXPECTED SIGNAL:</span>
              <span className="text-xs font-mono font-bold text-amber-400">{evaluation.convictionWindow.expectedSignal}</span>
              <span className="text-xs font-mono text-muted-foreground">({Math.round(evaluation.convictionWindow.signalConfidence * 100)}% conf)</span>
            </div>
            <div>
              <p className="text-xs font-mono text-green-400/80 tracking-wider mb-1">CATALYSTS</p>
              <ul className="space-y-0.5">
                {evaluation.convictionWindow.keyCatalysts.map((c: string, i: number) => (
                  <li key={i} className="text-xs font-mono text-foreground/70 flex items-start gap-1.5">
                    <span className="text-green-400 flex-shrink-0">▸</span>{c}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-xs font-mono text-red-400/80 tracking-wider mb-1">INVALIDATION CONDITIONS</p>
              <ul className="space-y-0.5">
                {evaluation.convictionWindow.invalidationConditions.map((c: string, i: number) => (
                  <li key={i} className="text-xs font-mono text-foreground/70 flex items-start gap-1.5">
                    <span className="text-red-400 flex-shrink-0">✕</span>{c}
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-xs font-mono text-muted-foreground">
              RECHECK SCHEDULED: <span className="text-amber-400">{evaluation.convictionWindow.scheduledRecheckDate}</span>
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
