import { config } from "../config.js";
import { inTransaction, pool, type Queryable } from "../db.js";
import { ConflictError, NotFoundError } from "../errors.js";
import { recordEvent } from "../events.js";
import type { InboundMessage, Reply, Triage } from "./schema.js";

const ticketColumns = `
  t.id,
  t.subject,
  t.status,
  t.channel,
  t.intent,
  t.priority,
  t.sentiment,
  t.language,
  t.summary,
  t.order_number as "orderNumber",
  t.handled_by as "handledBy",
  t.assignee,
  t.waiting_since as "waitingSince",
  t.sla_due_at as "slaDueAt",
  t.first_response_at as "firstResponseAt",
  t.escalated_at as "escalatedAt",
  t.resolved_at as "resolvedAt",
  t.csat_score as "csatScore",
  t.csat_comment as "csatComment",
  t.reopen_count as "reopenCount",
  t.created_at as "createdAt",
  t.updated_at as "updatedAt",
  json_build_object('id', c.id, 'name', c.name, 'email', c.email, 'language', c.language, 'isVip', c.is_vip) as customer,
  (
    select json_build_object('id', d.id, 'confidence', d.confidence::float8, 'route', d.route, 'status', d.status)
    from drafts d where d.ticket_id = t.id order by d.created_at desc limit 1
  ) as "latestDraft"
`;

const views: Record<string, string> = {
  review: `t.status = 'awaiting_review'`,
  escalated: `t.status = 'escalated'`,
  open: `t.status in ('new', 'triaged', 'awaiting_review', 'escalated')`,
  ai: `t.handled_by = 'ai'`,
  all: `true`,
};

