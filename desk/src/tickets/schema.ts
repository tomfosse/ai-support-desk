import { z } from "zod";

export const ticketStatuses = ["new", "triaged", "awaiting_review", "escalated", "answered", "resolved", "closed"] as const;
export const priorities = ["urgent", "high", "normal", "low"] as const;
export const intents = [
  "order_status",
  "damaged_item",
  "return_refund",
  "cancel_or_change",
  "product_question",
  "billing",
  "complaint",
  "safety_or_legal",
  "thanks",
  "spam",
  "other",
] as const;

export const ticketIdSchema = z.coerce.number().int().positive();

export const inboundMessageSchema = z.object({
  channel: z.enum(["email", "web_form"]),
  fromEmail: z.email().transform((email) => email.toLowerCase()),
  fromName: z.string().trim().max(200).optional(),
  subject: z.string().trim().max(500).default(""),
  body: z.string().trim().min(1).max(20_000),
  emailMessageId: z.string().max(500).optional(),
  inReplyTo: z.string().max(500).optional(),
  orderNumber: z.string().trim().max(40).optional(),
});

export const triageSchema = z.object({
  intent: z.enum(intents),
  priority: z.enum(priorities),
  sentiment: z.enum(["negative", "neutral", "positive"]),
  language: z.string().trim().min(2).max(5),
  summary: z.string().trim().min(1).max(500),
  orderNumber: z.string().trim().max(40).optional(),
});

export const listQuerySchema = z.object({
  view: z.enum(["review", "escalated", "open", "ai", "all"]).default("all"),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const replySchema = z.object({
  body: z.string().trim().min(1).max(20_000),
  author: z.string().trim().min(1).max(200),
  handledBy: z.enum(["ai", "agent"]),
  emailMessageId: z.string().max(500).optional(),
  resolve: z.boolean().default(false),
});

export const escalationSchema = z.object({
  reason: z.string().trim().min(1).max(500),
  assignee: z.string().trim().min(1).max(200),
  actor: z.string().trim().min(1).max(200).default("n8n"),
});

export const statusChangeSchema = z.object({
  status: z.enum(ticketStatuses),
  actor: z.string().trim().min(1).max(200),
  detail: z.string().trim().max(500).optional(),
});

export const noteSchema = z.object({
  author: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(5_000),
});

export const eventSchema = z.object({
  kind: z.enum(["sla_warning", "note"]),
  actor: z.string().trim().min(1).max(200),
  detail: z.string().trim().max(500).optional(),
});

export const slaQuerySchema = z.object({
  warnMinutes: z.coerce.number().int().min(0).max(24 * 60).default(30),
});

export type InboundMessage = z.infer<typeof inboundMessageSchema>;
export type Triage = z.infer<typeof triageSchema>;
export type Reply = z.infer<typeof replySchema>;
