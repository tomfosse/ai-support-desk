import { Router } from "express";
import { z } from "zod";
import { startWorkflow } from "../automation.js";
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

const approvalSchema = z.object({
  reviewer: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10_000).optional(),
  applyAction: z.boolean().default(true),
});

const rejectionSchema = z.object({
  reviewer: z.string().trim().min(1).max(200),
  reason: z.string().trim().min(1).max(1_000),
});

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

draftsRouter.post("/:id/approve", async (req, res) => {
  const draftId = draftIdSchema.parse(req.params.id);
  const { reviewer, body, applyAction } = approvalSchema.parse(req.body);

  await inTransaction(async (client) => {
    const { rows } = await client.query(
      `update drafts
       set status = 'approved', final_body = coalesce($2, body), apply_action = $3, reviewed_by = $4, decided_at = now()
       where id = $1 and status = 'pending'
       returning ticket_id, body <> coalesce($2, body) as edited`,
      [draftId, body ?? null, applyAction, reviewer],
    );
    if (!rows[0]) {
      throw new ConflictError("draft_decided", "This draft has already been reviewed");
    }
    await recordEvent(client, rows[0].ticket_id, "draft_approved", reviewer, rows[0].edited ? "Edited before sending" : null);
  });

  await startWorkflow("send-reply", { draftId });
  res.status(202).json({ ok: true });
});

draftsRouter.post("/:id/reject", async (req, res) => {
  const draftId = draftIdSchema.parse(req.params.id);
  const { reviewer, reason } = rejectionSchema.parse(req.body);

  await inTransaction(async (client) => {
    const { rows } = await client.query(
      `update drafts set status = 'rejected', reviewed_by = $2, decided_at = now()
       where id = $1 and status = 'pending'
       returning ticket_id`,
      [draftId, reviewer],
    );
    if (!rows[0]) {
      throw new ConflictError("draft_decided", "This draft has already been reviewed");
    }
    const ticketId = rows[0].ticket_id;
    await client.query(
      `update tickets set status = 'triaged', assignee = $2, updated_at = now() where id = $1`,
      [ticketId, reviewer],
    );
    await client.query(
      `insert into messages (ticket_id, direction, author, body) values ($1, 'internal', $2, $3)`,
      [ticketId, reviewer, `Draft rejected: ${reason}`],
    );
    await recordEvent(client, ticketId, "draft_rejected", reviewer, reason);
  });

  res.json({ ok: true });
});

draftsRouter.post("/:id/sent", async (req, res) => {
  const { rowCount } = await pool.query(
    `update drafts set status = 'sent', decided_at = coalesce(decided_at, now()) where id = $1 and status in ('pending', 'approved')`,
    [draftIdSchema.parse(req.params.id)],
  );
  if (!rowCount) {
    throw new ConflictError("draft_not_sendable", "Only pending or approved drafts can be marked as sent");
  }
  res.json({ ok: true });
});
