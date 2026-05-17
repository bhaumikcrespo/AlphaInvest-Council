export function cleanReportText(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/^MOCK RUN:\s*/gm, "")
    .replace(/\[REAL LLM RUN\s+[—-]\s+([^\]]+)\]\s*/g, "[$1] ")
    .replace(/\[CHAIRMAN SYNTHESIS\s+[—-]\s+REAL LLM:\s+([^\]]+)\]/g, "[CHAIRMAN SYNTHESIS - $1]")
    .replace(/\[CHAIRMAN SYNTHESIS\s+[—-]\s+MOCK RUN:\s+([^\]]+)\]/g, "[CHAIRMAN SYNTHESIS - $1]")
    .replace(/\[GRAPHIFY CONTEXT\s+[—-]\s+MOCK RUN\]/g, "[GRAPHIFY CONTEXT]")
    .trim();
}
