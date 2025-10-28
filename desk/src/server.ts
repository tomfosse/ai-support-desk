import express, { type ErrorRequestHandler } from "express";
import { fileURLToPath } from "node:url";
import { ZodError } from "zod";
import { config } from "./config.js";
import { pool } from "./db.js";
import { demoRouter } from "./demo/routes.js";
import { draftsRouter, ticketDraftsRouter } from "./drafts/routes.js";
import { AutomationUnavailableError, ConflictError, NotFoundError } from "./errors.js";
import { helpCenterRouter } from "./help-center/routes.js";
import { ordersRouter } from "./orders/routes.js";
import { refundsRouter } from "./refunds/routes.js";
import { reportsRouter } from "./reports/routes.js";
import { surveysRouter } from "./surveys/routes.js";
import { ticketsRouter } from "./tickets/routes.js";

const publicDir = fileURLToPath(new URL("../public", import.meta.url));

const app = express();

app.use(express.json({ limit: "1mb" }));

app.get("/health", async (_req, res) => {
  await pool.query("select 1");
  res.json({ status: "ok" });
});

app.use("/api/tickets/:id/drafts", ticketDraftsRouter);
app.use("/api/tickets", ticketsRouter);
app.use("/api/drafts", draftsRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/refunds", refundsRouter);
app.use("/api/help-center", helpCenterRouter);
app.use("/api/surveys", surveysRouter);
app.use("/api/reports", reportsRouter);
app.use("/api/demo", demoRouter);

app.get("/survey/:token", (_req, res) => {
  res.sendFile("survey.html", { root: publicDir });
});

app.use(express.static(publicDir));

const handleErrors: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof ZodError) {
    res.status(400).json({
      error: "invalid_payload",
      issues: error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message })),
    });
    return;
  }
  if (error instanceof NotFoundError) {
    res.status(404).json({ error: `${error.resource}_not_found`, message: error.message });
    return;
  }
  if (error instanceof ConflictError) {
    res.status(409).json({ error: error.code, message: error.message });
    return;
  }
  if (error instanceof AutomationUnavailableError) {
    console.error(error, error.cause);
    res.status(502).json({ error: "automation_unavailable", message: error.message });
    return;
  }
  console.error(error);
  res.status(500).json({ error: "internal_error" });
};

app.use(handleErrors);

app.listen(config.port, () => {
  console.log(`Support desk listening on port ${config.port}`);
});
