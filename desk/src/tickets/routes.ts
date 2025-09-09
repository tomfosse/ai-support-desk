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

ticketsRouter.get("/:id", async (req, res) => {
  const ticket = await findTicket(ticketIdSchema.parse(req.params.id));
  if (!ticket) {
    throw new NotFoundError("ticket");
  }
  res.json(ticket);
});
