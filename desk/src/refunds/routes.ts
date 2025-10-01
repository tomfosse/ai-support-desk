import { Router } from "express";
import { z } from "zod";
import { inTransaction } from "../db.js";
import { ConflictError, NotFoundError } from "../errors.js";
import { recordEvent } from "../events.js";

export const refundsRouter = Router();

const refundSchema = z.object({
  orderNumber: z.string().trim().toUpperCase(),
  ticketId: z.number().int().positive(),
  amount: z.number().positive(),
  reason: z.string().trim().min(1).max(500),
  approvedBy: z.string().trim().min(1).max(200),
});

const euros = new Intl.NumberFormat("en-GB", { style: "currency", currency: "EUR" });

refundsRouter.post("/", async (req, res) => {
  const refund = refundSchema.parse(req.body);

  const id = await inTransaction(async (client) => {
    const { rows } = await client.query(
      `select o.id, o.total::float8 as total,
         coalesce((select sum(r.amount) from refunds r where r.order_id = o.id), 0)::float8 as refunded
       from orders o where o.number = $1
       for update`,
      [refund.orderNumber],
    );
    const order = rows[0];
    if (!order) {
      throw new NotFoundError("order");
    }
    if (refund.amount > order.total - order.refunded + 0.001) {
      throw new ConflictError(
        "refund_exceeds_order",
        `Only ${euros.format(order.total - order.refunded)} can still be refunded on ${refund.orderNumber}`,
      );
    }

    const { rows: created } = await client.query(
      `insert into refunds (order_id, ticket_id, amount, reason, approved_by)
       values ($1, $2, $3, $4, $5)
       returning id`,
      [order.id, refund.ticketId, refund.amount, refund.reason, refund.approvedBy],
    );
    await recordEvent(
      client,
      refund.ticketId,
      "refund_issued",
      refund.approvedBy,
      `${euros.format(refund.amount)} on ${refund.orderNumber}`,
    );
    return created[0].id as number;
  });

  res.status(201).json({ id });
});
