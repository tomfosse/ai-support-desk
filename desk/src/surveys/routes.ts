import { Router } from "express";
import { z } from "zod";
import { startWorkflow } from "../automation.js";
import { inTransaction, pool } from "../db.js";
import { ConflictError, NotFoundError } from "../errors.js";
import { recordEvent } from "../events.js";
import { ticketIdSchema } from "../tickets/schema.js";

export const surveysRouter = Router();

const tokenSchema = z.uuid();

const dueQuerySchema = z.object({
  delayMinutes: z.coerce.number().int().min(0).max(14 * 24 * 60).default(24 * 60),
});

const answerSchema = z.object({
  score: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(2_000).optional(),
});

const lowScoreThreshold = 2;

surveysRouter.get("/due", async (req, res) => {
  const { delayMinutes } = dueQuerySchema.parse(req.query);
  const { rows } = await pool.query(
    `select t.id, t.subject, t.language, t.survey_token as "surveyToken", t.handled_by as "handledBy",
       c.name as "customerName", c.email as "customerEmail"
     from tickets t
     join customers c on c.id = t.customer_id
     where t.status in ('answered', 'resolved')
       and t.survey_sent_at is null
       and t.intent is distinct from 'spam'
       and t.updated_at < now() - make_interval(mins => $1)
     order by t.updated_at
     limit 50`,
    [delayMinutes],
  );
  res.json({ tickets: rows });
});

surveysRouter.post("/sent/:ticketId", async (req, res) => {
  const ticketId = ticketIdSchema.parse(req.params.ticketId);
  await pool.query(`update tickets set survey_sent_at = now() where id = $1`, [ticketId]);
  await recordEvent(pool, ticketId, "survey_sent", "n8n");
  res.json({ ok: true });
});

surveysRouter.get("/:token", async (req, res) => {
  const { rows } = await pool.query(
    `select t.subject, t.csat_score as "score", split_part(c.name, ' ', 1) as "firstName"
     from tickets t join customers c on c.id = t.customer_id
     where t.survey_token = $1`,
    [tokenSchema.parse(req.params.token)],
  );
  if (!rows[0]) {
    throw new NotFoundError("survey");
  }
  res.json(rows[0]);
});

surveysRouter.post("/:token", async (req, res) => {
  const token = tokenSchema.parse(req.params.token);
  const { score, comment } = answerSchema.parse(req.body);

  const ticketId = await inTransaction(async (client) => {
    const { rows } = await client.query(
      `update tickets
       set csat_score = $2, csat_comment = $3, updated_at = now()
       where survey_token = $1 and csat_score is null
       returning id, (select name from customers where id = customer_id) as "customerName"`,
      [token, score, comment || null],
    );
    if (!rows[0]) {
      throw new ConflictError("survey_answered", "This survey has already been answered");
    }
    await recordEvent(client, rows[0].id, "csat_received", rows[0].customerName, `${score}/5${comment ? ` · “${comment}”` : ""}`);
    return rows[0].id as number;
  });

  if (score <= lowScoreThreshold) {
    await startWorkflow("low-csat", { ticketId });
  }

  res.status(201).json({ ok: true });
});
