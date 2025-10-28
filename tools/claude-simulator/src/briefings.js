import { classifyIntent } from "./triage.js";

const recoverySteps = {
  order_status: "Call the customer today with a firm delivery date and offer a €15 voucher for the trouble.",
  complaint: "Have the team lead call the customer today, confirm a delivery slot in writing and add a €50 voucher on top of the delivery fee refund.",
  damaged_item: "Check that the refund or replacement has actually gone out, then call to apologise and offer 10 % off the next order.",
  return_refund: "Call the customer, explain the policy decision in person and, as a gesture, offer free return shipping or a €20 voucher.",
  cancel_or_change: "Confirm in writing that the change was applied to the order and send the tracking link as soon as it ships.",
  product_question: "Reply personally with a clearer answer and suggest an alternative product that fits the customer's need.",
  billing: "Email the requested document directly instead of pointing to the account page.",
  other: "Call the customer to understand what they expected and agree on a concrete next step.",
};

function field(prompt, label) {
  return prompt.match(new RegExp(`^${label}: (.*)$`, "m"))?.[1]?.trim() ?? "";
}

export function writeRecoveryNote(prompt) {
  const score = field(prompt, "Score");
  const comment = field(prompt, "Comment");
  const handledBy = field(prompt, "Handled by");
  const customer = field(prompt, "Customer");
  const conversation = prompt.slice(prompt.indexOf("Conversation:") + "Conversation:".length).trim();
  const firstCustomerMessage = conversation.split("\n\n---\n\n").find((block) => block.startsWith("Customer:")) ?? "";
  const topic = classifyIntent(firstCustomerMessage.replace(/^Customer: /, ""), false);
  const automatic = handledBy.startsWith("AI");
  const hasComment = comment && comment !== "none";

  const happened = `${customer.replace(" (VIP)", "")} contacted us about ${topic.replaceAll("_", " ")}. ${automatic ? "The reply was written by the AI and sent automatically without a human check." : "A support agent sent the reply."}`;
  const why = hasComment
    ? `They rated us ${score} and wrote: "${comment}".${/robot|bot|copy|template|générique|automatique/i.test(comment) ? " The answer felt automated rather than personal." : ""}`
    : `They rated us ${score} without a comment, so the answer most likely did not solve their actual problem.`;

  return [
    `What happened: ${happened}`,
    `Why the customer is unhappy: ${why}`,
    `How to make it right: ${recoverySteps[topic] ?? recoverySteps.other}${customer.includes("VIP") ? " This is a VIP customer: the team lead should make the call." : ""}`,
  ].join("\n");
}

const gapArticles = {
  safety_or_legal: "Anchoring tall furniture to the wall",
  order_status: "Who can ask about an order",
  other: "How to reach a person in our support team",
  complaint: "What we do when a delivery is late",
  return_refund: "Returning a large item",
  product_question: "Which products can be used outdoors",
};

export function writeDailyInsights(prompt) {
  const report = JSON.parse(prompt.slice(prompt.indexOf("{")));
  const { totals, intents, knowledgeGaps, escalations, lowCsat } = report;
  const real = totals.received - totals.spam;
  const automation = real ? Math.round((totals.answeredByAi / real) * 100) : 0;
  const topIntent = intents[0];

  const trend = topIntent
    ? `- ${real} new tickets, ${automation} % answered by the AI without a human; "${topIntent.intent.replaceAll("_", " ")}" leads with ${topIntent.tickets} tickets${topIntent.answeredByAi ? `, ${topIntent.answeredByAi} of them fully automated` : ""}.`
    : `- ${real} new tickets, ${automation} % answered by the AI without a human.`;

  const risk = escalations.length
    ? `- Risk today: ${escalations.length} escalation(s), starting with "${escalations[0].subject}" (${escalations[0].reason ?? "assigned to the team lead"}). ${totals.awaitingReview} draft(s) are still waiting for review.`
    : totals.awaitingReview
      ? `- Risk today: ${totals.awaitingReview} draft(s) waiting for review; clear them before their SLA runs out.`
      : "- Risk today: nothing waiting, the queue is clear.";

  const improvement = lowCsat.length
    ? `- Improve: ${lowCsat.length} low satisfaction score(s), e.g. ${lowCsat[0].customerName}; review those replies together this morning.`
    : knowledgeGaps.length
      ? `- Improve: ${knowledgeGaps.length} answer(s) had no help center article behind them; writing the articles below would let the AI answer them next time.`
      : `- Improve: median first reply is ${totals.medianFirstResponseMinutes === null ? "not measurable yet" : `${Math.round(totals.medianFirstResponseMinutes)} min`}; raising auto-send to billing and order status in French would lower it further.`;

  const missing = [...new Set(knowledgeGaps.map((gap) => gapArticles[gap.intent] ?? gapArticles.other))].slice(0, 3);

  return [trend, risk, improvement, `Missing help center articles: ${missing.length ? missing.join("; ") : "none"}`].join("\n");
}
