function readEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set`);
  }
  return value;
}

function readHours(name: string, fallback: number): number {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number of hours`);
  }
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: readEnv("DATABASE_URL"),
  automationWebhookUrl: readEnv("AUTOMATION_WEBHOOK_URL").replace(/\/$/, ""),
  firstResponseHours: {
    urgent: readHours("SLA_URGENT_HOURS", 1),
    high: readHours("SLA_HIGH_HOURS", 4),
    normal: readHours("SLA_NORMAL_HOURS", 12),
    low: readHours("SLA_LOW_HOURS", 24),
  },
  demo: {
    customersUrl: process.env.DEMO_CUSTOMERS_URL?.replace(/\/$/, "") ?? null,
    mailboxUrl: process.env.DEMO_MAILBOX_URL ?? null,
    workflowsUrl: process.env.DEMO_WORKFLOWS_URL ?? null,
  },
  returnWindowDays: 30,
  damageReportWindowDays: 14,
};
