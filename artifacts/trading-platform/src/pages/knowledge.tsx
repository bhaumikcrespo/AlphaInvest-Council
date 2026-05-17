import { useState } from "react";
import { useParams } from "wouter";
import { Link } from "wouter";
import {
  useGetEvaluationTranscript,
  useListEvaluations,
  getGetEvaluationTranscriptQueryKey,
  getListEvaluationsQueryKey,
} from "@workspace/api-client-react";
import { motion, AnimatePresence } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  ChevronLeft, Crown, Flame, TrendingUp, TrendingDown,
  Minus, ChevronRight, ArrowRight, Info, BarChart3,
} from "lucide-react";
import { format } from "date-fns";

/* ─── Constants ─────────────────────────────────────────────────────────────── */

const PHASE_ORDER = [
  "fundamentals", "market_technical", "news", "social_sentiment",
  "bull_research", "bear_research", "trader", "risk_management", "portfolio_manager",
];

const PHASE_SHORT: Record<string, string> = {
  fundamentals: "FUND",
  market_technical: "TECH",
  news: "NEWS",
  social_sentiment: "SENT",
  bull_research: "BULL",
  bear_research: "BEAR",
  trader: "TRAD",
  risk_management: "RISK",
  portfolio_manager: "PORT",
};

const PHASE_FULL: Record<string, string> = {
  fundamentals: "01 · FUNDAMENTALS",
  market_technical: "02 · MKT TECHNICAL",
  news: "03 · NEWS FLOW",
  social_sentiment: "04 · SENTIMENT",
  bull_research: "05 · BULL CASE",
  bear_research: "06 · BEAR CASE",
  trader: "07 · TRADER",
  risk_management: "08 · RISK MGMT",
  portfolio_manager: "09 · PORT. MGR",
};

const MODEL_SHORT: Record<string, string> = {
  "gpt-4o": "GPT-4o",
  "gpt-4o-mini": "GPT-mini",
  "claude-3-5-sonnet": "Claude-3.5",
  "claude-3-haiku": "C-Haiku",
  "gemini-1.5-pro": "Gem-1.5",
  "gemini-flash": "Gem-Flash",
  "grok-3": "Grok-3",
  "deepseek-r1": "DeepSeek",
};

const DIRECTION_COLORS: Record<string, { text: string; bg: string; border: string; bar: string }> = {
  bullish:          { text: "text-green-400",  bg: "bg-green-400/10",  border: "border-green-400/40",  bar: "bg-green-400" },
  bearish:          { text: "text-red-400",    bg: "bg-red-400/10",    border: "border-red-400/40",    bar: "bg-red-400" },
  neutral:          { text: "text-amber-400",  bg: "bg-amber-400/10",  border: "border-amber-400/40",  bar: "bg-amber-400" },
  bullish_cautious: { text: "text-teal-400",   bg: "bg-teal-400/10",   border: "border-teal-400/40",   bar: "bg-teal-400" },
  bearish_cautious: { text: "text-orange-400", bg: "bg-orange-400/10", border: "border-orange-400/40", bar: "bg-orange-400" },
};

const SIGNAL_COLORS: Record<string, { text: string; bg: string; border: string }> = {
  BUY:        { text: "text-green-400",  bg: "bg-green-400/15",  border: "border-green-400/50" },
  OVERWEIGHT: { text: "text-teal-400",   bg: "bg-teal-400/15",   border: "border-teal-400/50" },
  HOLD:       { text: "text-amber-400",  bg: "bg-amber-400/15",  border: "border-amber-400/50" },
  NO_ACTION:  { text: "text-zinc-400",   bg: "bg-zinc-400/10",   border: "border-zinc-400/30" },
  UNDERWEIGHT:{ text: "text-orange-400", bg: "bg-orange-400/15", border: "border-orange-400/50" },
  SELL:       { text: "text-red-400",    bg: "bg-red-400/15",    border: "border-red-400/50" },
  ABSTAIN:    { text: "text-slate-400",  bg: "bg-slate-400/10",  border: "border-slate-400/30" },
};

/* ─── Types ──────────────────────────────────────────────────────────────────── */

