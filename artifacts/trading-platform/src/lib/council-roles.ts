const COUNCIL_ROLES = [
  {
    name: "Contrarian",
    description: "Looks for what is wrong, missing, fragile, or likely to fail.",
  },
  {
    name: "First Principles Thinker",
    description: "Strips assumptions away and rebuilds the analysis from base drivers.",
  },
  {
    name: "Expansionist",
    description: "Looks for overlooked upside, catalysts, and what could be bigger than expected.",
  },
  {
    name: "Outsider",
    description: "Uses fresh eyes to catch expert blind spots and unclear assumptions.",
  },
  {
    name: "Executor",
    description: "Focuses on practical action, timing, and implementation constraints.",
  },
];

const KNOWN_PROVIDER_MAP: Record<string, string> = {
  "gpt-4o": "OpenAI",
  "gpt-4o-mini": "OpenAI",
  "claude-3-5-sonnet": "Anthropic",
  "claude-3-haiku": "Anthropic",
  "gemini-1.5-pro": "Google",
  "gemini-flash": "Google",
  "grok-3": "xAI",
  "deepseek-r1": "DeepSeek",
};

function titleCaseProvider(value: string): string {
  const normalized = value.replace(/[-_]+/g, " ").trim();
  if (!normalized) return "Custom";
  return normalized
    .split(" ")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function getCouncilRoleDetails(_phaseName: string | undefined, slotIndex: number) {
  return COUNCIL_ROLES[slotIndex] ?? {
    name: `Council member ${slotIndex + 1}`,
    description: "Provides an independent council perspective.",
  };
}

export function getCouncilRole(phaseName: string | undefined, slotIndex: number): string {
  return getCouncilRoleDetails(phaseName, slotIndex).name;
}

export function getProviderLabel(modelName: string): string {
  const known = KNOWN_PROVIDER_MAP[modelName];
  if (known) return known;

  const providerPrefix = modelName.includes("/") ? modelName.split("/")[0] : "";
  return titleCaseProvider(providerPrefix);
}

export function getProviderInitials(provider: string): string {
  return provider
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase() || "AI";
}
