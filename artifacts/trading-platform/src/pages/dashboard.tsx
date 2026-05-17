import { useState } from "react";
import { useListEvaluations, useCreateEvaluation, getListEvaluationsQueryKey, type EvaluationSummary } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { format } from "date-fns";
import { motion, AnimatePresence } from "framer-motion";
import { TrendingUp, TrendingDown, Minus, RefreshCw, Zap, Activity, Search, AlertTriangle } from "lucide-react";

const SIGNAL_COLORS: Record<string, string> = {
  BUY: "text-green-400 border-green-400/30 bg-green-400/10",
  OVERWEIGHT: "text-teal-400 border-teal-400/30 bg-teal-400/10",
  HOLD: "text-amber-400 border-amber-400/30 bg-amber-400/10",
  NO_ACTION: "text-zinc-400 border-zinc-400/30 bg-zinc-400/10",
  UNDERWEIGHT: "text-orange-400 border-orange-400/30 bg-orange-400/10",
  SELL: "text-red-400 border-red-400/30 bg-red-400/10",
  ABSTAIN: "text-slate-400 border-slate-400/30 bg-slate-400/10",
};

const FRESHNESS_COLORS: Record<string, string> = {
  fresh: "text-green-400",
  stale: "text-amber-400",
  not_found: "text-zinc-500",
  force_run: "text-blue-400",
};

const STATUS_STYLES: Record<string, string> = {
  running: "text-blue-300 border-blue-400/40 bg-blue-400/10",
  pending: "text-blue-300 border-blue-400/40 bg-blue-400/10",
  completed: "text-green-300 border-green-400/30 bg-green-400/10",
  failed: "text-red-300 border-red-400/40 bg-red-400/10",
  cached: "text-zinc-300 border-zinc-400/30 bg-zinc-400/10",
};

type EvaluationItem = EvaluationSummary;

function SignalIcon({ signal }: { signal: string | null }) {
  if (!signal) return <Minus className="h-3 w-3 text-zinc-500" />;
  if (signal === "BUY" || signal === "OVERWEIGHT") return <TrendingUp className="h-3 w-3 text-green-400" />;
  if (signal === "SELL" || signal === "UNDERWEIGHT") return <TrendingDown className="h-3 w-3 text-red-400" />;
  return <Minus className="h-3 w-3 text-amber-400" />;
}

function ConfidenceBar({ value }: { value: number | null }) {
  if (value == null) return null;
  const pct = Math.round(value * 100);
  const color = pct >= 90 ? "bg-green-400" : pct >= 70 ? "bg-amber-400" : pct >= 50 ? "bg-orange-400" : "bg-red-400";
  return (
    <div className="flex items-center gap-2">
      <div className="w-20 h-1 bg-zinc-800 rounded-full overflow-hidden">
        <motion.div
          className={`h-full rounded-full ${color}`}
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.6, ease: "easeOut" }}
        />
      </div>
      <span className="text-xs font-mono text-muted-foreground">{pct}%</span>
    </div>
  );
}