interface ModelRun {
  id: string;
  modelName: string;
  slotIndex: number;
  direction: string | null;
  confidence: number;
  isChairman: boolean;
  dissentFlag: boolean;
  outputText: string;
  peerReviewText: string | null;
}

interface Phase {
  phaseName: string;
  phaseOrder: number;
  chairmanModel: string;
  chairmanSummary: string;
  agreementScore: number;
  combinedConfidence: number;
  modelRuns: ModelRun[];
  graphifyContext?: string | null;
}

/* ─── Direction Icon ─────────────────────────────────────────────────────────── */

function DirectionIcon({ dir, cls = "h-3 w-3" }: { dir: string | null; cls?: string }) {
  if (!dir) return <Minus className={`${cls} text-zinc-500`} />;
  if (dir.includes("bull")) return <TrendingUp className={`${cls} text-green-400`} />;
  if (dir.includes("bear")) return <TrendingDown className={`${cls} text-red-400`} />;
  return <Minus className={`${cls} text-amber-400`} />;
}

/* ─── Model Cell ─────────────────────────────────────────────────────────────── */

function ModelCell({
  run,
  selected,
  onClick,
}: {
  run: ModelRun;
  selected: boolean;
  onClick: () => void;
}) {
  const conf = Math.round(run.confidence * 100);
  const dc = run.direction ? (DIRECTION_COLORS[run.direction] ?? DIRECTION_COLORS.neutral) : null;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.2 }}
      onClick={onClick}
      className={`
        relative cursor-pointer transition-all border p-1.5 min-w-[106px]
        ${run.isChairman
          ? "border-primary/70 bg-primary/8 hover:bg-primary/15"
          : run.dissentFlag
          ? "border-red-400/40 bg-red-400/5 hover:bg-red-400/10"
          : "border-border/50 bg-zinc-950/60 hover:bg-zinc-900/80"
        }
        ${selected ? "ring-1 ring-primary/60 ring-offset-0" : ""}
      `}
    >
      {/* Top row: model name + icons */}
      <div className="flex items-center justify-between gap-1 mb-1">
        <span className="font-mono text-[10px] font-bold text-foreground/90 truncate">
          {MODEL_SHORT[run.modelName] ?? run.modelName}
        </span>
        <div className="flex items-center gap-0.5 flex-shrink-0">
          {run.isChairman && <Crown className="h-2.5 w-2.5 text-primary" />}
          {run.dissentFlag && <Flame className="h-2.5 w-2.5 text-red-400" />}
        </div>
      </div>

      {/* Direction + Confidence */}
      <div className="flex items-center gap-1">
        {dc ? (
          <span className={`flex items-center gap-0.5 text-[10px] font-mono font-bold px-1 py-0.5 border ${dc.text} ${dc.bg} ${dc.border}`}>
            <DirectionIcon dir={run.direction} cls="h-2 w-2" />
            {run.direction?.substring(0, 4).toUpperCase()}
          </span>
        ) : (
          <span className="text-[10px] font-mono text-muted-foreground">—</span>
        )}
        <span className={`text-[10px] font-mono font-bold ml-auto ${conf >= 80 ? "text-green-400" : conf >= 60 ? "text-amber-400" : "text-red-400"}`}>
          {conf}%
        </span>
      </div>

      {/* Confidence bar */}
      <div className="mt-1 h-0.5 bg-zinc-800 rounded-full overflow-hidden">
        <motion.div
          className={`h-full rounded-full ${conf >= 80 ? "bg-green-400" : conf >= 60 ? "bg-amber-400" : "bg-red-400"}`}
          initial={{ width: 0 }}
          animate={{ width: `${conf}%` }}
          transition={{ duration: 0.5, ease: "easeOut" }}
        />
      </div>
    </motion.div>
  );
}

/* ─── Phase Column ───────────────────────────────────────────────────────────── */

