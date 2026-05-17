import { Link, useLocation } from "wouter";
import { Activity, Settings, BarChart3, FileText, Network, RefreshCw, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useListEvaluations, getListEvaluationsQueryKey } from "@workspace/api-client-react";
import { useState } from "react";

export function Sidebar() {
  const [location] = useLocation();
  const [expanded, setExpanded] = useState(true);

  const { data } = useListEvaluations(
    { limit: 6 },
    {
      query: {
        queryKey: getListEvaluationsQueryKey({ limit: 6 }),
      },
    }
  );

  const topLinks = [
    { href: "/", label: "Dashboard", icon: BarChart3 },
    { href: "/settings", label: "Pipeline Config", icon: Settings },
  ];

  // Unique symbols tracked
  const symbols = [...new Set((data?.items ?? []).map(i => i.symbol))].slice(0, 6);

  return (
    <div className="w-56 flex flex-col border-r border-border bg-card flex-shrink-0">
      {/* Logo */}
      <div className="p-4 border-b border-border flex items-center gap-2">
        <Activity className="w-4 h-4 text-primary flex-shrink-0" />
        <div>
          <span className="font-mono font-bold tracking-tight text-sm">ALPHAINVEST</span>
          <p className="text-xs font-mono text-muted-foreground leading-none mt-0.5">LLM Council v1</p>
        </div>
      </div>

      {/* Main Nav */}
      <nav className="p-3 space-y-0.5 border-b border-border/50">
        {topLinks.map((link) => (
          <Link key={link.href} href={link.href}>
            <div
              className={cn(
                "flex items-center gap-2.5 px-2.5 py-2 text-xs font-mono transition-colors cursor-pointer",
                location === link.href
                  ? "bg-primary/10 text-primary border-l-2 border-primary pl-2"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground border-l-2 border-transparent"
              )}
              data-testid={`nav-${link.label.toLowerCase().replace(/\s/g, "-")}`}
            >
              <link.icon className="w-3.5 h-3.5 flex-shrink-0" />
              {link.label}
            </div>
          </Link>
        ))}
      </nav>

      {/* Tracked Symbols */}
      {symbols.length > 0 && (
        <div className="p-3 flex-1 overflow-hidden">
          <button
            onClick={() => setExpanded(!expanded)}
            className="flex items-center justify-between w-full text-xs font-mono text-muted-foreground hover:text-foreground transition-colors mb-2 px-1"
          >
            <span className="tracking-wider">TRACKED</span>
            <span>{expanded ? "▴" : "▾"}</span>
          </button>
          {expanded && (
            <div className="space-y-0.5">
              {symbols.map(sym => {
                const ev = data?.items.find(i => i.symbol === sym);
                const isActive = location.startsWith(`/evaluate/${sym}`) || location.startsWith(`/knowledge/${sym}`);
                return (
                  <div key={sym} className="group">
                    <Link href={`/evaluate/${sym}`}>
                      <div
                        className={cn(
                          "flex items-center justify-between px-2 py-1.5 text-xs font-mono cursor-pointer transition-colors",
                          isActive ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                        )}
                        data-testid={`nav-symbol-${sym}`}
                      >
                        <span className="font-bold">{sym}</span>
                        {ev?.status === "running" || ev?.status === "pending" ? (
                          <RefreshCw className="w-3 h-3 text-blue-300 animate-spin" />
                        ) : ev?.status === "failed" ? (
                          <AlertTriangle className="w-3 h-3 text-red-300" />
                        ) : ev?.finalDecision && (
                          <span className={`text-xs ${ev.finalDecision === "BUY" ? "text-green-400" : ev.finalDecision === "SELL" ? "text-red-400" : "text-amber-400"}`}>
                            {ev.finalDecision.slice(0, 4)}
                          </span>
                        )}
                      </div>
                    </Link>
                    {isActive && (
                      <div className="pl-4 space-y-0.5 mt-0.5">
                        <Link href={`/evaluate/${sym}/transcript`}>
                          <div className={cn("flex items-center gap-1.5 px-2 py-1 text-xs font-mono cursor-pointer transition-colors", location === `/evaluate/${sym}/transcript` ? "text-primary" : "text-muted-foreground hover:text-foreground")}>
                            <FileText className="w-3 h-3" />Transcript
                          </div>
                        </Link>
                        <Link href={`/knowledge/${sym}`}>
                          <div className={cn("flex items-center gap-1.5 px-2 py-1 text-xs font-mono cursor-pointer transition-colors", location === `/knowledge/${sym}` ? "text-primary" : "text-muted-foreground hover:text-foreground")}>
                            <Network className="w-3 h-3" />Knowledge
                          </div>
                        </Link>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Status footer */}
      <div className="p-3 border-t border-border">
        <div className="text-xs font-mono text-muted-foreground flex items-center justify-between">
          <span>STATUS</span>
          <span className="text-green-400 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse inline-block" />
            ONLINE
          </span>
        </div>
        <div className="text-xs font-mono text-muted-foreground mt-1">
          {data?.total ?? 0} eval{data?.total !== 1 ? "s" : ""} in store
        </div>
      </div>
    </div>
  );
}