function SignalDistribution({ items }: { items: { finalDecision: string | null }[] }) {
  const counts: Record<string, number> = {};
  const total = items.filter(i => i.finalDecision).length;
  for (const item of items) {
    if (item.finalDecision) counts[item.finalDecision] = (counts[item.finalDecision] ?? 0) + 1;
  }
  const signals = ["BUY", "OVERWEIGHT", "HOLD", "NO_ACTION", "UNDERWEIGHT", "SELL", "ABSTAIN"];
  return (
    <div className="space-y-2">
      {signals.map(sig => {
        const count = counts[sig] ?? 0;
        if (count === 0) return null;
        const pct = total > 0 ? (count / total) * 100 : 0;
        return (
          <div key={sig} className="flex items-center gap-2">
            <span className={`font-mono text-xs w-16 ${SIGNAL_COLORS[sig]?.split(" ")[0]}`}>{sig}</span>
            <div className="flex-1 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
              <motion.div
                className={`h-full rounded-full ${sig === "BUY" ? "bg-green-400" : sig === "OVERWEIGHT" ? "bg-teal-400" : sig === "HOLD" ? "bg-amber-400" : sig === "SELL" ? "bg-red-400" : sig === "UNDERWEIGHT" ? "bg-orange-400" : "bg-zinc-500"}`}
                initial={{ width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{ duration: 0.5, delay: 0.1 }}
              />
            </div>
            <span className="font-mono text-xs text-muted-foreground w-4">{count}</span>
          </div>
        );
      })}
      {total === 0 && <p className="text-xs text-muted-foreground font-mono">No signals yet</p>}
    </div>
  );
}

function getDisplayEvaluations(items: EvaluationItem[]): Array<EvaluationItem & { runCount: number }> {
  const groups = new Map<string, EvaluationItem[]>();
  for (const item of items) {
    groups.set(item.symbol, [...(groups.get(item.symbol) ?? []), item]);
  }

  return [...groups.values()]
    .map((group) => {
      const sorted = [...group].sort((a, b) => {
        const aTime = Date.parse(a.requestedAt ?? a.evaluatedAt ?? "");
        const bTime = Date.parse(b.requestedAt ?? b.evaluatedAt ?? "");
        return (Number.isNaN(bTime) ? 0 : bTime) - (Number.isNaN(aTime) ? 0 : aTime);
      });
      const preferred = sorted[0];
      return { ...preferred, runCount: group.length };
    })
    .sort((a, b) => {
      const aActive = a.status === "running" || a.status === "pending" ? 1 : 0;
      const bActive = b.status === "running" || b.status === "pending" ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      const aTime = Date.parse(a.requestedAt ?? a.evaluatedAt ?? "");
      const bTime = Date.parse(b.requestedAt ?? b.evaluatedAt ?? "");
      return (Number.isNaN(bTime) ? 0 : bTime) - (Number.isNaN(aTime) ? 0 : aTime);
    });
}

export default function Dashboard() {
  const [, setLocation] = useLocation();
  const [symbol, setSymbol] = useState("");
  const [filterSymbol, setFilterSymbol] = useState("");
  const queryClient = useQueryClient();

  const { data, isLoading } = useListEvaluations(
    { limit: 50, ...(filterSymbol ? { symbol: filterSymbol.toUpperCase() } : {}) },
    {
      query: {
        queryKey: getListEvaluationsQueryKey({ limit: 50, ...(filterSymbol ? { symbol: filterSymbol.toUpperCase() } : {}) }),
      },
    }
  );

  const createEvaluation = useCreateEvaluation({
    mutation: {
      onSuccess: (result) => {
        queryClient.invalidateQueries({ queryKey: getListEvaluationsQueryKey({}) });
        setLocation(`/evaluate/${result.symbol}`);
      },
      onMutate: () => {
        setTimeout(() => {
          queryClient.invalidateQueries({ queryKey: getListEvaluationsQueryKey({}) });
        }, 500);
      },
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!symbol.trim()) return;
    createEvaluation.mutate({ data: { symbol: symbol.trim().toUpperCase(), forceRun: false } });
  }

  const items = data?.items ?? [];
  const displayItems = getDisplayEvaluations(items);
  const uniqueSymbols = [...new Set(items.map(i => i.symbol))];
  const completedItems = displayItems.filter((item) => item.status === "completed");
  const avgConf = completedItems.length > 0 ? completedItems.reduce((s, i) => s + (i.combinedConfidence ?? 0), 0) / completedItems.length : 0;

  return (
    <div className="p-6 h-full overflow-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-mono font-bold tracking-tight">GLOBAL DASHBOARD</h1>
          <p className="text-xs font-mono text-muted-foreground mt-0.5">LLM Council Research Terminal — 9-Phase Pipeline</p>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono text-green-400">
          <Activity className="h-3 w-3 animate-pulse" />
          <span>SYSTEM ONLINE</span>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "TOTAL EVALUATIONS", value: data?.total ?? 0, unit: "" },
          { label: "SYMBOLS TRACKED", value: uniqueSymbols.length, unit: "" },
          { label: "AVG CONFIDENCE", value: `${(avgConf * 100).toFixed(1)}`, unit: "%" },
        ].map((stat) => (
          <Card key={stat.label} className="border-border/50">
            <CardContent className="pt-4 pb-3">
              <p className="text-xs font-mono text-muted-foreground tracking-wider">{stat.label}</p>
              <p className="text-2xl font-mono font-bold text-primary mt-1">{stat.value}{stat.unit}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Evaluations List */}
        <Card className="md:col-span-2 border-border/50">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="font-mono text-sm tracking-wider text-muted-foreground">RECENT EVALUATIONS</CardTitle>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
                  <Input
                    className="h-7 pl-6 text-xs font-mono w-28"
                    placeholder="FILTER..."
                    value={filterSymbol}
                    onChange={e => setFilterSymbol(e.target.value.toUpperCase())}
                    data-testid="input-filter-symbol"
                  />
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 w-7 p-0"
                  onClick={() => queryClient.invalidateQueries({ queryKey: getListEvaluationsQueryKey({}) })}
                  data-testid="button-refresh-evaluations"
                >
                  <RefreshCw className="h-3 w-3" />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            {isLoading ? (
              <div className="space-y-2">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="h-12 bg-secondary/40 rounded animate-pulse" />
                ))}
              </div>
            ) : (
              <div className="space-y-1">
                <AnimatePresence>
                  {displayItems.map((ev, idx) => {
                    const isRunning = ev.status === "running" || ev.status === "pending";
                    const isFailed = ev.status === "failed";
                    return (
                    <motion.div
                      key={ev.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.04 }}
                    >
                      <Link href={`/evaluate/${ev.symbol}`}>
                        <div
                          className={`flex items-center justify-between p-3 border transition-all cursor-pointer group ${
                            isRunning
                              ? "border-blue-400/50 bg-blue-400/5 hover:border-blue-300/70"
                              : isFailed
                                ? "border-red-400/30 bg-red-400/5 hover:border-red-300/50"
                                : "border-border/50 hover:border-primary/40 hover:bg-primary/5"
                          }`}
                          data-testid={`row-evaluation-${ev.id}`}
                        >
                          <div className="flex items-center gap-3">
                            {isRunning ? (
                              <RefreshCw className="h-3 w-3 text-blue-300 animate-spin" />
                            ) : isFailed ? (
                              <AlertTriangle className="h-3 w-3 text-red-300" />
                            ) : (
                              <SignalIcon signal={ev.finalDecision ?? null} />
                            )}
                            <span className="font-mono font-bold text-base group-hover:text-primary transition-colors">{ev.symbol}</span>
                            <span className={`font-mono text-xs px-1.5 py-0.5 border rounded-sm ${STATUS_STYLES[ev.status] ?? ""}`}>
                              {ev.status.toUpperCase()}
                            </span>
                            {ev.finalDecision && (
                              <span className={`font-mono text-xs px-1.5 py-0.5 border rounded-sm ${SIGNAL_COLORS[ev.finalDecision] ?? ""}`}>
                                {ev.finalDecision}
                              </span>
                            )}
                            {ev.runCount > 1 && (
                              <span className="font-mono text-xs text-muted-foreground">
                                {ev.runCount} RUNS
                              </span>
                            )}
                            {ev.freshnessState && (
                              <span className={`text-xs font-mono ${FRESHNESS_COLORS[ev.freshnessState] ?? ""}`}>
                                ●
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-4">
                            <ConfidenceBar value={ev.combinedConfidence ?? null} />
                            <span className="font-mono text-xs text-muted-foreground hidden md:block">
                              {isRunning ? "PROCESSING" : ev.evaluatedAt ? format(new Date(ev.evaluatedAt), "MM-dd HH:mm") : "—"}
                            </span>
                          </div>
                        </div>
                      </Link>
                    </motion.div>
                  );
                  })}
                </AnimatePresence>
                {displayItems.length === 0 && (
                  <div className="text-center py-12 text-muted-foreground font-mono text-sm">
                    No evaluations found. Submit a symbol to begin.
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right column */}
        <div className="space-y-4">
          {/* Quick Submit */}
          <Card className="border-border/50">
            <CardHeader className="pb-3">
              <CardTitle className="font-mono text-sm tracking-wider text-muted-foreground flex items-center gap-2">
                <Zap className="h-3 w-3 text-primary" />
                QUICK SUBMIT
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <form onSubmit={handleSubmit} className="space-y-3">
                <div>
                  <Input
                    className="font-mono uppercase tracking-widest text-sm h-10"
                    placeholder="NVDA, AAPL, BTC..."
                    value={symbol}
                    onChange={e => setSymbol(e.target.value.toUpperCase())}
                    data-testid="input-symbol"
                  />
                  <p className="text-xs text-muted-foreground font-mono mt-1">
                    Equity, crypto, or forex ticker
                  </p>
                </div>
                <Button
                  type="submit"
                  className="w-full font-mono tracking-wider"
                  disabled={createEvaluation.isPending || !symbol.trim()}
                  data-testid="button-submit-symbol"
                >
                  {createEvaluation.isPending ? (
                    <span className="flex items-center gap-2">
                      <RefreshCw className="h-3 w-3 animate-spin" />
                      RUNNING PIPELINE...
                    </span>
                  ) : "RUN PIPELINE"}
                </Button>
                {createEvaluation.isError && (
                  <p className="text-xs text-red-400 font-mono">
                    {createEvaluation.error?.message || "Pipeline error. Please retry."}
                  </p>
                )}
              </form>

              {/* Recent symbols */}
              {uniqueSymbols.length > 0 && (
                <div className="mt-4 pt-4 border-t border-border/50">
                  <p className="text-xs font-mono text-muted-foreground mb-2">TRACKED SYMBOLS</p>
                  <div className="flex flex-wrap gap-1.5">
                    {uniqueSymbols.slice(0, 8).map(sym => (
                      <button
                        key={sym}
                        onClick={() => { setSymbol(sym); setLocation(`/evaluate/${sym}`); }}
                        className="font-mono text-xs px-2 py-0.5 border border-border/50 hover:border-primary/50 hover:text-primary transition-all"
                        data-testid={`badge-symbol-${sym}`}
                      >
                        {sym}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Signal Distribution */}
          <Card className="border-border/50">
            <CardHeader className="pb-3">
              <CardTitle className="font-mono text-sm tracking-wider text-muted-foreground">SIGNAL DISTRIBUTION</CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
            <SignalDistribution items={completedItems as { finalDecision: string | null }[]} />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
