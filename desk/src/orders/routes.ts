import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { pool } from "../db.js";
import { NotFoundError } from "../errors.js";

export const ordersRouter = Router();

const orderNumberSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .pipe(z.string().regex(/^OAK-\d{5}$/, "Order numbers look like OAK-12345"));

const orderColumns = `
  o.id,
  o.number,
  o.status,
  o.items,
  o.total::float8 as total,
  o.shipping_address as "shippingAddress",
  o.carrier,
  o.tracking_number as "trackingNumber",
  o.tracking_events as "trackingEvents",
  o.estimated_delivery::text as "estimatedDelivery",
  o.placed_at as "placedAt",
  o.shipped_at as "shippedAt",
  o.delivered_at as "deliveredAt",
  c.email as "customerEmail",
  c.name as "customerName",
  coalesce((select sum(r.amount) from refunds r where r.order_id = o.id), 0)::float8 as "refundedAmount"
`;

async function findOrder(number: string) {
  const { rows } = await pool.query(
    `select ${orderColumns} from orders o join customers c on c.id = o.customer_id where o.number = $1`,
    [number],
  );
  return rows[0] ?? null;
}

ordersRouter.get("/by-customer/:email", async (req, res) => {
  const email = z.email().parse(req.params.email.toLowerCase());
  const { rows } = await pool.query(
    `select ${orderColumns}
     from orders o join customers c on c.id = o.customer_id
     where c.email = $1
     order by o.placed_at desc
     limit 10`,
    [email],
  );
  res.json({ orders: rows });
});

ordersRouter.get("/:number", async (req, res) => {
  const order = await findOrder(orderNumberSchema.parse(req.params.number));
  if (!order) {
    throw new NotFoundError("order");
  }
  res.json(order);
});

ordersRouter.get("/:number/refund-eligibility", async (req, res) => {
  const order = await findOrder(orderNumberSchema.parse(req.params.number));
  if (!order) {
    throw new NotFoundError("order");
  }

  const refundable = Math.max(0, order.total - order.refundedAmount);
  const daysSinceDelivery = order.deliveredAt
    ? Math.floor((Date.now() - new Date(order.deliveredAt).getTime()) / 86_400_000)
    : null;

  const base = {
    orderNumber: order.number,
    orderStatus: order.status,
    total: order.total,
    alreadyRefunded: order.refundedAmount,
    daysSinceDelivery,
    returnWindowDays: config.returnWindowDays,
    damageReportWindowDays: config.damageReportWindowDays,
  };

  if (order.status === "processing") {
    res.json({ ...base, canCancel: true, returnEligible: false, damageClaimEligible: false, maxRefundable: refundable,
      explanation: "The order has not shipped yet: it can be cancelled or changed free of charge." });
    return;
  }
  if (order.status !== "delivered" || daysSinceDelivery === null) {
    res.json({ ...base, canCancel: false, returnEligible: false, damageClaimEligible: false, maxRefundable: 0,
      explanation: order.status === "shipped"
        ? "The order is in transit: it can be refused on delivery or returned once delivered."
        : `The order is ${order.status}: no further refund is possible.` });
    return;
  }

  const returnEligible = daysSinceDelivery <= config.returnWindowDays && refundable > 0;
  const damageClaimEligible = daysSinceDelivery <= config.damageReportWindowDays && refundable > 0;
  res.json({
    ...base,
    canCancel: false,
    returnEligible,
    damageClaimEligible,
    maxRefundable: returnEligible || damageClaimEligible ? refundable : 0,
    explanation: returnEligible
      ? `Delivered ${daysSinceDelivery} days ago: within the ${config.returnWindowDays}-day return window.`
      : `Delivered ${daysSinceDelivery} days ago: outside the ${config.returnWindowDays}-day return window, only the 2-year warranty applies.`,
  });
});