function PhaseColumn({
  phase,
  index,
  isLast,
  allSlots,
  selectedRun,
  onSelect,
}: {
  phase: Phase;
  index: number;
  isLast: boolean;
  allSlots: number[];
  selectedRun: string | null;
  onSelect: (runId: string | null) => void;
}) {
  const conf = Math.round(phase.combinedConfidence * 100);
  const agree = Math.round(phase.agreementScore * 100);
  const dissenterCount = phase.modelRuns.filter(r => r.dissentFlag).length;

  // Build slot map (some phases may have fewer than 5 models)
  const slotMap = new Map(phase.modelRuns.map(r => [r.slotIndex, r]));

  // Majority direction
  const dirCounts: Record<string, number> = {};
  phase.modelRuns.forEach(r => {
    if (r.direction) dirCounts[r.direction] = (dirCounts[r.direction] ?? 0) + 1;
  });
  const majorityDir = Object.entries(dirCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  return (
    <div className="flex items-stretch gap-0">
      <div className="flex flex-col flex-shrink-0 w-28">
        {/* Phase header */}
        <div className={`px-2 py-1.5 border border-border/50 mb-1 ${dissenterCount > 1 ? "bg-red-400/5" : "bg-zinc-900/60"}`}>
          <p className="font-mono text-[10px] text-primary tracking-wider font-bold">{PHASE_SHORT[phase.phaseName] ?? phase.phaseName.toUpperCase()}</p>
          <p className="font-mono text-[10px] text-muted-foreground">{dissenterCount > 0 ? `${dissenterCount} dissent` : "consensus"}</p>
        </div>

        {/* Model cells for each slot */}
        <div className="flex flex-col gap-1 flex-1">
          {allSlots.map(slot => {
            const run = slotMap.get(slot);
            if (!run) {
              return (
                <div key={slot} className="min-h-[68px] border border-border/20 bg-zinc-950/20 flex items-center justify-center">
                  <span className="text-[9px] font-mono text-zinc-700">—</span>
                </div>
              );
            }
            return (
              <ModelCell
                key={run.id}
                run={run}
                selected={selectedRun === run.id}
                onClick={() => onSelect(selectedRun === run.id ? null : run.id)}
              />
            );
          })}
        </div>

        {/* Phase footer: consensus summary */}
        <div className="mt-1 border border-primary/20 bg-primary/5 p-1.5">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-mono text-muted-foreground">AGR</span>
            <span className={`text-[10px] font-mono font-bold ${agree >= 80 ? "text-green-400" : agree >= 60 ? "text-amber-400" : "text-red-400"}`}>{agree}%</span>
          </div>
          <div className="h-0.5 bg-zinc-800 mb-1.5">
            <div
              className={`h-full ${agree >= 80 ? "bg-green-400" : agree >= 60 ? "bg-amber-400" : "bg-red-400"}`}
              style={{ width: `${agree}%` }}
            />
          </div>
          <div className="flex items-center gap-1">
            <DirectionIcon dir={majorityDir} cls="h-2.5 w-2.5" />
            <span className={`text-[10px] font-mono font-bold ${conf >= 80 ? "text-green-400" : conf >= 60 ? "text-amber-400" : "text-red-400"}`}>{conf}%</span>
          </div>
        </div>
      </div>

      {/* Arrow between phases */}
      {!isLast && (
        <div className="flex flex-col items-center justify-center w-5 flex-shrink-0">
          <div className="w-px flex-1 bg-border/30" />
          <ChevronRight className="h-3 w-3 text-border/60 flex-shrink-0" />
          <div className="w-px flex-1 bg-border/30" />
        </div>
      )}
    </div>
  );
}

/* ─── Detail Drawer ──────────────────────────────────────────────────────────── */

function RunDetail({ run, phase, onClose }: { run: ModelRun; phase: Phase; onClose: () => void }) {
  const conf = Math.round(run.confidence * 100);
  const dc = run.direction ? (DIRECTION_COLORS[run.direction] ?? DIRECTION_COLORS.neutral) : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      className="border border-border/60 bg-card mt-4 p-4 space-y-3"
    >
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono font-bold text-sm text-foreground">{run.modelName}</span>
            {run.isChairman && <span className="flex items-center gap-0.5 text-xs font-mono text-primary"><Crown className="h-3 w-3" />CHAIRMAN</span>}
            {run.dissentFlag && <span className="flex items-center gap-0.5 text-xs font-mono text-red-400"><Flame className="h-3 w-3" />DISSENT</span>}
          </div>
          <p className="text-xs font-mono text-muted-foreground mt-0.5">
            {PHASE_FULL[phase.phaseName]} — Slot {run.slotIndex + 1}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {dc && (
            <span className={`flex items-center gap-1 text-xs font-mono font-bold px-2 py-1 border ${dc.text} ${dc.bg} ${dc.border}`}>
              <DirectionIcon dir={run.direction} />
              {run.direction?.toUpperCase()}
            </span>
          )}
          <span className={`text-sm font-mono font-bold ${conf >= 80 ? "text-green-400" : conf >= 60 ? "text-amber-400" : "text-red-400"}`}>{conf}%</span>
          <button onClick={onClose} className="text-xs font-mono text-muted-foreground hover:text-foreground">✕</button>
        </div>
      </div>

      <Separator />

      <div>
        <p className="text-xs font-mono text-muted-foreground tracking-wider mb-1.5">ANALYSIS OUTPUT</p>
        <p className="text-xs font-mono text-foreground/80 leading-relaxed whitespace-pre-line">{run.outputText}</p>
      </div>

      {run.peerReviewText && (
        <>
          <Separator />
          <div>
            <p className="text-xs font-mono text-muted-foreground tracking-wider mb-1.5">PEER REVIEW</p>
            <p className="text-xs font-mono text-foreground/70 leading-relaxed italic">{run.peerReviewText}</p>
          </div>
        </>
      )}
    </motion.div>
  );
}

