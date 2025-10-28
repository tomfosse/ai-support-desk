import { randomUUID } from "node:crypto";
import { findOrderNumber, latestCustomerMessage, readCustomerLine, readField } from "./conversation.js";
import { composeReply } from "./replies.js";

const intentsNeedingOrder = ["order_status", "damaged_item", "return_refund", "cancel_or_change", "complaint", "billing"];
const intentsNeedingEligibility = ["damaged_item", "return_refund", "cancel_or_change", "complaint"];

const helpCenterQueries = {
  order_status: "delivery times tracking parcel",
  damaged_item: "item arrived damaged broken refund replacement",
  return_refund: "return item refund window",
  cancel_or_change: "cancel change order delivery address",
  complaint: "large item delivery missed slot",
  billing: "invoice download VAT",
  product_question: "solid wood oak care outdoor use",
  other: "contact customer care",
};

function toolUse(name, input) {
  return { type: "tool_use", id: `toolu_${randomUUID().replaceAll("-", "").slice(0, 24)}`, name, input };
}

function readToolResults(messages) {
  const calls = new Map();
  for (const message of messages) {
    if (message.role !== "assistant" || !Array.isArray(message.content)) {
      continue;
    }
    for (const block of message.content) {
      if (block.type === "tool_use") {
        calls.set(block.id, { name: block.name, input: block.input });
      }
    }
  }

  const results = [];
  for (const message of messages) {
    if (message.role !== "user" || !Array.isArray(message.content)) {
      continue;
    }
    for (const block of message.content) {
      if (block.type !== "tool_result") {
        continue;
      }
      const call = calls.get(block.tool_use_id);
      const raw = Array.isArray(block.content)
        ? block.content.map((part) => part.text ?? "").join("")
        : String(block.content ?? "");
      let data = null;
      try {
        data = JSON.parse(raw);
      } catch {
        data = null;
      }
      results.push({ name: call?.name, input: call?.input, data, raw });
    }
  }
  return results;
}

function unwrap(data) {
  if (Array.isArray(data)) {
    return data.length === 1 ? unwrap(data[0]) : data;
  }
  if (data && typeof data === "object" && "response" in data && Object.keys(data).length === 1) {
    return unwrap(data.response);
  }
  return data;
}

function collectFacts(results) {
  const facts = { order: null, orderMissing: false, orders: null, eligibility: null, articles: [] };
  for (const result of results) {
    const data = unwrap(result.data);
    if (result.name === "get_order") {
      if (data?.number) {
        facts.order = data;
      } else {
        facts.orderMissing = true;
      }
    }
    if (result.name === "list_customer_orders") {
      facts.orders = data?.orders ?? [];
    }
    if (result.name === "check_refund_eligibility" && data?.orderNumber) {
      facts.eligibility = data;
    }
    if (result.name === "search_help_center") {
      for (const article of data?.articles ?? []) {
        if (!facts.articles.some((known) => known.slug === article.slug)) {
          facts.articles.push(article);
        }
      }
    }
  }
  return facts;
}

function pickRelevantOrder(orders, intent) {
  if (!orders?.length) {
    return null;
  }
  if (["damaged_item", "return_refund"].includes(intent)) {
    return orders.find((order) => order.status === "delivered") ?? orders[0];
  }
  if (intent === "cancel_or_change") {
    return orders.find((order) => order.status === "processing") ?? orders[0];
  }
  return orders.find((order) => ["shipped", "processing"].includes(order.status)) ?? orders[0];
}

export function answerAgentTurn(messages, prompt) {
  const customer = readCustomerLine(prompt);
  const language = readField(prompt, "Language to reply in") || "en";
  const triage = readField(prompt, "Triage");
  const intent = triage.split(",")[0].trim() || "other";
  const latest = latestCustomerMessage(prompt);
  const mentionedOrder = findOrderNumber(readField(prompt, "Order mentioned")) ?? findOrderNumber(latest);

  const results = readToolResults(messages);
  const called = new Set(results.map((result) => result.name));
  const facts = collectFacts(results);

  if (results.length === 0) {
    const calls = [];
    if (mentionedOrder) {
      calls.push(toolUse("get_order", { orderNumber: mentionedOrder }));
      if (intentsNeedingEligibility.includes(intent)) {
        calls.push(toolUse("check_refund_eligibility", { orderNumber: mentionedOrder }));
      }
    } else if (intentsNeedingOrder.includes(intent)) {
      calls.push(toolUse("list_customer_orders", {}));
    }
    calls.push(toolUse("search_help_center", { q: helpCenterQueries[intent] ?? helpCenterQueries.other }));
    if (intent === "product_question") {
      calls.push(toolUse("search_help_center", { q: "warranty exclusions outdoor" }));
    }
    const thought = mentionedOrder
      ? `I'll look up order ${mentionedOrder} and the relevant Oakline policy before answering.`
      : "I'll check the customer's orders and the help center before answering.";
    return [{ type: "text", text: thought }, ...calls];
  }

  if (!facts.order && facts.orders && !called.has("get_order")) {
    const relevant = pickRelevantOrder(facts.orders, intent);
    if (relevant) {
      const calls = [toolUse("get_order", { orderNumber: relevant.number })];
      if (intentsNeedingEligibility.includes(intent)) {
        calls.push(toolUse("check_refund_eligibility", { orderNumber: relevant.number }));
      }
      return [{ type: "text", text: `The most likely order is ${relevant.number}, let me check it.` }, ...calls];
    }
  }

  const draft = composeReply({ customer, language, intent, latest, facts, mentionedOrder });
  return [toolUse("format_final_json_response", { output: draft })];
}
