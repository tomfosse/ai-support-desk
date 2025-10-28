import { createServer } from "node:http";
import { play } from "./send.js";
import { followUps, scenarios } from "./scenarios.js";

const port = Number(process.env.PORT ?? 4020);
const cooldownMs = Number(process.env.SCENARIO_COOLDOWN_MS ?? 20_000);
const lastPlayed = new Map();

const catalogue = [...scenarios, ...followUps].map((scenario) => ({
  key: scenario.key,
  customer: scenario.from.name,
  channel: scenario.channel ?? "email",
  subject: scenario.subject ?? "Reply on the same thread",
  preview: scenario.body.replace(/\s+/g, " ").slice(0, 140),
  expected: scenario.expected,
  followUp: followUps.includes(scenario),
}));

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
}

const server = createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/scenarios") {
    send(res, 200, { scenarios: catalogue });
    return;
  }

  const match = req.method === "POST" && req.url.match(/^\/scenarios\/([a-z-]+)$/);
  if (!match) {
    send(res, 404, { error: "not_found" });
    return;
  }

  const scenario = [...scenarios, ...followUps].find((candidate) => candidate.key === match[1]);
  if (!scenario) {
    send(res, 404, { error: "unknown_scenario" });
    return;
  }

  const waitMs = (lastPlayed.get(scenario.key) ?? 0) + cooldownMs - Date.now();
  if (waitMs > 0) {
    send(res, 429, { error: "too_soon", message: `This customer just wrote. Try again in ${Math.ceil(waitMs / 1000)} s.` });
    return;
  }

  try {
    await play(scenario);
    lastPlayed.set(scenario.key, Date.now());
    send(res, 202, { ok: true, expected: scenario.expected });
  } catch (error) {
    send(res, 409, { error: "not_possible", message: error.message });
  }
});

server.listen(port, () => {
  console.log(`Customer simulator listening on port ${port}`);
});
