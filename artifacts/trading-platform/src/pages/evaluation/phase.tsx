import { useState } from "react";
import { useParams } from "wouter";
import { Link } from "wouter";
import {
  useGetEvaluationPhases,
  useGetPhaseModelRuns,
  useListEvaluations,
  getGetEvaluationPhasesQueryKey,
  getGetPhaseModelRunsQueryKey,
  getListEvaluationsQueryKey,
} from "@workspace/api-client-react";
import { motion, AnimatePresence } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ChevronLeft, Crown, Flame, TrendingUp, TrendingDown, Minus, ChevronDown, ChevronUp } from "lucide-react";
import { SiOpenai, SiAnthropic, SiGoogle, SiMeta } from "react-icons/si";
import { cleanReportText } from "@/lib/report-text";
import { getCouncilRoleDetails, getProviderInitials, getProviderLabel } from "@/lib/council-roles";

const PROVIDER_ICONS: Record<string, React.ReactNode> = {
  OpenAI: <SiOpenai className="h-3.5 w-3.5" />,
  Anthropic: <SiAnthropic className="h-3.5 w-3.5" />,
  Google: <SiGoogle className="h-3.5 w-3.5" />,
  xAI: <span className="text-xs font-bold font-mono">X</span>,
  DeepSeek: <span className="text-xs font-bold font-mono">DS</span>,
};

const DIRECTION_CONFIG: Record<string, { color: string; icon: React.ReactNode }> = {
  bullish: { color: "text-green-400", icon: <TrendingUp className="h-3 w-3" /> },
  bearish: { color: "text-red-400", icon: <TrendingDown className="h-3 w-3" /> },
  neutral: { color: "text-amber-400", icon: <Minus className="h-3 w-3" /> },
};

const PHASE_LABELS: Record<string, string> = {
  fundamentals: "FUNDAMENTALS",
  market_technical: "MARKET TECHNICAL",
  news: "NEWS FLOW",
  social_sentiment: "SOCIAL SENTIMENT",
  bull_research: "BULL RESEARCH",
  bear_research: "BEAR RESEARCH",
  trader: "TRADER SYNTHESIS",
  risk_management: "RISK MANAGEMENT",
  portfolio_manager: "PORTFOLIO MANAGER",
};

function providerIcon(provider: string): React.ReactNode {
  return PROVIDER_ICONS[provider] ?? <span className="text-xs font-bold font-mono">{getProviderInitials(provider)}</span>;
}

