<div align="center">

# AI Support Desk

**Every customer email answered in under a minute, and nothing risky sent without a human.**

The AI customer support desk for an online store: n8n orchestrates the flow, Claude triages and drafts every reply from real orders and policies, and rules the business controls decide what goes out on its own.

[![n8n](https://img.shields.io/badge/n8n-1.110-ea4b71?style=flat-square&logo=n8n&logoColor=white)](https://n8n.io) [![Claude](https://img.shields.io/badge/Claude-Sonnet%204.5-d97757?style=flat-square&logo=anthropic&logoColor=white)](https://www.anthropic.com/claude) [![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org) [![Express](https://img.shields.io/badge/Express-5-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com) [![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169e1?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org) [![Docker](https://img.shields.io/badge/Docker-Compose-2496ed?style=flat-square&logo=docker&logoColor=white)](https://docs.docker.com/compose/)

[**Try the demo**](https://ai-support.freelance.tomfosse.com) · [Workflows](#the-n8n-workflows) · [Guardrails](#guardrails-when-claude-may-answer-alone) · [Features](#features) · [Installation](#installation) · [API](#api)

<br />

<img src="docs/screenshots/n8n-triage.png" alt="n8n workflow: Claude triage, routing by intent, Claude agent with its tools and the guardrails" width="100%" />

</div>

<br />

## At a glance

A support team spends most of its day on the same questions: where is my order, how do I return this, can I get my invoice. Each one means opening the order system, the carrier tracking page and the return policy before typing an answer, while the angry VIP and the safety complaint wait in the same inbox as everyone else.

AI Support Desk turns every email and contact form message into a ticket, lets Claude read it, check the order and the help center, and write the reply. Simple, safe questions are answered on their own; anything involving money, an upset customer or a VIP waits for one click from an agent.

- **Answers grounded in real data**: Claude calls tools to read the order, the tracking, the refund eligibility and the help center before writing, and every draft lists its sources.
- **The model writes, the rules decide**: deterministic guardrails choose between auto-send and human review, and the reason is written on the ticket.
- **Nothing falls through the cracks**: safety and legal issues go straight to the team lead, SLAs are watched every 5 minutes, and a bad satisfaction score triggers an analysis and a follow-up.
- **A demo you can play with**: send a message as one of eleven customers and watch it go through n8n, the console and the outbox, with no API key needed.

## The n8n workflows

Eight workflows run the desk. The heart of it is **2 · Triage and draft** (above): Claude classifies the message, a router sends it down the right path, then a Claude agent drafts the reply with real tools before the guardrails decide whether it can go out on its own.

The agent never guesses: it calls `get_order`, `list_customer_orders`, `check_refund_eligibility` and `search_help_center`, returns a structured draft, and the guardrails choose between sending it and asking the team.

<img src="docs/screenshots/n8n-agent.png" alt="Claude agent with its four tools, the structured output parser and the guardrails" width="100%" />

**3 · Send reply** runs for drafts the guardrails let through and for drafts approved in the console. An approved refund is executed first, then the email goes out and the ticket is updated.

<img src="docs/screenshots/n8n-send-reply.png" alt="Send reply workflow: refund, email to the customer, reply recorded on the ticket" width="100%" />

| Workflow                       | Trigger                           | What it does                                                                  |
| ------------------------------ | --------------------------------- | ----------------------------------------------------------------------------- |
| **0 · Alert on failure**       | Any workflow error                | Emails the ops address with the failing node                                  |
| **1 · Intake**                 | IMAP inbox, contact form webhook  | Strips quoted text, creates or threads the ticket, ignores duplicates         |
| **2 · Triage and draft**       | Called by intake                  | Claude triage, routing, Claude agent with 4 tools, guardrails, review request |
| **3 · Send reply**             | Auto-send or approval in the desk | Executes the approved refund, emails the customer, records the reply          |
| **4 · SLA watchdog**           | Every 5 minutes                   | Warns before a first-response SLA is missed, escalates breaches               |
| **5 · Satisfaction survey**    | Every 15 minutes                  | Sends the 1 to 5 survey after a ticket is answered                            |
| **6 · Win back unhappy customers** | Score of 1 or 2               | Claude analyses the ticket, internal note, escalation to the team lead        |
| **7 · Daily insights**         | 8:30 on weekdays                  | Claude writes the morning briefing for the team lead                          |

## Guardrails: when Claude may answer alone

A draft is sent automatically only if every rule below passes. Otherwise it waits for review, and the console shows which rules stopped it.

| Rule            | Condition to auto-send                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------------------- |
| **Confidence**  | At least `AUTO_SEND_MIN_CONFIDENCE` (0.85)                                                              |
| **Intent**      | In `AUTO_SEND_INTENTS`: order status, product question, billing                                         |
| **Actions**     | None proposed: refunds, cancellations and address changes always need a human                           |
| **Customer**    | Not upset, not a VIP, ticket never reopened                                                             |
| **Sources**     | At least one order or help center article cited                                                         |
| **Risk flags**  | None raised by Claude: threat to leave, identity mismatch, legal, promise outside policy, missing photo |

Refund amounts are checked twice: by the agent's `check_refund_eligibility` tool (return window, damage report window, delivery status) and by the desk API, which refuses a refund above what is still refundable on the order. The guardrails live in the *Apply the guardrails* node of [`n8n/workflows/2-triage-and-draft.json`](n8n/workflows/2-triage-and-draft.json), and every threshold comes from the environment.

## Ticket lifecycle

```mermaid
stateDiagram-v2
    direction LR
    [*] --> new: email or contact form
    new --> triaged: Claude triage
    triaged --> answered: auto-sent
    triaged --> awaiting_review: guardrails hold the draft
    awaiting_review --> answered: agent approves
    awaiting_review --> triaged: agent rejects
    triaged --> escalated: safety or legal
    triaged --> resolved: thank-you note
    triaged --> closed: spam
    answered --> new: customer writes again
    answered --> resolved
```

A customer who writes again on an answered ticket reopens it, and a reopened ticket is never auto-sent. Every status change, draft, refund and escalation is recorded in the ticket timeline with its author: the customer, Claude, a rule or an agent.

## Features

### Agent console

The console lists tickets by what needs attention: drafts waiting for review, escalations, open tickets and those answered by the AI. Each ticket shows Claude's summary, the draft and its confidence, **why a human should check it**, the proposed action and the customer's orders, with the time left before the SLA is missed.

<img src="docs/screenshots/desk-review.png" alt="Agent console: Claude's draft for a late VIP delivery, waiting for review" width="100%" />

The agent edits the draft if needed and clicks *Approve and send*: n8n executes the refund, emails the customer and closes the loop in the timeline. Safety issues never get an automatic answer and go straight to the team lead.

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/screenshots/desk-approved.png" alt="Approved refund for a broken lamp with the full timeline" /><br /><sub>Refund approved, email sent, timeline complete</sub></td>
    <td width="50%" align="center"><img src="docs/screenshots/desk-escalated.png" alt="Bookcase safety complaint escalated to the team lead" /><br /><sub>Safety complaint escalated, no AI reply</sub></td>
  </tr>
</table>

### Replies in the customer's language

Claude answers in the language the customer wrote in, with the order details, the tracking and the policy that applies. A tracking question goes out on its own in seconds; a refund is sent once an agent has approved it.

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/screenshots/email-auto-reply.png" alt="Automatic reply with the tracking of the order" /><br /><sub>Sent automatically</sub></td>
    <td width="50%" align="center"><img src="docs/screenshots/email-approved-reply.png" alt="Refund reply in French, approved by an agent" /><br /><sub>Refund approved by an agent, in French</sub></td>
  </tr>
</table>

### Satisfaction and win-back

After each answer, the customer receives a 1 to 5 survey. A score of 1 or 2 starts workflow 6: Claude reads the conversation, explains what went wrong and how to make it right, adds an internal note and alerts the team lead.

<table>
  <tr>
    <td width="42%" align="center"><img src="docs/screenshots/survey.png" alt="Satisfaction survey with a score of 2 and a comment" /><br /><sub>Satisfaction survey</sub></td>
    <td width="58%" align="center"><img src="docs/screenshots/email-low-csat.png" alt="Alert to the team lead with Claude's analysis of a low score" /><br /><sub>Claude's analysis sent to the team lead</sub></td>
  </tr>
</table>

### Morning briefing

Every weekday at 8:30, Claude turns the desk's numbers into a short briefing: volume, share answered by the AI, first reply time, SLA breaches, the riskiest tickets and the help center articles that are missing because no answer could be grounded.

<p align="center"><img src="docs/screenshots/email-briefing.png" alt="Morning briefing written by Claude with key figures and tickets by intent" width="70%" /></p>

### Play a customer

The public demo comes with eleven ready-made customers, each showing a different path: a tracking question answered on its own, a broken lamp refund, a late sofa for an angry VIP, a return outside the 30 days, someone asking about another person's order, a bookcase that tipped over, SEO spam.

<img src="docs/screenshots/demo-panel.png" alt="Play a customer panel with the demo scenarios" width="100%" />

## Claude API or demo mode

With `ANTHROPIC_API_KEY` set, n8n calls the real Claude API (`CLAUDE_MODEL`, Claude Sonnet 4.5 by default).

Without a key, the bootstrap points the same n8n Anthropic credential at [`tools/claude-simulator`](tools/claude-simulator), which implements the Messages API: structured triage, tool calls and the final structured answer. The workflows, the tools and the guardrails are exactly the same; only the text generation is scripted, in English and French. This is what the public demo uses.

- The n8n editor of the demo is open in read-only mode: every workflow and every execution can be inspected.
- Outgoing emails land in Mailpit, linked from the console as *Sent emails*.
- The demo is rebuilt from scratch every night by [`scripts/reset-demo.sh`](scripts/reset-demo.sh), which replays every scenario.

## Architecture

```mermaid
flowchart LR
    mailin["GreenMail<br/>support@ inbox"] -->|IMAP| n8n["n8n<br/>8 workflows"]
    form["Contact form"] -->|webhook| n8n
    n8n -->|REST| desk["Support desk<br/>Express + TypeScript"]
    desk -->|webhooks| n8n
    desk --> pg[("PostgreSQL 16<br/>tickets, orders, drafts,<br/>help center search")]
    n8n -->|SMTP| mailout["Mailpit<br/>outgoing emails"]
    n8n -->|Messages API| claude["Claude API"]
    n8n -.->|same API, no key| sim["Claude simulator"]
```

The desk owns the data and the rules that must never be bypassed (refund limits, status transitions, SLA computation); n8n owns the flow and every call to Claude. They talk over a small REST API in one direction and webhooks in the other, so each workflow can be read, changed and replayed on its own.

| Layer       | Choice                                                                                                    |
| ----------- | --------------------------------------------------------------------------------------------------------- |
| Automation  | n8n 1.110 with the LangChain nodes: Anthropic chat model, LLM chain, tools agent, structured output parser |
| AI          | Claude Sonnet 4.5 through the Anthropic Messages API, or the bundled simulator                             |
| Desk API    | Node.js 22, Express 5, TypeScript, zod validation and a typed error handler                               |
| Data        | PostgreSQL 16 with full-text search for the help center                                                   |
| Console     | HTML and JavaScript without a framework, refreshed every 10 seconds                                        |
| Email       | GreenMail (IMAP inbox) and Mailpit (SMTP outbox) for local and demo use                                   |
| Deployment  | Docker Compose behind nginx, with a demo override for sub paths                                           |

## Installation

Docker with Compose is all you need.

```bash
git clone https://github.com/tomfosse/ai-support-desk.git
cd ai-support-desk
cp .env.example .env
docker compose --profile demo up -d --build
```

The first start creates the database and imports and activates the workflows in n8n. On the first visit, n8n asks you to create its owner account; `scripts/reset-demo.sh` creates it from `N8N_OWNER_EMAIL` and `N8N_OWNER_PASSWORD` instead.

| Service                   | What it is                                    | Local URL             |
| ------------------------- | --------------------------------------------- | --------------------- |
| Agent console             | Tickets, drafts, review and timeline          | http://localhost:3000 |
| n8n                       | The eight workflows and their executions      | http://localhost:5678 |
| Mailpit                   | Every email sent to customers and to the team | http://localhost:8025 |

Send some demo customers:

```bash
docker compose exec customers node src/send.js where-is-my-order broken-lamp late-sofa-vip
```

`docker compose down` stops the stack and keeps the data; add `-v` to start again from an empty database.

## Configuration

The variables go in `.env`. Only the secrets are required; everything else has a sensible default.

| Variable                                | Default                                   | Purpose                                     |
| --------------------------------------- | ----------------------------------------- | ------------------------------------------- |
| `ANTHROPIC_API_KEY`                     |                                           | Real Claude API key, empty means demo mode  |
| `CLAUDE_MODEL`                          | `claude-sonnet-4-5-20250929`              | Model used by every Claude node             |
| `POSTGRES_PASSWORD`, `N8N_ENCRYPTION_KEY` |                                         | Database password and n8n credential key    |
| `AUTO_SEND_ENABLED`                     | `true`                                    | Master switch for automatic replies         |
| `AUTO_SEND_MIN_CONFIDENCE`              | `0.85`                                    | Minimum confidence to send without review   |
| `AUTO_SEND_INTENTS`                     | `order_status,product_question,billing`   | Intents that may be sent automatically      |
| `SLA_URGENT_HOURS` … `SLA_LOW_HOURS`    | `1`, `4`, `12`, `24`                      | First-response target by priority           |
| `SLA_WARNING_MINUTES`                   | `30`                                      | Warn this long before a breach              |
| `CSAT_DELAY_MINUTES`                    | `1440`                                    | Delay before the satisfaction survey        |
| `TEAM_LEAD_NAME`, `TEAM_LEAD_EMAIL`     | Maya Chen                                 | Who receives escalations and briefings      |
| `SUPPORT_SENDER`, `SUPPORT_TEAM_EMAIL`, `OPS_EMAIL` |                               | Sender of replies, review requests, failure alerts |
| `PUBLIC_URL`                            | `http://localhost:3000`                   | Address used in emails and survey links     |
| `DESK_PORT`, `N8N_PORT`, `MAILPIT_PORT` | `3000`, `5678`, `8025`                    | Ports published on the host                 |

For a public deployment, `docker-compose.demo.yml` serves n8n under `/n8n/` and Mailpit under `/mail/` behind a reverse proxy.

## API

The desk API is what n8n calls; the console uses the same routes.

| Route                                                                  | Purpose                                              |
| ---------------------------------------------------------------------- | ---------------------------------------------------- |
| `POST /api/tickets/inbound`                                            | Create or thread a ticket from an email or a form    |
| `GET /api/tickets`, `GET /api/tickets/:id`                             | Ticket list by view, ticket with messages and events |
| `POST /api/tickets/:id/triage`                                         | Save Claude's triage and compute the SLA             |
| `POST /api/tickets/:id/drafts`                                         | Save a draft with its route, sources and flags       |
| `POST /api/drafts/:id/approve`, `/reject`, `/sent`                     | Review decisions and delivery                        |
| `POST /api/tickets/:id/replies`, `/escalate`, `/notes`, `/events`      | Replies, escalation, internal notes, timeline        |
| `PATCH /api/tickets/:id/status`                                        | Resolve or close a ticket                            |
| `GET /api/tickets/sla-risks`                                           | Tickets close to or past their SLA                   |
| `GET /api/orders/:number`, `/by-customer/:email`, `/:number/refund-eligibility` | Agent tools: orders and refund rules        |
| `GET /api/help-center/search`                                          | Agent tool: help center full-text search             |
| `POST /api/refunds`                                                    | Refund, capped at what is still refundable           |
| `GET /api/surveys/due`, `GET` and `POST /api/surveys/:token`           | Surveys to send, survey page answers                 |
| `GET /api/reports/overview`, `/period`                                 | Figures for the console and the briefing             |
| `GET /api/demo`, `POST /api/demo/scenarios/:key`                       | Demo customers                                       |
| `GET /health`                                                          | Service health                                       |

## Project structure

```
desk/
  src/              Express API: tickets, drafts, orders, refunds, help center, surveys, reports, demo
  db/               PostgreSQL schema and demo seed (customers, orders, help center)
  public/           agent console and survey page
n8n/
  workflows/        the eight workflows, imported on start
  credentials/      local mail credentials
  bootstrap.sh      imports, activates and links the Claude credential
tools/
  claude-simulator/ Anthropic Messages API stand-in for the keyless demo
  customer-simulator/ demo customers: emails and contact forms
scripts/            nightly demo reset
docs/screenshots/   screenshots used in this README
```

The screenshots in this README come from the public demo and show fictional customers and orders.
