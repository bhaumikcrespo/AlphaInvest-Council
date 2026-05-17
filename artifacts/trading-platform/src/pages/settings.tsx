import {
  useGetConfig,
  useUpdateConfig,
  useListAvailableModels,
  getGetConfigQueryKey,
  getListAvailableModelsQueryKey,
  type PhaseType,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Separator } from "@/components/ui/separator";
import { Settings as SettingsIcon, Save, RefreshCw, CheckCircle, Cpu, Shield, Clock } from "lucide-react";

const PHASE_ORDER = [
  "fundamentals", "market_technical", "news", "social_sentiment",
  "bull_research", "bear_research", "trader", "risk_management", "portfolio_manager",
];

const PHASE_LABELS: Record<string, string> = {
  fundamentals: "Fundamentals",
  market_technical: "Market Technical",
  news: "News Flow",
  social_sentiment: "Social Sentiment",
  bull_research: "Bull Research",
  bear_research: "Bear Research",
  trader: "Trader Synthesis",
  risk_management: "Risk Management",
  portfolio_manager: "Portfolio Manager",
};

export default function Settings() {
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);

  const { data: config, isLoading: configLoading } = useGetConfig({
    query: { queryKey: getGetConfigQueryKey() }
  });

  const { data: models, isLoading: modelsLoading } = useListAvailableModels({
    query: {
      queryKey: getListAvailableModelsQueryKey(),
      refetchOnMount: "always",
      staleTime: 0,
    }
  });

  const updateConfig = useUpdateConfig({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetConfigQueryKey() });
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      },
    },
  });

  const [form, setForm] = useState({
    confidenceThreshold: 0.95,
    agreementWeight: 0.6,
    freshnessTtlEquityMinutes: 1440,
    freshnessTtlCryptoMinutes: 120,
    freshnessTtlForexMinutes: 240,
    maxDebateRounds: 2,
    chairmanRotation: true,
    chairmanRotationScope: "per_phase",
    convictionWindowEnabled: true,
    autoScheduleRecheck: true,
    phaseModelConfigs: [] as { phase: string; models: string[] }[],
  });

  useEffect(() => {
    if (config) {
      setForm({
        confidenceThreshold: config.confidenceThreshold,
        agreementWeight: config.agreementWeight,
        freshnessTtlEquityMinutes: config.freshnessTtlEquityMinutes,
        freshnessTtlCryptoMinutes: config.freshnessTtlCryptoMinutes,
        freshnessTtlForexMinutes: config.freshnessTtlForexMinutes,
        maxDebateRounds: config.maxDebateRounds,
        chairmanRotation: config.chairmanRotation,
        chairmanRotationScope: config.chairmanRotationScope,
        convictionWindowEnabled: config.convictionWindowEnabled,
        autoScheduleRecheck: config.autoScheduleRecheck,
        phaseModelConfigs: (config.phaseModelConfigs as { phase: string; models: string[] }[]) ?? [],
      });
    }
  }, [config]);

  function getPhaseModels(phase: string): string[] {
    return form.phaseModelConfigs.find(p => p.phase === phase)?.models ?? [];
  }

  function setPhaseModels(phase: string, selectedModels: string[]) {
    const existing = form.phaseModelConfigs.filter(p => p.phase !== phase);
    setForm(f => ({
      ...f,
      phaseModelConfigs: selectedModels.length > 0
        ? [...existing, { phase, models: selectedModels }]
        : existing,
    }));
  }

  function toggleModelForPhase(phase: string, modelId: string) {
    const current = getPhaseModels(phase);
    if (current.includes(modelId)) {
      setPhaseModels(phase, current.filter(m => m !== modelId));
    } else {
      setPhaseModels(phase, [...current, modelId]);
    }
  }

  function handleSave() {
    updateConfig.mutate({
      data: {
        confidenceThreshold: form.confidenceThreshold,
        agreementWeight: form.agreementWeight,
        freshnessTtlEquityMinutes: form.freshnessTtlEquityMinutes,
        freshnessTtlCryptoMinutes: form.freshnessTtlCryptoMinutes,
        freshnessTtlForexMinutes: form.freshnessTtlForexMinutes,
        maxDebateRounds: form.maxDebateRounds,
        chairmanRotation: form.chairmanRotation,
        chairmanRotationScope: form.chairmanRotationScope as "per_phase" | "per_run",
        convictionWindowEnabled: form.convictionWindowEnabled,
        autoScheduleRecheck: form.autoScheduleRecheck,
        phaseModelConfigs: form.phaseModelConfigs.map(p => ({ ...p, phase: p.phase as PhaseType })),
      },
    });
  }

  if (configLoading) {
    return (
      <div className="p-6 space-y-4">
        {[...Array(4)].map((_, i) => <div key={i} className="h-24 bg-secondary/30 animate-pulse rounded" />)}
      </div>
    );
  }

  return (
    <div className="p-6 h-full overflow-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-mono font-bold tracking-tight">PIPELINE CONFIGURATION</h1>
          <p className="text-xs font-mono text-muted-foreground mt-0.5">Configure the LLM council pipeline parameters</p>
        </div>
        <Button
          onClick={handleSave}
          disabled={updateConfig.isPending}
          className="font-mono tracking-wider"
          data-testid="button-save-config"
        >
          {saved ? (
            <><CheckCircle className="h-3.5 w-3.5 mr-2" />SAVED</>
          ) : updateConfig.isPending ? (
            <><RefreshCw className="h-3.5 w-3.5 mr-2 animate-spin" />SAVING...</>
          ) : (
            <><Save className="h-3.5 w-3.5 mr-2" />SAVE CONFIG</>
          )}
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Signal Thresholds */}
        <Card className="border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="font-mono text-sm tracking-wider text-muted-foreground flex items-center gap-2">
              <Shield className="h-3 w-3 text-primary" />SIGNAL THRESHOLDS
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-mono text-muted-foreground">CONFIDENCE THRESHOLD</Label>
                <span className="text-xs font-mono font-bold text-primary">
                  {Math.round(form.confidenceThreshold * 100)}%
                </span>
              </div>
              <Slider
                min={70} max={99} step={1}
                value={[Math.round(form.confidenceThreshold * 100)]}
                onValueChange={([v]) => setForm(f => ({ ...f, confidenceThreshold: v / 100 }))}
                className="w-full"
                data-testid="slider-confidence-threshold"
              />
              <p className="text-xs font-mono text-muted-foreground">
                Minimum combined confidence to emit a trade signal. Current: {Math.round(form.confidenceThreshold * 100)}%
              </p>
            </div>
            <Separator />
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-mono text-muted-foreground">AGREEMENT WEIGHT</Label>
                <span className="text-xs font-mono font-bold text-primary">
                  {Math.round(form.agreementWeight * 100)}%
                </span>
              </div>
              <Slider
                min={0} max={100} step={5}
                value={[Math.round(form.agreementWeight * 100)]}
                onValueChange={([v]) => setForm(f => ({ ...f, agreementWeight: v / 100 }))}
                className="w-full"
                data-testid="slider-agreement-weight"
              />
              <p className="text-xs font-mono text-muted-foreground">
                Weight for council agreement in combined confidence (precedent = {Math.round((1 - form.agreementWeight) * 100)}%)
              </p>
            </div>
            <Separator />
            <div className="space-y-2">
              <Label className="text-xs font-mono text-muted-foreground">MAX DEBATE ROUNDS</Label>
              <Input
                type="number"
                min={1} max={5}
                className="font-mono h-8 text-sm w-24"
                value={form.maxDebateRounds}
                onChange={e => setForm(f => ({ ...f, maxDebateRounds: parseInt(e.target.value) || 1 }))}
                data-testid="input-max-debate-rounds"
              />
            </div>
          </CardContent>
        </Card>

        {/* Freshness TTL */}
        <Card className="border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="font-mono text-sm tracking-wider text-muted-foreground flex items-center gap-2">
              <Clock className="h-3 w-3 text-primary" />FRESHNESS TTL (MINUTES)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {[
              { label: "EQUITY TTL", key: "freshnessTtlEquityMinutes", hint: "Default: 1440 (24h)" },
              { label: "CRYPTO TTL", key: "freshnessTtlCryptoMinutes", hint: "Default: 120 (2h)" },
              { label: "FOREX TTL", key: "freshnessTtlForexMinutes", hint: "Default: 240 (4h)" },
            ].map(({ label, key, hint }) => (
              <div key={key} className="space-y-1">
                <Label className="text-xs font-mono text-muted-foreground">{label}</Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={15}
                    className="font-mono h-8 text-sm w-28"
                    value={form[key as keyof typeof form] as number}
                    onChange={e => setForm(f => ({ ...f, [key]: parseInt(e.target.value) || 60 }))}
                    data-testid={`input-${key}`}
                  />
                  <span className="text-xs font-mono text-muted-foreground">{hint}</span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Council Behavior */}
        <Card className="border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="font-mono text-sm tracking-wider text-muted-foreground flex items-center gap-2">
              <SettingsIcon className="h-3 w-3 text-primary" />COUNCIL BEHAVIOR
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {[
              { label: "CHAIRMAN ROTATION", key: "chairmanRotation", hint: "Rotate chairman role across runs" },
              { label: "CONVICTION WINDOW", key: "convictionWindowEnabled", hint: "Generate conviction window for HOLD/NO_ACTION" },
              { label: "AUTO RECHECK", key: "autoScheduleRecheck", hint: "Auto-queue recheck when conviction window date arrives" },
            ].map(({ label, key, hint }) => (
              <div key={key} className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <p className="text-xs font-mono text-foreground">{label}</p>
                  <p className="text-xs font-mono text-muted-foreground mt-0.5">{hint}</p>
                </div>
                <Switch
                  checked={form[key as keyof typeof form] as boolean}
                  onCheckedChange={v => setForm(f => ({ ...f, [key]: v }))}
                  data-testid={`switch-${key}`}
                />
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Per-Phase Model Assignment */}
        <Card className="border-border/50">
          <CardHeader className="pb-3">
            <CardTitle className="font-mono text-sm tracking-wider text-muted-foreground flex items-center gap-2">
              <Cpu className="h-3 w-3 text-primary" />PER-PHASE MODEL ASSIGNMENT
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {modelsLoading ? (
              <div className="h-32 bg-secondary/30 animate-pulse rounded" />
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                <p className="text-xs font-mono text-muted-foreground">
                  Select models for each phase. Empty = use backend default models from .env.
                </p>
                {PHASE_ORDER.map(phase => {
                  const selected = getPhaseModels(phase);
                  return (
                    <div key={phase} className="border border-border/40 p-2">
                      <p className="text-xs font-mono text-foreground mb-1.5">{PHASE_LABELS[phase]}</p>
                      <div className="flex flex-wrap gap-1">
                        {models?.map(model => (
                          <button
                            key={model.id}
                            onClick={() => toggleModelForPhase(phase, model.id)}
                            className={`text-xs font-mono px-1.5 py-0.5 border transition-all ${
                              selected.includes(model.id)
                                ? "border-primary text-primary bg-primary/10"
                                : "border-border/40 text-muted-foreground hover:border-border"
                            }`}
                            data-testid={`model-toggle-${phase}-${model.id}`}
                          >
                            {model.name}
                          </button>
                        ))}
                      </div>
                      {selected.length === 0 && (
                        <p className="text-xs font-mono text-muted-foreground/60 mt-1">DEFAULT (.env backend defaults)</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
