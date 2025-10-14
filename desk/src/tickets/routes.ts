import { Router } from "express";
import { pool } from "../db.js";
import { NotFoundError } from "../errors.js";
import { recordEvent } from "../events.js";
import {
  addInternalNote,
  applyTriage,
  changeStatus,
  escalateTicket,
  findSlaRisks,
  findTicket,
  listTickets,
  receiveInboundMessage,
  recordReply,
} from "./repository.js";
import {
  escalationSchema,
  eventSchema,
  inboundMessageSchema,
  listQuerySchema,
  noteSchema,
  replySchema,
  slaQuerySchema,
  statusChangeSchema,
  ticketIdSchema,
  triageSchema,
} from "./schema.js";

export const ticketsRouter = Router();

ticketsRouter.get("/", async (req, res) => {
  const { view, limit } = listQuerySchema.parse(req.query);
  res.json({ tickets: await listTickets(view, limit) });
});

ticketsRouter.post("/inbound", async (req, res) => {
  const message = inboundMessageSchema.parse(req.body);
  const result = await receiveInboundMessage(message);
  res.status(result.isNewTicket ? 201 : 200).json(result);
});

ticketsRouter.get("/sla-risks", async (req, res) => {
  const { warnMinutes } = slaQuerySchema.parse(req.query);
  res.json({ tickets: await findSlaRisks(warnMinutes) });
});

ticketsRouter.get("/:id", async (req, res) => {
  const ticket = await findTicket(ticketIdSchema.parse(req.params.id));
  if (!ticket) {
    throw new NotFoundError("ticket");
  }
  res.json(ticket);
});

ticketsRouter.post("/:id/triage", async (req, res) => {
  const triage = triageSchema.parse(req.body);
  res.json(await applyTriage(ticketIdSchema.parse(req.params.id), triage));
});

ticketsRouter.post("/:id/replies", async (req, res) => {
  const reply = replySchema.parse(req.body);
  await recordReply(ticketIdSchema.parse(req.params.id), reply);
  res.status(201).json({ ok: true });
});

ticketsRouter.post("/:id/escalate", async (req, res) => {
  const { reason, assignee, actor } = escalationSchema.parse(req.body);
  await escalateTicket(ticketIdSchema.parse(req.params.id), reason, assignee, actor);
  res.json({ ok: true });
});

ticketsRouter.patch("/:id/status", async (req, res) => {
  const { status, actor, detail } = statusChangeSchema.parse(req.body);
  await changeStatus(ticketIdSchema.parse(req.params.id), status, actor, detail);
  res.json({ ok: true });
});

ticketsRouter.post("/:id/notes", async (req, res) => {
  const { author, body } = noteSchema.parse(req.body);
  await addInternalNote(ticketIdSchema.parse(req.params.id), author, body);
  res.status(201).json({ ok: true });
});

ticketsRouter.post("/:id/events", async (req, res) => {
  const { kind, actor, detail } = eventSchema.parse(req.body);
  await recordEvent(pool, ticketIdSchema.parse(req.params.id), kind, actor, detail);
  res.status(201).json({ ok: true });
});
