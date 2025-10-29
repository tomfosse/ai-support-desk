# AI Support Desk

An AI customer support desk for **Oakline**, an online furniture store. Every email and contact form message is triaged by **Claude**, answered with a draft grounded in real orders and the help center, and checked by **rules the business controls**: simple questions are answered in seconds, anything involving money, an angry customer or a VIP waits for a human click. **n8n** orchestrates the whole flow.

**Live demo:** [ai-support.freelance.tomfosse.com](https://ai-support.freelance.tomfosse.com). Click **Play a customer** to send a real message to the support inbox and watch it go through the pipeline.

## Why it matters

A support team spends most of its day on the same questions: *where is my order*, *how do I return this*, *can I get my invoice*. Each one means opening the order system, the carrier tracking page and the return policy before typing an answer.

This project automates that work without handing the keys to the model:

| Without | With the AI support desk |
| --- | --- |
| Every message waits in a shared inbox | Every message becomes a ticket, classified and prioritised in seconds |
| Agents look up orders and policies by hand | Claude reads the order, the tracking and the help center before drafting |
| Simple questions wait hours for a reply | Simple, safe questions are answered automatically in under a minute |
| Refunds depend on who answers | Refunds are proposed with the policy that justifies them, a human approves |
| Angry or urgent messages get lost | Safety, legal and VIP issues go straight to the team lead |
| Nobody knows why customers are unhappy | A low satisfaction score triggers an analysis and a follow-up |

**The model writes, the rules decide.** Claude never sends a refund or an email on its own judgement: deterministic guardrails choose between auto-send and human review, and every decision is written in the ticket timeline.

## What happens to a message

```mermaid
flowchart LR
    A[Email to support@] --> C
    B[Contact form] --> C
    C[1 · Intake<br/>ticket created or threaded] --> D[2 · Claude triage<br/>intent, priority, sentiment, summary]
    D -->|spam| X[Closed]
    D -->|thank you| Y[Resolved]
    D -->|safety or legal| Z[Escalated to the team lead]
    D -->|everything else| E[Claude agent drafts a reply<br/>with tools: orders, refunds, help center]
    E --> F{Guardrails}
    F -->|safe and confident| G[3 · Sent automatically]
    F -->|money, VIP, upset, low confidence| H[Waits for review in the desk]
    H -->|agent approves| G
    G --> I[5 · Satisfaction survey]
    I -->|1 or 2 out of 5| J[6 · Claude explains what went wrong<br/>team lead follows up]
```

Around it, two more workflows watch the team: **4 · SLA watchdog** (every 5 minutes, tickets about to miss their first-response target are flagged, breached ones escalated) and **7 · Daily insights** (a morning briefing written by Claude from the desk's numbers).

## Guardrails

A draft is sent automatically only if **all** of these are true. Otherwise it waits for review, with the reasons listed on the ticket.

- Auto-send is enabled and the confidence is at least `AUTO_SEND_MIN_CONFIDENCE` (0.85)
- The intent is in `AUTO_SEND_INTENTS` (order status, product question, billing)
- No action is proposed: refunds, cancellations and address changes always need a human
- The customer is not upset, not a VIP, and the ticket has not been reopened
- The draft cites at least one source (an order or a help center article)
- Claude raised no risk flag (threat to leave, identity mismatch, legal...)

Refund amounts are checked twice: by the agent's `check_refund_eligibility` tool (return window, damage report window, delivery status) and by the desk API, which refuses a refund above what is still refundable on the order.

## Architecture

```mermaid
flowchart TB
    subgraph Docker Compose
        desk[Support desk<br/>Express + TypeScript<br/>API and agent console]
        pg[(PostgreSQL<br/>tickets, orders, drafts,<br/>help center full-text search)]
        n8n[n8n<br/>8 workflows]
        mailin[GreenMail<br/>support@ inbox]
        mailout[Mailpit<br/>outgoing emails]
        sim[Claude simulator<br/>demo mode only]
    end
    claude[Claude API]
    desk --- pg
    n8n -->|REST| desk
    desk -->|webhooks| n8n
    mailin -->|IMAP| n8n
    n8n -->|SMTP| mailout
    n8n -->|Anthropic Messages API| claude
    n8n -.->|same API, no key| sim
```

- **desk/**: the support desk API and the agent console (`/api/tickets`, `/api/orders`, `/api/help-center`, `/api/drafts`, `/api/refunds`, `/api/surveys`, `/api/reports`), with zod validation and a typed error handler.
- **n8n/**: the workflows, the mail credentials and a bootstrap script that imports and activates everything on start.
- **tools/claude-simulator/**: a stand-in for the Anthropic Messages API so the demo runs without a key (see below).
- **tools/customer-simulator/**: sends the demo customers' emails and contact forms.

## Run it locally

Requirements: Docker with Compose.

```bash
cp .env.example .env
docker compose --profile demo up -d --build
```

| Service | URL |
| --- | --- |
| Agent console | http://localhost:3000 |
| n8n | http://localhost:5678 |
| Outgoing emails (Mailpit) | http://localhost:8025 |

Send the demo customers:

```bash
docker compose exec customers node src/send.js where-is-my-order broken-lamp late-sofa-vip
```

`scripts/reset-demo.sh` rebuilds the public demo from scratch and replays every scenario (it runs every night on the demo server).

## Claude API or demo mode

With `ANTHROPIC_API_KEY` set, n8n calls the real Claude API (`CLAUDE_MODEL`, Claude Sonnet 4.5 by default).

Without a key, the bootstrap points the same n8n Anthropic credential at `tools/claude-simulator`, which implements the Messages API: structured triage, tool calls (`get_order`, `check_refund_eligibility`, `search_help_center`, `list_customer_orders`) and the final structured answer. The workflows, the tools and the guardrails are exactly the same; only the text generation is scripted, in English and French. This is what the public demo uses.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | empty | Real Claude API key; empty means demo mode |
| `CLAUDE_MODEL` | `claude-sonnet-4-5-20250929` | Model used by every Claude node |
| `AUTO_SEND_ENABLED` | `true` | Master switch for automatic replies |
| `AUTO_SEND_MIN_CONFIDENCE` | `0.85` | Minimum confidence to send without review |
| `AUTO_SEND_INTENTS` | `order_status,product_question,billing` | Intents that may be sent automatically |
| `SLA_URGENT_HOURS` ... `SLA_LOW_HOURS` | `1 / 4 / 12 / 24` | First-response target by priority |
| `SLA_WARNING_MINUTES` | `30` | Warn this long before a breach |
| `CSAT_DELAY_MINUTES` | `1440` | Delay before the satisfaction survey |
| `TEAM_LEAD_NAME`, `TEAM_LEAD_EMAIL` | Maya Chen | Who receives escalations and briefings |

## Tech stack

Node.js 22 · TypeScript · Express 5 · zod · PostgreSQL 16 (full-text search) · n8n 1.110 with LangChain nodes (Anthropic chat model, LLM chain, tools agent, structured output parser) · Claude Sonnet 4.5 · Docker Compose · nginx
