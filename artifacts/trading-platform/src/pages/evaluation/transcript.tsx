import { useParams } from "wouter";
import { Link } from "wouter";
import {
  useGetEvaluationTranscript,
  useListEvaluations,
  getGetEvaluationTranscriptQueryKey,
  getListEvaluationsQueryKey,
} from "@workspace/api-client-react";
import { motion } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ChevronLeft, Copy, Crown, Flame, CheckCircle } from "lucide-react";
import { useState } from "react";
import { format } from "date-fns";
import { cleanReportText } from "@/lib/report-text";
import { getCouncilRole, getProviderLabel } from "@/lib/council-roles";

const PHASE_LABELS: Record<string, string> = {
  fundamentals: "PHASE 1 — FUNDAMENTALS",
  market_technical: "PHASE 2 — MARKET TECHNICAL",
  news: "PHASE 3 — NEWS FLOW",
  social_sentiment: "PHASE 4 — SOCIAL SENTIMENT",
  bull_research: "PHASE 5 — BULL RESEARCH",
  bear_research: "PHASE 6 — BEAR RESEARCH",
  trader: "PHASE 7 — TRADER SYNTHESIS",
  risk_management: "PHASE 8 — RISK MANAGEMENT",
  portfolio_manager: "PHASE 9 — PORTFOLIO MANAGER",
};

const SIGNAL_COLORS: Record<string, string> = {
  BUY: "text-green-400 bg-green-400/10 border-green-400/40",
  OVERWEIGHT: "text-teal-400 bg-teal-400/10 border-teal-400/40",
  HOLD: "text-amber-400 bg-amber-400/10 border-amber-400/40",
  NO_ACTION: "text-zinc-400 bg-zinc-400/10 border-zinc-400/30",
  UNDERWEIGHT: "text-orange-400 bg-orange-400/10 border-orange-400/40",
  SELL: "text-red-400 bg-red-400/10 border-red-400/40",
  ABSTAIN: "text-slate-400 bg-slate-400/10 border-slate-400/30",
};

