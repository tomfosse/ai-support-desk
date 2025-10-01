import { config } from "./config.js";
import { AutomationUnavailableError } from "./errors.js";

export async function startWorkflow(webhook: string, payload: Record<string, unknown>) {
  let response: Response;
  try {
    response = await fetch(`${config.automationWebhookUrl}/${webhook}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new AutomationUnavailableError(webhook, error);
  }
  if (!response.ok) {
    throw new AutomationUnavailableError(webhook, `HTTP ${response.status}`);
  }
}
