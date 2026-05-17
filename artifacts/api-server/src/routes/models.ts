import { Router } from "express";
import { getAvailableModelsForRuntime } from "../lib/llmRuntime.js";

const router = Router();

router.get("/models", (_req, res) => {
  res.json(getAvailableModelsForRuntime());
});

export default router;
