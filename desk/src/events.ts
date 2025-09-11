import type { Queryable } from "./db.js";

export async function recordEvent(db: Queryable, ticketId: number, kind: string, actor: string, detail?: string | null) {
  await db.query(
    `insert into ticket_events (ticket_id, kind, actor, detail) values ($1, $2, $3, $4)`,
    [ticketId, kind, actor, detail ?? null],
  );
}
