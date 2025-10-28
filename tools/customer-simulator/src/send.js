import nodemailer from "nodemailer";
import { followUps, scenarios } from "./scenarios.js";

const supportAddress = process.env.SUPPORT_ADDRESS ?? "support@oakline.example";
const contactFormUrl = process.env.CONTACT_FORM_URL ?? "http://localhost:5678/webhook/contact-form";
const mailpitUrl = process.env.MAILPIT_URL ?? "http://mailpit:8025";
const pause = Number(process.env.PAUSE_BETWEEN_MESSAGES_MS ?? 3000);

const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST ?? "localhost",
  port: Number(process.env.SMTP_PORT ?? 3025),
  secure: false,
  ignoreTLS: true,
});

async function sendEmail(scenario) {
  await transport.sendMail({
    from: `"${scenario.from.name}" <${scenario.from.email}>`,
    to: supportAddress,
    subject: scenario.subject,
    text: scenario.body,
  });
}

async function submitContactForm(scenario) {
  const response = await fetch(contactFormUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: scenario.from.name,
      email: scenario.from.email,
      orderNumber: scenario.orderNumber,
      topic: scenario.subject,
      message: scenario.body,
    }),
  });
  if (!response.ok) {
    throw new Error(`Contact form answered ${response.status}`);
  }
  const { ticket } = await response.json();
  return ticket;
}

async function findLastReply(customerEmail) {
  const response = await fetch(`${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:${customerEmail}`)}&limit=1`);
  const { messages } = await response.json();
  if (!messages?.length) {
    throw new Error(`No reply has been sent to ${customerEmail} yet`);
  }
  return messages[0];
}

async function replyToSupport(followUp) {
  const lastReply = await findLastReply(followUp.from.email);
  await transport.sendMail({
    from: `"${followUp.from.name}" <${followUp.from.email}>`,
    to: supportAddress,
    subject: lastReply.Subject.startsWith("Re:") ? lastReply.Subject : `Re: ${lastReply.Subject}`,
    inReplyTo: `<${lastReply.MessageID}>`,
    references: `<${lastReply.MessageID}>`,
    text: followUp.body,
  });
}

function pick(keys) {
  const everything = [...scenarios, ...followUps];
  if (keys.length === 0) {
    return scenarios;
  }
  const unknown = keys.filter((key) => !everything.some((scenario) => scenario.key === key));
  if (unknown.length > 0) {
    const help = everything.map((scenario) => `  ${scenario.key.padEnd(22)} ${scenario.expected}`).join("\n");
    throw new Error(`Unknown scenario: ${unknown.join(", ")}\n\nAvailable scenarios:\n${help}`);
  }
  return everything.filter((scenario) => keys.includes(scenario.key));
}

export async function play(scenario) {
  if (followUps.includes(scenario)) {
    await replyToSupport(scenario);
  } else if (scenario.channel === "web_form") {
    await submitContactForm(scenario);
  } else {
    await sendEmail(scenario);
  }
}

if (process.argv[1]?.endsWith("send.js")) {
  for (const [index, scenario] of pick(process.argv.slice(2)).entries()) {
    if (index > 0) {
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
    await play(scenario);
    console.log(`sent  ${scenario.key.padEnd(22)} ${scenario.expected}`);
  }
}
