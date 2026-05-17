import { Router, type IRouter } from "express";
import healthRouter from "./health.js";
import evaluationsRouter from "./evaluations.js";
import configRouter from "./config.js";
import modelsRouter from "./models.js";
import knowledgeRouter from "./knowledge.js";

const router: IRouter = Router();

router.use(healthRouter);
router.use(evaluationsRouter);
router.use(configRouter);
router.use(modelsRouter);
router.use(knowledgeRouter);

export default router;
