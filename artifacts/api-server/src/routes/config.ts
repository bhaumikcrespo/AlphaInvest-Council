import { Router, type Request, type Response } from "express";
import { db } from "@workspace/db";
import { pipelineConfigsTable } from "@workspace/db";
import { eq } from "drizzle-orm";

const router = Router();

const DEFAULT_CONFIG = {
  name: "Default",
  confidenceThreshold: 0.95,
  agreementWeight: 0.6,
  freshnessTtlEquityMinutes: 1440,
  freshnessTtlCryptoMinutes: 120,
  freshnessTtlForexMinutes: 240,
  maxDebateRounds: 2,
  chairmanRotation: true,
  chairmanRotationScope: "per_phase",
  partialRerunEnabled: false,
  convictionWindowEnabled: true,
  autoScheduleRecheck: true,
  phaseModelConfigs: [],
  isActive: true,
};

async function getActiveConfig() {
  const [config] = await db
    .select()
    .from(pipelineConfigsTable)
    .where(eq(pipelineConfigsTable.isActive, true))
    .limit(1);

  if (!config) {
    const [inserted] = await db
      .insert(pipelineConfigsTable)
      .values(DEFAULT_CONFIG)
      .returning();
    return inserted;
  }
  return config;
}

function serializeConfig(config: typeof pipelineConfigsTable.$inferSelect) {
  return {
    id: String(config.id),
    name: config.name,
    confidenceThreshold: config.confidenceThreshold,
    agreementWeight: config.agreementWeight,
    precedentWeight: +(1 - config.agreementWeight).toFixed(4),
    freshnessTtlEquityMinutes: config.freshnessTtlEquityMinutes,
    freshnessTtlCryptoMinutes: config.freshnessTtlCryptoMinutes,
    freshnessTtlForexMinutes: config.freshnessTtlForexMinutes,
    maxDebateRounds: config.maxDebateRounds,
    chairmanRotation: config.chairmanRotation,
    chairmanRotationScope: config.chairmanRotationScope,
    partialRerunEnabled: config.partialRerunEnabled,
    convictionWindowEnabled: config.convictionWindowEnabled,
    autoScheduleRecheck: config.autoScheduleRecheck,
    phaseModelConfigs: (config.phaseModelConfigs as object[]) ?? [],
  };
}

router.get("/config", async (_req: Request, res: Response) => {
  try {
    const config = await getActiveConfig();
    res.json(serializeConfig(config));
  } catch (err) {
    res.status(500).json({ error: "internal_error", message: "Failed to get config" });
  }
});

router.put("/config", async (req: Request, res: Response) => {
  try {
    const config = await getActiveConfig();
    const body = req.body as Partial<typeof DEFAULT_CONFIG>;

    const updated = await db
      .update(pipelineConfigsTable)
      .set({
        name: body.name ?? config.name,
        confidenceThreshold:
          body.confidenceThreshold ?? config.confidenceThreshold,
        agreementWeight: body.agreementWeight ?? config.agreementWeight,
        freshnessTtlEquityMinutes:
          body.freshnessTtlEquityMinutes ?? config.freshnessTtlEquityMinutes,
        freshnessTtlCryptoMinutes:
          body.freshnessTtlCryptoMinutes ?? config.freshnessTtlCryptoMinutes,
        freshnessTtlForexMinutes:
          body.freshnessTtlForexMinutes ?? config.freshnessTtlForexMinutes,
        maxDebateRounds: body.maxDebateRounds ?? config.maxDebateRounds,
        chairmanRotation: body.chairmanRotation ?? config.chairmanRotation,
        chairmanRotationScope:
          body.chairmanRotationScope ?? config.chairmanRotationScope,
        convictionWindowEnabled:
          body.convictionWindowEnabled ?? config.convictionWindowEnabled,
        autoScheduleRecheck:
          body.autoScheduleRecheck ?? config.autoScheduleRecheck,
        phaseModelConfigs: body.phaseModelConfigs ?? config.phaseModelConfigs,
        updatedAt: new Date(),
      })
      .where(eq(pipelineConfigsTable.id, config.id))
      .returning();

    res.json(serializeConfig(updated[0]));
  } catch (err) {
    res.status(500).json({ error: "internal_error", message: "Failed to update config" });
  }
});

export { getActiveConfig };
export default router;
