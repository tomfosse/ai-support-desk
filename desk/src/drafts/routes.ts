import { Router } from "express";
import { z } from "zod";
import { inTransaction, pool } from "../db.js";
import { ConflictError, NotFoundError } from "../errors.js";
import { recordEvent } from "../events.js";
import { ticketIdSchema } from "../tickets/schema.js";

export const ticketDraftsRouter = Router({ mergeParams: true });
export const draftsRouter = Router();

const proposedActionSchema = z.object({
  type: z.enum(["refund", "cancel_order", "replacement", "address_change"]),
  orderNumber: z.string().trim().max(40),
  amount: z.number().nonnegative().nullish(),
  details: z.string().trim().max(500).nullish(),
});

const newDraftSchema = z.object({
  body: z.string().trim().min(1).max(10_000),
  confidence: z.number().min(0).max(1),
  sources: z.array(z.object({ slug: z.string(), title: z.string() })).max(10).default([]),
  proposedAction: proposedActionSchema.nullish(),
  riskFlags: z.array(z.string().trim().max(60)).max(10).default([]),
  route: z.enum(["auto_send", "review"]),
  routeReasons: z.array(z.string().trim().max(200)).max(10).default([]),
});

const draftIdSchema = z.coerce.number().int().positive();

ticketDraftsRouter.post("/", async (req, res) => {
  const ticketId = ticketIdSchema.parse((req.params as { id: string }).id);
  const draft = newDraftSchema.parse(req.body);

  const id = await inTransaction(async (client) => {
    const { rows } = await client.query(
      `insert into drafts (ticket_id, body, confidence, sources, proposed_action, risk_flags, route, route_reasons)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       returning id`,
      [
        ticketId,
        draft.body,
        draft.confidence,
        JSON.stringify(draft.sources),
        draft.proposedAction ? JSON.stringify(draft.proposedAction) : null,
        draft.riskFlags,
        draft.route,
        draft.routeReasons,
      ],
    );
    if (draft.route === "review") {
      await client.query(`update tickets set status = 'awaiting_review', updated_at = now() where id = $1`, [ticketId]);
    }
    await recordEvent(
      client,
      ticketId,
      "draft_ready",
      "Claude",
      draft.route === "auto_send"
        ? `Confidence ${Math.round(draft.confidence * 100)} %, sent automatically`
        : `Confidence ${Math.round(draft.confidence * 100)} %, sent for review: ${draft.routeReasons.join(", ")}`,
    );
    return rows[0].id as number;
  });

  res.status(201).json({ id });
});

draftsRouter.get("/:id", async (req, res) => {
  const { rows } = await pool.query(
    `select d.id, d.ticket_id as "ticketId", d.body, d.final_body as "finalBody", d.status,
       d.proposed_action as "proposedAction", d.apply_action as "applyAction", d.reviewed_by as "reviewedBy",
       t.subject, t.language, c.name as "customerName", c.email as "customerEmail",
       (select m.email_message_id from messages m
        where m.ticket_id = t.id and m.direction = 'inbound' and m.email_message_id is not null
        order by m.created_at desc limit 1) as "replyToMessageId"
     from drafts d
     join tickets t on t.id = d.ticket_id
     join customers c on c.id = t.customer_id
     where d.id = $1`,
    [draftIdSchema.parse(req.params.id)],
  );
  if (!rows[0]) {
    throw new NotFoundError("draft");
  }
  res.json(rows[0]);
});