export default function Transcript() {
  const { symbol } = useParams<{ symbol: string }>();
  const [copied, setCopied] = useState(false);
  const upperSymbol = symbol?.toUpperCase() ?? "";

  const { data: listData } = useListEvaluations(
    { symbol: upperSymbol, limit: 1 },
    { query: { queryKey: getListEvaluationsQueryKey({ symbol: upperSymbol, limit: 1 }) } }
  );
  const latestId = listData?.items[0]?.id ?? "";

  const { data: transcript, isLoading } = useGetEvaluationTranscript(
    latestId,
    { query: { enabled: !!latestId, queryKey: getGetEvaluationTranscriptQueryKey(latestId) } }
  );

  function handleCopy() {
    if (!transcript) return;
    const text = transcript.phases.map(phase => {
      const models = phase.modelRuns.map(r =>
        `  [${r.modelName}${r.isChairman ? " — CHAIRMAN" : ""}${r.dissentFlag ? " — DISSENT" : ""}]\n  Role: ${getCouncilRole(phase.phaseName, r.slotIndex)} | Direction: ${r.direction ?? "N/A"} | Confidence: ${Math.round(r.confidence * 100)}%\n\n${cleanReportText(r.outputText)}\n\n${r.peerReviewText ? `  PEER REVIEW:\n${r.peerReviewText}\n` : ""}`
      ).join("\n  ---\n\n");
      return `${"=".repeat(80)}\n${PHASE_LABELS[phase.phaseName] ?? phase.phaseName}\nAgreement: ${Math.round(phase.agreementScore * 100)}% | Confidence: ${Math.round(phase.combinedConfidence * 100)}%\n${"=".repeat(80)}\n\n${models}\n\nCHAIRMAN SYNTHESIS:\n${cleanReportText(phase.chairmanSummary)}`;
    }).join("\n\n");

    const header = `TRADING RESEARCH TRANSCRIPT\nSymbol: ${transcript.symbol} | Date: ${transcript.date}\nGenerated: ${format(new Date(transcript.generatedAt), "yyyy-MM-dd HH:mm:ss")}\nFinal Decision: ${transcript.finalDecision ?? "N/A"} | Combined Confidence: ${Math.round((transcript.combinedConfidence ?? 0) * 100)}%\n${"=".repeat(80)}\n\n`;

    navigator.clipboard.writeText(header + text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (isLoading) {
    return (
      <div className="p-6 space-y-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-32 bg-secondary/30 animate-pulse rounded" />
        ))}
      </div>
    );
  }

  if (!transcript) {
    return (
      <div className="p-6 flex flex-col items-center justify-center h-full gap-4">
        <p className="text-sm font-mono text-muted-foreground">No transcript available for {upperSymbol}.</p>
        <Button variant="outline" size="sm" className="font-mono text-xs" asChild>
          <Link href={`/evaluate/${upperSymbol}`}><ChevronLeft className="h-3 w-3 mr-1" />BACK</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="p-6 h-full overflow-auto space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" className="font-mono text-xs" asChild>
            <Link href={`/evaluate/${upperSymbol}`}><ChevronLeft className="h-3 w-3 mr-1" />BACK</Link>
          </Button>
          <Separator orientation="vertical" className="h-4" />
          <div>
            <h1 className="text-xl font-mono font-bold tracking-tight">{upperSymbol} — FULL TRANSCRIPT</h1>
            <p className="text-xs font-mono text-muted-foreground">
              Generated: {format(new Date(transcript.generatedAt), "yyyy-MM-dd HH:mm:ss")} — 9 Phases — 45 Model Runs
            </p>
          </div>
        </div>
        <Button
          size="sm"
          className="font-mono text-xs"
          onClick={handleCopy}
          data-testid="button-copy-transcript"
        >
          {copied ? <><CheckCircle className="h-3 w-3 mr-1.5" />COPIED</> : <><Copy className="h-3 w-3 mr-1.5" />COPY ALL</>}
        </Button>
      </div>

      {/* Final Decision Banner */}
      {transcript.finalDecision && (
        <Card className={`border ${SIGNAL_COLORS[transcript.finalDecision]?.split(" ")[2] ?? "border-border/50"}`}>
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-mono text-muted-foreground tracking-wider">FINAL COUNCIL DECISION</p>
                <p className={`text-2xl font-mono font-bold mt-1 ${SIGNAL_COLORS[transcript.finalDecision]?.split(" ")[0] ?? ""}`}>
                  {transcript.finalDecision}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs font-mono text-muted-foreground">COMBINED CONFIDENCE</p>
                <p className="text-2xl font-mono font-bold text-primary">
                  {Math.round((transcript.combinedConfidence ?? 0) * 100)}%
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Phase Transcripts */}
      <div className="space-y-6">
        {transcript.phases.map((phase, phaseIdx) => (
          <motion.div
            key={phase.phaseName}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: phaseIdx * 0.05 }}
          >
            <Card className="border-border/50">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="font-mono text-sm tracking-wider text-primary">
                    {PHASE_LABELS[phase.phaseName] ?? phase.phaseName.toUpperCase()}
                  </CardTitle>
                  <div className="flex items-center gap-3 text-xs font-mono text-muted-foreground">
                    <span>AGREE: <span className="text-foreground">{Math.round(phase.agreementScore * 100)}%</span></span>
                    <span>CONF: <span className="text-foreground">{Math.round(phase.combinedConfidence * 100)}%</span></span>
                    <span>CHAIR: <span className="text-primary">{phase.chairmanModel}</span></span>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-0 space-y-3">
                {/* Model Runs */}
                <div className="space-y-3">
                  {phase.modelRuns.map((run, runIdx) => (
                    <div
                      key={run.id}
                      className={`border-l-2 pl-3 ${run.isChairman ? "border-primary" : run.dissentFlag ? "border-red-400" : "border-border"}`}
                      data-testid={`transcript-run-${phaseIdx}-${runIdx}`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-mono font-bold text-foreground">{run.modelName}</span>
                        <span className="text-xs font-mono text-muted-foreground">({getProviderLabel(run.modelName)})</span>
                        <span className="text-xs font-mono text-primary/80">ROLE: {getCouncilRole(phase.phaseName, run.slotIndex)}</span>
                        {run.isChairman && (
                          <span className="flex items-center gap-0.5 text-xs font-mono text-primary">
                            <Crown className="h-2.5 w-2.5" />CHAIRMAN
                          </span>
                        )}
                        {run.dissentFlag && (
                          <span className="flex items-center gap-0.5 text-xs font-mono text-red-400">
                            <Flame className="h-2.5 w-2.5" />DISSENT
                          </span>
                        )}
                        {run.direction && (
                          <span className={`text-xs font-mono ${run.direction === "bullish" ? "text-green-400" : run.direction === "bearish" ? "text-red-400" : "text-amber-400"}`}>
                            [{run.direction.toUpperCase()}]
                          </span>
                        )}
                        <span className="text-xs font-mono text-muted-foreground">CONF: {Math.round(run.confidence * 100)}%</span>
                      </div>
                      <p className="text-xs font-mono text-foreground/75 whitespace-pre-line leading-relaxed">
                        {cleanReportText(run.outputText)}
                      </p>
                      {run.peerReviewText && (
                        <div className="mt-2 pt-2 border-t border-border/30">
                          <p className="text-xs font-mono text-muted-foreground italic">
                            PEER REVIEW: {run.peerReviewText}
                          </p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Chairman Summary */}
                <Separator />
                <div className="bg-primary/5 border border-primary/20 p-3">
                  <p className="text-xs font-mono text-primary tracking-wider mb-2 flex items-center gap-1.5">
                    <Crown className="h-3 w-3" />CHAIRMAN SYNTHESIS — {phase.chairmanModel}
                  </p>
                  <p className="text-xs font-mono text-foreground/80 whitespace-pre-line leading-relaxed">
                    {cleanReportText(phase.chairmanSummary)}
                  </p>
                </div>

                {/* Graphify Context */}
                {phase.graphifyContext && (
                  <div className="bg-zinc-900/50 border border-zinc-700/50 p-3">
                    <p className="text-xs font-mono text-zinc-400 tracking-wider mb-1">GRAPHIFY CONTEXT</p>
                    <p className="text-xs font-mono text-zinc-400/80">{phase.graphifyContext}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
