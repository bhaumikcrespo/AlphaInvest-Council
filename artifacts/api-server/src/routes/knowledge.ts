import { Router, type Request, type Response } from "express";
import { getKnowledgeGraphForSymbol } from "../lib/knowledgeGraph.js";

const router = Router();

function getRouteParam(req: Request, name: string): string {
  const value = req.params[name];
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

router.get("/knowledge/:symbol", async (req: Request, res: Response): Promise<void> => {
  const symbol = getRouteParam(req, "symbol");
  try {
    const graph = await getKnowledgeGraphForSymbol(symbol);
    res.json(graph);
  } catch (err) {
    res.status(500).json({ error: "internal_error", message: "Failed to get knowledge graph" });
  }
});

export default router;