function ModelCard({ run, index, phaseName }: {
  run: {
    id: string; modelName: string; slotIndex: number; outputText: string;
    peerReviewText?: string | null; confidence: number; isChairman: boolean;
    dissentFlag: boolean; direction?: string | null;
  };
  index: number;
  phaseName: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [reviewExpanded, setReviewExpanded] = useState(false);
  const provider = getProviderLabel(run.modelName);
  const role = getCouncilRoleDetails(phaseName, run.slotIndex);
  const dir = run.direction ? DIRECTION_CONFIG[run.direction] : null;
  const confPct = Math.round(run.confidence * 100);
  const confColor = confPct >= 80 ? "text-green-400" : confPct >= 60 ? "text-amber-400" : "text-red-400";

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.08 }}
      className={`border transition-all ${run.isChairman ? "border-primary/50 bg-primary/5" : run.dissentFlag ? "border-red-400/30 bg-red-400/5" : "border-border/50 bg-card"}`}
      data-testid={`card-model-${run.modelName}-${run.slotIndex}`}
    >
      {/* Card Header */}
      <div className="p-4 space-y-3">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">{providerIcon(provider)}</span>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-mono font-bold text-sm">{run.modelName}</span>
                {run.isChairman && (
                  <span className="flex items-center gap-0.5 text-xs font-mono text-primary">
                    <Crown className="h-3 w-3" />CHAIR
                  </span>
                )}
                {run.dissentFlag && (
                  <span className="flex items-center gap-0.5 text-xs font-mono text-red-400">
                    <Flame className="h-3 w-3" />DISSENT
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-muted-foreground">
                <span>{provider} - SLOT {run.slotIndex + 1}</span>
                <span className="text-primary/80">ROLE: {role.name}</span>
              </div>
              <p className="mt-1 max-w-xl text-xs font-mono text-muted-foreground/80 leading-relaxed">
                {role.description}
              </p>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            {dir && (
              <span className={`flex items-center gap-1 text-xs font-mono font-bold ${dir.color}`}>
                {dir.icon}{run.direction?.toUpperCase()}
              </span>
            )}
            <span className={`text-xs font-mono font-bold ${confColor}`}>CONF: {confPct}%</span>
            <div className="w-16 h-1 bg-zinc-800 rounded-full overflow-hidden">
              <motion.div
                className={`h-full rounded-full ${confPct >= 80 ? "bg-green-400" : confPct >= 60 ? "bg-amber-400" : "bg-red-400"}`}
                initial={{ width: 0 }}
                animate={{ width: `${confPct}%` }}
                transition={{ delay: index * 0.08 + 0.3, duration: 0.4 }}
              />
            </div>
          </div>
        </div>

        {/* Output Text */}
        <div className="space-y-1">
          <div className="text-xs font-mono text-muted-foreground tracking-wider">ANALYSIS OUTPUT</div>
          <div className={`text-xs font-mono text-foreground/80 leading-relaxed whitespace-pre-line ${!expanded ? "line-clamp-4" : ""}`}>
            {cleanReportText(run.outputText)}
          </div>
          <button
            onClick={() => setExpanded(!expanded)}
            className="flex items-center gap-1 text-xs font-mono text-muted-foreground hover:text-primary transition-colors"
            data-testid={`button-expand-output-${run.slotIndex}`}
          >
            {expanded ? <><ChevronUp className="h-3 w-3" />COLLAPSE</> : <><ChevronDown className="h-3 w-3" />EXPAND</>}
          </button>
        </div>
      </div>

      {/* Peer Review */}
      {run.peerReviewText && (
        <div className="border-t border-border/30 px-4 py-2">
          <button
            onClick={() => setReviewExpanded(!reviewExpanded)}
            className="flex items-center gap-1.5 text-xs font-mono text-muted-foreground hover:text-primary transition-colors w-full"
            data-testid={`button-expand-review-${run.slotIndex}`}
          >
            {reviewExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            PEER REVIEW {run.dissentFlag ? "(DISSENT ACKNOWLEDGED)" : "(CONSENSUS CONFIRMED)"}
          </button>
          <AnimatePresence>
            {reviewExpanded && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden"
              >
                <p className="text-xs font-mono text-foreground/70 mt-2 leading-relaxed italic">
                  {run.peerReviewText}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </motion.div>
  );
}

export default function Phase() {
  const { symbol, phase } = useParams<{ symbol: string; phase: string }>();
  const upperSymbol = symbol?.toUpperCase() ?? "";

  const { data: listData } = useListEvaluations(
    { symbol: upperSymbol, limit: 1 },
    { query: { queryKey: getListEvaluationsQueryKey({ symbol: upperSymbol, limit: 1 }) } }
  );
  const latestId = listData?.items[0]?.id ?? "";

  const { data: phases } = useGetEvaluationPhases(
    latestId,
    { query: { enabled: !!latestId, queryKey: getGetEvaluationPhasesQueryKey(latestId) } }
  );

  const { data: modelRuns, isLoading } = useGetPhaseModelRuns(
    latestId,
    phase ?? "",
    { query: { enabled: !!latestId && !!phase, queryKey: getGetPhaseModelRunsQueryKey(latestId, phase ?? "") } }
  );

  const phaseData = phases?.find(p => p.phaseName === phase);

  return (
    <div className="p-6 h-full overflow-auto space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" className="font-mono text-xs" asChild>
            <Link href={`/evaluate/${upperSymbol}`}>
              <ChevronLeft className="h-3 w-3 mr-1" />BACK
            </Link>
          </Button>
          <Separator orientation="vertical" className="h-4" />
          <div>
            <h1 className="text-xl font-mono font-bold tracking-tight">
              {upperSymbol} — {PHASE_LABELS[phase ?? ""] ?? phase?.toUpperCase()}
            </h1>
            <p className="text-xs font-mono text-muted-foreground">
              {phaseData?.councilSize ?? modelRuns?.length ?? 5}-Model LLM Council - Anonymous Peer Review
            </p>
          </div>
        </div>
      </div>

      {/* Phase Metrics */}
      {phaseData && (
        <div className="grid grid-cols-4 gap-3">
          {[
            { label: "AGREEMENT", value: `${Math.round((phaseData.agreementScore ?? 0) * 100)}%` },
            { label: "CONFIDENCE", value: `${Math.round((phaseData.combinedConfidence ?? 0) * 100)}%` },
            { label: "DISSENTERS", value: `${phaseData.dissenterCount}/${phaseData.councilSize ?? modelRuns?.length ?? 5}` },
            { label: "CHAIRMAN", value: phaseData.chairmanModel.split("-")[0].toUpperCase() },
          ].map(m => (
            <Card key={m.label} className="border-border/50">
              <CardContent className="pt-3 pb-3">
                <p className="text-xs font-mono text-muted-foreground tracking-wider">{m.label}</p>
                <p className={`text-lg font-mono font-bold ${m.label === "DISSENTERS" && (phaseData.dissenterCount ?? 0) > 0 ? "text-red-400" : "text-primary"}`}>
                  {m.value}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Chairman Summary */}
      {phaseData?.chairmanSummary && (
        <Card className="border-primary/30 bg-primary/5">
          <CardHeader className="pb-2">
            <CardTitle className="font-mono text-xs tracking-wider text-primary flex items-center gap-2">
              <Crown className="h-3 w-3" />CHAIRMAN SYNTHESIS — {phaseData.chairmanModel}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <p className="text-xs font-mono text-foreground/80 whitespace-pre-line leading-relaxed">
              {cleanReportText(phaseData.chairmanSummary)}
            </p>
          </CardContent>
        </Card>
      )}

      {/* Model Council Grid */}
      <div>
        <h2 className="font-mono text-xs tracking-wider text-muted-foreground mb-3">MODEL COUNCIL - {modelRuns?.length ?? phaseData?.councilSize ?? 0} ACTIVE SLOTS</h2>
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="h-48 bg-secondary/30 animate-pulse rounded" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {modelRuns?.map((run, i) => (
              <ModelCard key={run.id} run={run} index={i} phaseName={phase ?? ""} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
