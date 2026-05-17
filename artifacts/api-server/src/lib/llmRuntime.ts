export interface AvailableModel {
  id: string;
  name: string;
  provider: string;
  tier: "deep" | "quick" | "both";
  description: string;
}

export type LlmBackendMode =
  | "mock"
  | "openai"
  | "openrouter"
  | "openai-compatible"
  | "anthropic"
  | "gemini";

export interface LlmRuntimeConfig {
  mode: LlmBackendMode;
  providerLabel: string;
  baseUrl: string | null;
  apiKey: string | null;
  models: string[];
  defaultModels: string[];
  phaseModelCount: number;
  reasoningEffort: "minimal" | "low" | "medium" | "high";
}

export const MOCK_AVAILABLE_MODELS: AvailableModel[] = [
  { id: "gpt-4o", name: "GPT-4o", provider: "OpenAI", tier: "deep", description: "Simulated council member for local testing" },
  { id: "gpt-4o-mini", name: "GPT-4o Mini", provider: "OpenAI", tier: "quick", description: "Simulated council member for local testing" },
  { id: "claude-3-5-sonnet", name: "Claude 3.5 Sonnet", provider: "Anthropic", tier: "deep", description: "Simulated council member for local testing" },
  { id: "claude-3-haiku", name: "Claude 3 Haiku", provider: "Anthropic", tier: "quick", description: "Simulated council member for local testing" },
  { id: "gemini-1.5-pro", name: "Gemini 1.5 Pro", provider: "Google", tier: "deep", description: "Simulated council member for local testing" },
  { id: "gemini-flash", name: "Gemini Flash", provider: "Google", tier: "quick", description: "Simulated council member for local testing" },
  { id: "grok-3", name: "Grok-3", provider: "xAI", tier: "deep", description: "Simulated council member for local testing" },
  { id: "deepseek-r1", name: "DeepSeek R1", provider: "DeepSeek", tier: "deep", description: "Simulated council member for local testing" },
];

function readReasoningEffort(value: string | undefined): LlmRuntimeConfig["reasoningEffort"] {
  if (value === "low" || value === "medium" || value === "high") {
    return value;
  }
  return "minimal";
}

