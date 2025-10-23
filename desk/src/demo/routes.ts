import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";

export const demoRouter = Router();

const scenarioKeySchema = z.string().regex(/^[a-z-]{3,40}$/);

demoRouter.get("/", async (_req, res) => {
  if (!config.demo.customersUrl) {
    res.json({ enabled: false });
    return;
  }
  const response = await fetch(`${config.demo.customersUrl}/scenarios`, { signal: AbortSignal.timeout(5_000) });
  const { scenarios } = await response.json();
  res.json({
    enabled: true,
    mailboxUrl: config.demo.mailboxUrl,
    workflowsUrl: config.demo.workflowsUrl,
    scenarios,
  });
});

demoRouter.post("/scenarios/:key", async (req, res) => {
  if (!config.demo.customersUrl) {
    res.status(404).json({ error: "demo_disabled" });
    return;
  }
  const key = scenarioKeySchema.parse(req.params.key);
  const response = await fetch(`${config.demo.customersUrl}/scenarios/${key}`, {
    method: "POST",
    signal: AbortSignal.timeout(15_000),
  });
  res.status(response.status).json(await response.json());
});
