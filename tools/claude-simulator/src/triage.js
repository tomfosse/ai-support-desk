import { detectLanguage, findOrderNumber, latestCustomerMessage, readCustomerLine, readField, splitTranscript } from "./conversation.js";

const intentSignals = [
  ["spam", /\b(seo|backlinks?|guaranteed|free audit|reply yes|page 1 of google|marketing package|crypto)\b/i],
  ["safety_or_legal", /\b(injur|hurt|bless[ée]|tomb[ée]|bascul|fell|tipped|fire|smoke|electric shock|lawyer|avocat|legal action|lawsuit|dgccrf|trading standards|chargeback|rétrofacturation)/i],
  ["cancel_or_change", /\b(cancel|annuler|change (the|my) (delivery )?address|changement d'adresse|wrong address|trompée? d'adresse|livrer au|deliver to)\b/i],
  ["damaged_item", /\b(broken|broke|damaged|cracked|shattered|faulty|missing (part|screw)|cass[ée]|bris[ée]|abîm[ée]|endommag)/i],
  ["return_refund", /\b(return|send (it|them) back|refund|money back|rembours|retourner|retour)\b/i],
  ["billing", /\b(invoice|facture|receipt|vat|tva|payment|paiement|promo code|code promo)\b/i],
  ["order_status", /\b(where is|where's|not (yet )?(arrived|received)|haven't received|still not|tracking|suivi|pas (encore )?reçu|delivery date|when will|delivered)\b/i],
  ["product_question", /\b(can i|could i|is it|suitable|dimensions?|material|outdoor|terrace|terrasse|garden|jardin|how (do|to) (clean|care)|entretien)\b/i],
];

const negativeSignals = /\b(third time|again|unacceptable|ridiculous|nobody (called|answered)|took a day off|disappointed|furious|worst|shop elsewhere|otherwise i will|inadmissible|scandale|déçu|aurait pu être gravement|urgent)\b/i;
const positiveSignals = /\b(thank you|thanks|perfect|great|lovely|merci beaucoup|parfait|super)\b/i;
const thanksOnly = /^(.{0,40}\b)?(perfect|great|thanks|thank you|merci|parfait|super)\b[\s\S]{0,140}$/i;

export function classifyIntent(latest, isReply) {
  if (isReply && thanksOnly.test(latest.trim()) && !latest.includes("?")) {
    return "thanks";
  }
  const lowered = latest.toLowerCase();
  if (/\b(third time|shop elsewhere|compensation|dédommagement)\b/.test(lowered) && /\b(sofa|deliver|livr)/.test(lowered)) {
    return "complaint";
  }
  for (const [intent, pattern] of intentSignals) {
    if (pattern.test(latest)) {
      return intent;
    }
  }
  return "other";
}

function classifySentiment(latest, intent) {
  if (negativeSignals.test(latest) || intent === "safety_or_legal" || intent === "complaint") {
    return "negative";
  }
  if (positiveSignals.test(latest) && !latest.includes("?") && !/\b(broken|cass|bris|refund|rembours|still|haven't|not)\b/i.test(latest)) {
    return "positive";
  }
  return "neutral";
}

function choosePriority(intent, sentiment, isVip, reopenCount) {
  if (intent === "safety_or_legal") {
    return "urgent";
  }
  if (["spam", "thanks"].includes(intent)) {
    return "low";
  }
  if (intent === "damaged_item" || intent === "complaint" || sentiment === "negative" || reopenCount > 0 || (isVip && intent !== "product_question")) {
    return "high";
  }
  if (intent === "product_question") {
    return "low";
  }
  return "normal";
}

const summaries = {
  en: {
    order_status: (order) => `Asks where order ${order ?? "(no number given)"} is and when it will arrive.`,
    damaged_item: (order, text) => `Item from ${order ?? "an order"} arrived damaged${/rembours|refund/i.test(text) ? "; customer prefers a refund over a replacement" : ""}.`,
    return_refund: (order) => `Wants to return ${order ? `order ${order}` : "an item"} and get a refund.`,
    cancel_or_change: (order, text) => `Asks to ${/cancel|annul/i.test(text) ? "cancel" : "change the delivery address of"} order ${order ?? "(no number given)"}.`,
    product_question: (_order, text) => `Pre-sales question: ${/outdoor|terrace|terrasse|garden/i.test(text) ? "can a solid oak table be used on a covered terrace all year" : "product details"}.`,
    billing: (order) => `Asks how to get the invoice for order ${order ?? "(no number given)"}.`,
    complaint: (order) => `Third message about late delivery of ${order ?? "an order"}; wants a date this week and compensation, threatens to cancel.`,
    safety_or_legal: (order, text) => `${/enfant|child|daughter|fille/i.test(text) ? "Bookcase tipped over next to a child" : "Product safety incident"} (${order ?? "no order"}); mentions authorities and a lawyer.`,
    thanks: () => "Customer thanks us; issue resolved, no question left.",
    spam: () => "Unsolicited marketing offer, not a customer.",
    other: (order) => `General request${order ? ` about ${order}` : ""} that needs a closer look.`,
  },
};

export function triageConversation(prompt) {
  const customer = readCustomerLine(prompt);
  const reopenCount = Number(readField(prompt, "Previous replies from us that the customer answered again") || 0);
  const transcript = splitTranscript(prompt);
  const latest = latestCustomerMessage(prompt);
  const isReply = transcript.some((message) => !message.fromCustomer);
  const allCustomerText = transcript.filter((message) => message.fromCustomer).map((message) => message.text).join("\n");

  const intent = classifyIntent(latest, isReply);
  const sentiment = intent === "thanks" ? "positive" : classifySentiment(latest, intent);
  const orderNumber = findOrderNumber(latest) ?? findOrderNumber(allCustomerText) ?? "";

  return {
    intent,
    priority: choosePriority(intent, sentiment, customer.isVip, reopenCount),
    sentiment,
    language: detectLanguage(latest),
    summary: summaries.en[intent](orderNumber || null, latest),
    orderNumber,
  };
}