function env(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

function parseCsv(value: string | null): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function unique(items: string[]): string[] {
  return [...new Set(items)];
}

function readPhaseModelCount(): number {
  const parsed = Number.parseInt(process.env.LLM_PHASE_MODEL_COUNT ?? "", 10);
  if (!Number.isFinite(parsed)) return 3;
  return Math.min(5, Math.max(1, parsed));
}

function providerConfig(params: {
  mode: LlmBackendMode;
  providerLabel: string;
  baseUrl: string | null;
  apiKey: string | null;
  models: string[];
  defaultModels: string[];
  reasoningEffort?: LlmRuntimeConfig["reasoningEffort"];
}): LlmRuntimeConfig {
  const models = unique(params.models);
  const defaultModels = unique(params.defaultModels).filter((model) => models.includes(model));

  return {
    mode: params.mode,
    providerLabel: params.providerLabel,
    baseUrl: params.baseUrl,
    apiKey: params.apiKey,
    models,
    defaultModels: defaultModels.length > 0 ? defaultModels : models.slice(0, Math.min(models.length, 3)),
    phaseModelCount: readPhaseModelCount(),
    reasoningEffort: params.reasoningEffort ?? "minimal",
  };
}

function buildAvailableModels(config: LlmRuntimeConfig): AvailableModel[] {
  if (config.models.length === 0) {
    return MOCK_AVAILABLE_MODELS;
  }

  const defaultSet = new Set(config.defaultModels);
  return config.models.map((model) => ({
    id: model,
    name: model,
    provider: config.providerLabel,
    tier: defaultSet.has(model) ? "both" : "deep",
    description: defaultSet.has(model)
      ? `Real ${config.providerLabel} model included in the default council`
      : `Real ${config.providerLabel} model available for per-phase assignment`,
  }));
}

export function getLlmRuntimeConfig(): LlmRuntimeConfig {
  const requested = process.env.LLM_BACKEND?.trim().toLowerCase();
  const resolvedMode: LlmBackendMode =
    requested === "openai" ||
    requested === "openrouter" ||
    requested === "openai-compatible" ||
    requested === "anthropic" ||
    requested === "gemini" ||
    requested === "mock"
      ? requested
      : env("OPENAI_API_KEY")
        ? "openai"
        : env("OPENROUTER_API_KEY")
          ? "openrouter"
          : env("OPENAI_COMPAT_API_KEY") && env("OPENAI_COMPAT_BASE_URL")
            ? "openai-compatible"
            : env("ANTHROPIC_API_KEY")
              ? "anthropic"
              : env("GEMINI_API_KEY")
                ? "gemini"
                : "mock";

  switch (resolvedMode) {
    case "openai":
      return providerConfig({
        mode: resolvedMode,
        providerLabel: "OpenAI",
        baseUrl: env("OPENAI_BASE_URL") ?? "https://api.openai.com/v1",
        apiKey: env("OPENAI_API_KEY"),
        models: parseCsv(env("OPENAI_MODELS") ?? "gpt-5.2,gpt-5-mini"),
        defaultModels: parseCsv(env("OPENAI_DEFAULT_MODELS") ?? "gpt-5.2,gpt-5-mini"),
        reasoningEffort: readReasoningEffort(process.env.OPENAI_REASONING_EFFORT?.trim()),
      });
    case "openrouter":
      return providerConfig({
        mode: resolvedMode,
        providerLabel: "OpenRouter",
        baseUrl: env("OPENROUTER_BASE_URL") ?? "https://openrouter.ai/api/v1",
        apiKey: env("OPENROUTER_API_KEY"),
        models: parseCsv(env("OPENROUTER_MODELS") ?? "openai/gpt-5.2,openai/gpt-5-mini,anthropic/claude-sonnet-4,google/gemini-2.5-pro"),
        defaultModels: parseCsv(env("OPENROUTER_DEFAULT_MODELS") ?? "openai/gpt-5.2,openai/gpt-5-mini"),
        reasoningEffort: readReasoningEffort(process.env.OPENROUTER_REASONING_EFFORT?.trim()),
      });
    case "openai-compatible":
      return providerConfig({
        mode: resolvedMode,
        providerLabel: "OpenAI Compatible",
        baseUrl: env("OPENAI_COMPAT_BASE_URL"),
        apiKey: env("OPENAI_COMPAT_API_KEY"),
        models: parseCsv(env("OPENAI_COMPAT_MODELS")),
        defaultModels: parseCsv(env("OPENAI_COMPAT_DEFAULT_MODELS")),
        reasoningEffort: readReasoningEffort(process.env.OPENAI_COMPAT_REASONING_EFFORT?.trim()),
      });
    case "anthropic":
      return providerConfig({
        mode: resolvedMode,
        providerLabel: "Anthropic",
        baseUrl: env("ANTHROPIC_BASE_URL") ?? "https://api.anthropic.com/v1",
        apiKey: env("ANTHROPIC_API_KEY"),
        models: parseCsv(env("ANTHROPIC_MODELS") ?? "claude-sonnet-4-20250514,claude-3-5-haiku-latest"),
        defaultModels: parseCsv(env("ANTHROPIC_DEFAULT_MODELS") ?? "claude-sonnet-4-20250514,claude-3-5-haiku-latest"),
        reasoningEffort: "minimal",
      });
    case "gemini":
      return providerConfig({
        mode: resolvedMode,
        providerLabel: "Gemini",
        baseUrl: env("GEMINI_BASE_URL") ?? "https://generativelanguage.googleapis.com/v1beta",
        apiKey: env("GEMINI_API_KEY"),
        models: parseCsv(env("GEMINI_MODELS") ?? "gemini-2.5-pro,gemini-2.5-flash"),
        defaultModels: parseCsv(env("GEMINI_DEFAULT_MODELS") ?? "gemini-2.5-pro,gemini-2.5-flash"),
        reasoningEffort: "minimal",
      });
    default:
      return {
        mode: "mock",
        providerLabel: "Mock",
        baseUrl: null,
        apiKey: null,
        models: [],
        defaultModels: [],
        phaseModelCount: readPhaseModelCount(),
        reasoningEffort: "minimal",
      };
  }
}

export function getAvailableModelsForRuntime(): AvailableModel[] {
  const config = getLlmRuntimeConfig();
  return config.mode === "mock" ? MOCK_AVAILABLE_MODELS : buildAvailableModels(config);
}