/* ─── Main Page ──────────────────────────────────────────────────────────────── */

export default function Knowledge() {
  const { symbol } = useParams<{ symbol: string }>();
  const upperSymbol = symbol?.toUpperCase() ?? "";
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

  const { data: listData, isLoading: listLoading } = useListEvaluations(
    { symbol: upperSymbol, limit: 1 },
    { query: { queryKey: getListEvaluationsQueryKey({ symbol: upperSymbol, limit: 1 }) } }
  );

  const latestId = listData?.items[0]?.id ?? "";

  const { data: transcript, isLoading: txLoading } = useGetEvaluationTranscript(
    latestId,
    { query: { enabled: !!latestId, queryKey: getGetEvaluationTranscriptQueryKey(latestId) } }
  );

  const isLoading = listLoading || txLoading;

  // Sort phases in pipeline order
  const orderedPhases: Phase[] = PHASE_ORDER
    .map(name => transcript?.phases.find(p => p.phaseName === name))
    .filter(Boolean) as Phase[];

  // Find the slot clicked
  const allSlots = [0, 1, 2, 3, 4];
  const allRuns: ModelRun[] = orderedPhases.flatMap(p => p.modelRuns);
  const selectedRun = allRuns.find(r => r.id === selectedRunId) ?? null;
  const selectedPhase = selectedRun
    ? orderedPhases.find(p => p.modelRuns.some(r => r.id === selectedRunId)) ?? null
    : null;

  // Stats
  const totalModels = orderedPhases.reduce((s, p) => s + p.modelRuns.length, 0);
  const totalDissenters = orderedPhases.reduce((s, p) => s + p.modelRuns.filter(r => r.dissentFlag).length, 0);
  const avgAgree = orderedPhases.length > 0
    ? Math.round(orderedPhases.reduce((s, p) => s + p.agreementScore, 0) / orderedPhases.length * 100)
    : 0;
  const finalDecision = transcript?.finalDecision ?? null;
  const finalConf = Math.round((transcript?.combinedConfidence ?? 0) * 100);
  const finalSig = finalDecision ? SIGNAL_COLORS[finalDecision] : null;

  // Direction distribution across all model runs
  const dirDist: Record<string, number> = {};
  allRuns.forEach(r => { if (r.direction) dirDist[r.direction] = (dirDist[r.direction] ?? 0) + 1; });

  return (
    <div className="p-6 h-full overflow-auto space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" className="font-mono text-xs" asChild>
            <Link href={`/evaluate/${upperSymbol}`}><ChevronLeft className="h-3 w-3 mr-1" />BACK</Link>
          </Button>
          <div>
            <h1 className="text-xl font-mono font-bold tracking-tight">
              {upperSymbol} — DECISION FLOW
            </h1>
            <p className="text-xs font-mono text-muted-foreground mt-0.5">
              9-Phase LLM Council · {totalModels} model votes · Click any cell to inspect
              {transcript ? ` · ${format(new Date(transcript.generatedAt), "yyyy-MM-dd HH:mm")}` : ""}
            </p>
          </div>
        </div>
        {finalDecision && finalSig && (
          <div className={`flex items-center gap-2 px-3 py-1.5 border font-mono font-bold text-sm ${finalSig.text} ${finalSig.bg} ${finalSig.border}`}>
            FINAL: {finalDecision} · {finalConf}%
          </div>
        )}
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-4 gap-3">
        {[
          { label: "MODEL VOTES", value: totalModels, sub: `${orderedPhases.length} phases × 5 models` },
          { label: "AVG AGREEMENT", value: `${avgAgree}%`, sub: "council consensus" },
          { label: "TOTAL DISSENTERS", value: totalDissenters, sub: "across all phases", warn: totalDissenters > 15 },
          { label: "FINAL CONFIDENCE", value: `${finalConf}%`, sub: finalDecision ?? "N/A" },
        ].map(stat => (
          <Card key={stat.label} className="border-border/50">
            <CardContent className="pt-3 pb-3">
              <p className="text-xs font-mono text-muted-foreground tracking-wider">{stat.label}</p>
              <p className={`text-xl font-mono font-bold mt-0.5 ${stat.warn ? "text-red-400" : "text-primary"}`}>{stat.value}</p>
              <p className="text-xs font-mono text-muted-foreground/70 mt-0.5">{stat.sub}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Direction Distribution */}
      {allRuns.length > 0 && (
        <Card className="border-border/50">
          <CardHeader className="pb-2 pt-3 px-4">
            <CardTitle className="font-mono text-xs tracking-wider text-muted-foreground flex items-center gap-2">
              <BarChart3 className="h-3 w-3 text-primary" />
              MODEL VOTE DISTRIBUTION — {totalModels} total votes across 9 phases
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 px-4 pb-3">
            <div className="flex items-center gap-6">
              {Object.entries(dirDist).sort((a, b) => b[1] - a[1]).map(([dir, cnt]) => {
                const dc = DIRECTION_COLORS[dir] ?? DIRECTION_COLORS.neutral;
                const pct = Math.round((cnt / totalModels) * 100);
                return (
                  <div key={dir} className="flex items-center gap-2">
                    <DirectionIcon dir={dir} />
                    <div>
                      <div className="flex items-center gap-1">
                        <span className={`text-xs font-mono font-bold ${dc.text}`}>{dir.toUpperCase()}</span>
                        <span className="text-xs font-mono text-muted-foreground">({cnt})</span>
                      </div>
                      <div className="w-16 h-1 bg-zinc-800 rounded-full overflow-hidden mt-1">
                        <div className={`h-full rounded-full ${dc.bar}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <span className="text-xs font-mono text-muted-foreground">{pct}%</span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Main Decision Matrix */}
      <Card className="border-border/50">
        <CardHeader className="pb-3 pt-3 px-4">
          <div className="flex items-center justify-between">
            <CardTitle className="font-mono text-xs tracking-wider text-muted-foreground">
              9×5 DECISION MATRIX — PHASES × MODEL SLOTS
            </CardTitle>
            <div className="flex items-center gap-4 text-[10px] font-mono text-muted-foreground">
              <span className="flex items-center gap-1"><Crown className="h-3 w-3 text-primary" />Chairman</span>
              <span className="flex items-center gap-1"><Flame className="h-3 w-3 text-red-400" />Dissent</span>
              <span className="flex items-center gap-1"><TrendingUp className="h-3 w-3 text-green-400" />Bullish</span>
              <span className="flex items-center gap-1"><TrendingDown className="h-3 w-3 text-red-400" />Bearish</span>
              <span className="flex items-center gap-1"><Minus className="h-3 w-3 text-amber-400" />Neutral</span>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0 px-4 pb-4">
          {isLoading ? (
            <div className="h-80 flex items-center justify-center">
              <div className="space-y-2 w-full">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="h-14 bg-secondary/30 animate-pulse rounded" />
                ))}
              </div>
            </div>
          ) : orderedPhases.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-sm font-mono text-muted-foreground">
              No evaluation data found for {upperSymbol}. Run a pipeline first.
            </div>
          ) : (
            <div className="space-y-3">
              {/* Row labels + grid */}
              <div className="flex items-start gap-0">
                {/* Left: slot labels */}
                <div className="flex flex-col flex-shrink-0 w-14 mr-2">
                  <div className="h-[52px]" /> {/* phase header spacer */}
                  {allSlots.map(slot => (
                    <div key={slot} className="flex items-center justify-end pr-2 min-h-[72px]">
                      <span className="text-[10px] font-mono text-muted-foreground/60">S{slot + 1}</span>
                    </div>
                  ))}
                  <div className="h-[54px]" /> {/* footer spacer */}
                </div>

                {/* Phase columns */}
                <div className="flex items-stretch overflow-x-auto pb-2 gap-0 flex-1">
                  {orderedPhases.map((phase, i) => (
                    <PhaseColumn
                      key={phase.phaseName}
                      phase={phase as Phase & { dissenterCount: number }}
                      index={i}
                      isLast={i === orderedPhases.length - 1}
                      allSlots={allSlots}
                      selectedRun={selectedRunId}
                      onSelect={setSelectedRunId}
                    />
                  ))}

                  {/* Arrow to final decision */}
                  <div className="flex items-center flex-shrink-0 px-2">
                    <ArrowRight className="h-4 w-4 text-primary/60" />
                  </div>

                  {/* Final Decision Node */}
                  {finalDecision && finalSig && (
                    <div className={`flex-shrink-0 flex flex-col items-center justify-center w-28 border-2 p-3 ${finalSig.border} ${finalSig.bg}`}>
                      <p className="text-[10px] font-mono text-muted-foreground tracking-wider mb-2">FINAL VERDICT</p>
                      <p className={`text-2xl font-mono font-bold ${finalSig.text}`}>{finalDecision}</p>
                      <p className={`text-sm font-mono font-bold mt-1 ${finalSig.text}`}>{finalConf}%</p>
                      <Separator className="my-2" />
                      <p className="text-[10px] font-mono text-muted-foreground text-center">
                        {orderedPhases[orderedPhases.length - 1]?.chairmanModel ?? "—"}
                      </p>
                      <Crown className="h-3.5 w-3.5 text-primary mt-1" />
                    </div>
                  )}
                </div>
              </div>

              {/* Selected run detail */}
              <AnimatePresence>
                {selectedRun && selectedPhase && (
                  <RunDetail
                    run={selectedRun}
                    phase={selectedPhase}
                    onClose={() => setSelectedRunId(null)}
                  />
                )}
              </AnimatePresence>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Phase Chairman Synthesis Row */}
      {orderedPhases.length > 0 && (
        <Card className="border-border/50">
          <CardHeader className="pb-2 pt-3 px-4">
            <CardTitle className="font-mono text-xs tracking-wider text-muted-foreground flex items-center gap-2">
              <Crown className="h-3 w-3 text-primary" />CHAIRMAN SYNTHESIS — PER PHASE
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0 px-4 pb-4">
            <div className="space-y-2">
              {orderedPhases.map((phase, i) => {
                const conf = Math.round(phase.combinedConfidence * 100);
                const agree = Math.round(phase.agreementScore * 100);
                return (
                  <motion.div
                    key={phase.phaseName}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.04 }}
                    className="flex items-start gap-4 border-l-2 border-primary/20 pl-3 py-1"
                  >
                    <div className="flex-shrink-0 w-20">
                      <p className="text-[10px] font-mono text-primary font-bold">{PHASE_SHORT[phase.phaseName]}</p>
                      <p className="text-[10px] font-mono text-muted-foreground">{phase.chairmanModel?.split("-").slice(0, 2).join("-")}</p>
                      <div className="flex items-center gap-1 mt-1">
                        <span className={`text-[10px] font-mono ${conf >= 80 ? "text-green-400" : conf >= 60 ? "text-amber-400" : "text-red-400"}`}>{conf}%</span>
                        <span className="text-[10px] font-mono text-muted-foreground/60">·</span>
                        <span className="text-[10px] font-mono text-muted-foreground">{agree}%agr</span>
                      </div>
                    </div>
                    <p className="text-xs font-mono text-foreground/75 leading-relaxed flex-1">
                      {phase.chairmanSummary ?? "—"}
                    </p>
                  </motion.div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
