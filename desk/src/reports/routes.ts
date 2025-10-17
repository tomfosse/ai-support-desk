import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";

export const reportsRouter = Router();

reportsRouter.get("/overview", async (_req, res) => {
  const { rows } = await pool.query(
    `select
       count(*) filter (where status = 'awaiting_review')::int as "awaitingReview",
       count(*) filter (where status = 'escalated')::int as escalated,
       count(*) filter (where waiting_since is not null and status not in ('resolved', 'closed') and sla_due_at < now())::int as "slaBreached",
       count(*) filter (where waiting_since is not null and status not in ('resolved', 'closed')
         and sla_due_at between now() and now() + interval '30 minutes')::int as "slaAtRisk",
       round(100.0 * count(*) filter (where handled_by = 'ai' and created_at > now() - interval '7 days')
         / nullif(count(*) filter (where first_response_at is not null and created_at > now() - interval '7 days'), 0))::int as "automationRate",
       (percentile_cont(0.5) within group (order by extract(epoch from first_response_at - created_at) / 60)
         filter (where first_response_at is not null and created_at > now() - interval '7 days'))::float8 as "medianFirstResponseMinutes",
       round(avg(csat_score) filter (where csat_score is not null and created_at > now() - interval '30 days'), 1)::float8 as csat
     from tickets`,
  );
  res.json(rows[0]);
});

const periodSchema = z.object({
  hours: z.coerce.number().int().min(1).max(24 * 31).default(24),
});

reportsRouter.get("/period", async (req, res) => {
  const { hours } = periodSchema.parse(req.query);
  const since = new Date(Date.now() - hours * 3600 * 1000);

  const [totals, intents, lowCsat, gaps, escalations] = await Promise.all([
    pool.query(
      `select
         count(*)::int as received,
         count(*) filter (where intent = 'spam')::int as spam,
         count(*) filter (where handled_by = 'ai')::int as "answeredByAi",
         count(*) filter (where handled_by = 'agent')::int as "answeredByAgents",
         count(*) filter (where status = 'awaiting_review')::int as "awaitingReview",
         count(*) filter (where escalated_at is not null)::int as escalated,
         count(*) filter (where first_response_at > sla_due_at or (first_response_at is null and sla_due_at < now()))::int as "slaBreaches",
         (percentile_cont(0.5) within group (order by extract(epoch from first_response_at - created_at) / 60)
           filter (where first_response_at is not null))::float8 as "medianFirstResponseMinutes",
         round(avg(csat_score), 1)::float8 as csat,
         count(csat_score)::int as "csatResponses"
       from tickets
       where created_at >= $1`,
      [since],
    ),
    pool.query(
      `select intent, count(*)::int as tickets,
         count(*) filter (where handled_by = 'ai')::int as "answeredByAi"
       from tickets
       where created_at >= $1 and intent is not null and intent <> 'spam'
       group by intent
       order by tickets desc`,
      [since],
    ),
    pool.query(
      `select t.id, t.subject, t.csat_score as score, t.csat_comment as comment, c.name as "customerName"
       from tickets t join customers c on c.id = t.customer_id
       where t.csat_score <= 2 and t.updated_at >= $1
       order by t.updated_at desc`,
      [since],
    ),
    pool.query(
      `select t.id, t.summary, t.intent
       from drafts d join tickets t on t.id = d.ticket_id
       where d.created_at >= $1 and (jsonb_array_length(d.sources) = 0 or 'no_policy_found' = any (d.risk_flags))
       order by d.created_at desc
       limit 20`,
      [since],
    ),
    pool.query(
      `select t.id, t.subject, t.assignee, e.detail as reason
       from tickets t
       join lateral (
         select detail from ticket_events where ticket_id = t.id and kind = 'escalated' order by created_at desc limit 1
       ) e on true
       where t.escalated_at >= $1
       order by t.escalated_at desc`,
      [since],
    ),
  ]);

  res.json({
    hours,
    since: since.toISOString(),
    totals: totals.rows[0],
    intents: intents.rows,
    lowCsat: lowCsat.rows,
    knowledgeGaps: gaps.rows,
    escalations: escalations.rows,
  });
});