const subjectReference = /\[Oakline #(\d+)\]/i;

export async function listTickets(view: string, limit: number) {
  const { rows } = await pool.query(
    `select ${ticketColumns}
     from tickets t
     join customers c on c.id = t.customer_id
     where ${views[view]}
     order by
       case when t.waiting_since is null then 1 else 0 end,
       t.sla_due_at nulls last,
       t.updated_at desc
     limit $1`,
    [limit],
  );
  return rows;
}

export async function findTicket(id: number) {
  const { rows } = await pool.query(
    `select ${ticketColumns}
     from tickets t
     join customers c on c.id = t.customer_id
     where t.id = $1`,
    [id],
  );
  const ticket = rows[0];
  if (!ticket) {
    return null;
  }

  const [messages, drafts, events, orders] = await Promise.all([
    pool.query(
      `select id, direction, author, body, created_at as "createdAt"
       from messages where ticket_id = $1 order by created_at, id`,
      [id],
    ),
    pool.query(
      `select id, body, confidence::float8 as confidence, sources, proposed_action as "proposedAction",
         risk_flags as "riskFlags", route, route_reasons as "routeReasons", status, final_body as "finalBody",
         reviewed_by as "reviewedBy", created_at as "createdAt", decided_at as "decidedAt"
       from drafts where ticket_id = $1 order by created_at desc`,
      [id],
    ),
    pool.query(
      `select id, kind, actor, detail, created_at as "createdAt"
       from ticket_events where ticket_id = $1 order by created_at, id`,
      [id],
    ),
    pool.query(
      `select number, status, total::float8 as total, items, carrier, tracking_number as "trackingNumber",
         estimated_delivery::text as "estimatedDelivery", placed_at as "placedAt", delivered_at as "deliveredAt"
       from orders where customer_id = $1 order by placed_at desc`,
      [ticket.customer.id],
    ),
  ]);

  return { ...ticket, messages: messages.rows, drafts: drafts.rows, events: events.rows, orders: orders.rows };
}

async function findThread(db: Queryable, customerId: number, message: InboundMessage): Promise<number | null> {
  if (message.inReplyTo) {
    const { rows } = await db.query(
      `select m.ticket_id from messages m join tickets t on t.id = m.ticket_id
       where m.email_message_id = $1 and t.customer_id = $2`,
      [message.inReplyTo, customerId],
    );
    if (rows[0]) {
      return rows[0].ticket_id;
    }
  }

  const reference = message.subject.match(subjectReference);
  if (reference) {
    const { rows } = await db.query(`select id from tickets where id = $1 and customer_id = $2`, [
      Number(reference[1]),
      customerId,
    ]);
    if (rows[0]) {
      return rows[0].id;
    }
  }

  return null;
}

export async function receiveInboundMessage(message: InboundMessage) {
  return inTransaction(async (client) => {
    if (message.emailMessageId) {
      const { rows } = await client.query(`select ticket_id from messages where email_message_id = $1`, [
        message.emailMessageId,
      ]);
      if (rows[0]) {
        return { ticketId: rows[0].ticket_id as number, isNewTicket: false, isDuplicate: true, reopened: false };
      }
    }

    const { rows: customers } = await client.query(
      `insert into customers (email, name)
       values ($1, $2)
       on conflict (email) do update set name = customers.name
       returning id, name`,
      [message.fromEmail, message.fromName || message.fromEmail.split("@")[0]],
    );
    const customer = customers[0];
    const author = `${customer.name} <${message.fromEmail}>`;

    const threadId = await findThread(client, customer.id, message);
    let ticketId: number;
    let reopened = false;

    if (threadId) {
      ticketId = threadId;
      const { rows } = await client.query(`select status from tickets where id = $1 for update`, [ticketId]);
      reopened = ["answered", "resolved", "closed"].includes(rows[0].status);
      await client.query(
        `update tickets
         set status = 'new',
           waiting_since = coalesce(waiting_since, now()),
           reopen_count = reopen_count + $2,
           resolved_at = null,
           updated_at = now()
         where id = $1`,
        [ticketId, reopened ? 1 : 0],
      );
      await recordEvent(client, ticketId, reopened ? "reopened" : "customer_replied", author);
    } else {
      const subject = message.subject.replace(/^((re|fwd?|tr)\s*:\s*)+/i, "") || message.body.slice(0, 80);
      const { rows } = await client.query(
        `insert into tickets (customer_id, channel, subject, order_number, waiting_since)
         values ($1, $2, $3, $4, now())
         returning id`,
        [customer.id, message.channel, subject, message.orderNumber ?? null],
      );
      ticketId = rows[0].id as number;
      await recordEvent(client, ticketId, "received", author, message.channel === "email" ? "By email" : "From the contact form");
    }

    await client.query(
      `insert into messages (ticket_id, direction, author, body, email_message_id)
       values ($1, 'inbound', $2, $3, $4)`,
      [ticketId, author, message.body, message.emailMessageId ?? null],
    );

    return { ticketId, isNewTicket: !threadId, isDuplicate: false, reopened };
  });
}

export async function applyTriage(id: number, triage: Triage) {
  return inTransaction(async (client) => {
    const { rows } = await client.query(
      `update tickets
       set intent = $2,
         priority = $3,
         sentiment = $4,
         language = $5,
         summary = $6,
         order_number = coalesce($7, order_number),
         sla_due_at = case when waiting_since is null then null else waiting_since + make_interval(mins => $8) end,
         status = case when status = 'new' then 'triaged' else status end,
         updated_at = now()
       where id = $1
       returning id, sla_due_at as "slaDueAt"`,
      [
        id,
        triage.intent,
        triage.priority,
        triage.sentiment,
        triage.language,
        triage.summary,
        triage.orderNumber ?? null,
        Math.round(config.firstResponseHours[triage.priority] * 60),
      ],
    );
    if (!rows[0]) {
      throw new NotFoundError("ticket");
    }
    await recordEvent(
      client,
      id,
      "triaged",
      "Claude",
      `${triage.intent.replaceAll("_", " ")} · ${triage.priority} priority · ${triage.sentiment} · ${triage.language}`,
    );
    return rows[0];
  });
}

export async function recordReply(id: number, reply: Reply) {
  return inTransaction(async (client) => {
    const { rows } = await client.query(
      `update tickets
       set status = $2,
         handled_by = $3,
         first_response_at = coalesce(first_response_at, now()),
         waiting_since = null,
         resolved_at = case when $2 = 'resolved' then now() else resolved_at end,
         updated_at = now()
       where id = $1 and status <> 'closed'
       returning id`,
      [id, reply.resolve ? "resolved" : "answered", reply.handledBy],
    );
    if (!rows[0]) {
      throw new ConflictError("ticket_closed", "This ticket is closed or does not exist");
    }
    await client.query(
      `insert into messages (ticket_id, direction, author, body, email_message_id)
       values ($1, 'outbound', $2, $3, $4)`,
      [id, reply.author, reply.body, reply.emailMessageId ?? null],
    );
    await recordEvent(client, id, reply.handledBy === "ai" ? "auto_replied" : "replied", reply.author);
  });
}

export async function escalateTicket(id: number, reason: string, assignee: string, actor: string) {
  return inTransaction(async (client) => {
    const { rows } = await client.query(
      `update tickets
       set status = 'escalated', assignee = $2, escalated_at = coalesce(escalated_at, now()), updated_at = now()
       where id = $1 and status not in ('resolved', 'closed')
       returning id`,
      [id, assignee],
    );
    if (!rows[0]) {
      throw new ConflictError("ticket_not_open", "Only open tickets can be escalated");
    }
    await recordEvent(client, id, "escalated", actor, `${reason} → ${assignee}`);
  });
}

export async function changeStatus(id: number, status: string, actor: string, detail?: string) {
  return inTransaction(async (client) => {
    const { rows } = await client.query(
      `update tickets
       set status = $2,
         waiting_since = case when $2 in ('resolved', 'closed') then null else waiting_since end,
         resolved_at = case when $2 = 'resolved' then now() else resolved_at end,
         updated_at = now()
       where id = $1
       returning id`,
      [id, status],
    );
    if (!rows[0]) {
      throw new NotFoundError("ticket");
    }
    await recordEvent(client, id, status, actor, detail);
  });
}

export async function addInternalNote(id: number, author: string, body: string) {
  await pool.query(
    `insert into messages (ticket_id, direction, author, body) values ($1, 'internal', $2, $3)`,
    [id, author, body],
  );
  await recordEvent(pool, id, "note", author);
}

export async function findSlaRisks(warnMinutes: number) {
  const { rows } = await pool.query(
    `select t.id, t.subject, t.status, t.priority, t.intent, t.summary, t.assignee,
       t.sla_due_at as "slaDueAt", t.waiting_since as "waitingSince", t.escalated_at as "escalatedAt",
       c.name as "customerName", c.is_vip as "isVip",
       round(extract(epoch from (t.sla_due_at - now())) / 60)::int as "minutesLeft",
       t.sla_due_at < now() as breached,
       exists (
         select 1 from ticket_events e
         where e.ticket_id = t.id and e.kind = 'sla_warning' and e.created_at >= t.waiting_since
       ) as "alreadyWarned"
     from tickets t
     join customers c on c.id = t.customer_id
     where t.waiting_since is not null
       and t.status not in ('resolved', 'closed')
       and t.sla_due_at < now() + make_interval(mins => $1)
     order by t.sla_due_at`,
    [warnMinutes],
  );
  return rows;
}
