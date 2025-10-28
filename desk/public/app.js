const reviewer = "Maya Chen";

const views = [
  { key: "review", label: "Needs review" },
  { key: "escalated", label: "Escalated" },
  { key: "open", label: "Open" },
  { key: "ai", label: "Answered by AI" },
  { key: "all", label: "All tickets" },
];

const intentLabels = {
  order_status: "Order status",
  damaged_item: "Damaged item",
  return_refund: "Return / refund",
  cancel_or_change: "Cancel / change",
  product_question: "Product question",
  billing: "Billing",
  complaint: "Complaint",
  safety_or_legal: "Safety / legal",
  thanks: "Thanks",
  spam: "Spam",
  other: "Other",
};

const statusLabels = {
  new: "New",
  triaged: "Triaged",
  awaiting_review: "Needs review",
  escalated: "Escalated",
  answered: "Answered",
  resolved: "Resolved",
  closed: "Closed",
};

const actionLabels = {
  refund: "Refund",
  cancel_order: "Cancel order",
  replacement: "Send a replacement",
  address_change: "Change delivery address",
};

const eventLabels = {
  received: "Ticket received",
  customer_replied: "Customer replied",
  reopened: "Customer reopened the ticket",
  triaged: "Triaged by Claude",
  draft_ready: "Draft reply written",
  draft_approved: "Draft approved",
  draft_rejected: "Draft rejected",
  auto_replied: "Reply sent automatically",
  replied: "Reply sent",
  escalated: "Escalated",
  sla_warning: "SLA warning",
  refund_issued: "Refund issued",
  survey_sent: "Satisfaction survey sent",
  csat_received: "Satisfaction score received",
  note: "Internal note",
  resolved: "Resolved",
  closed: "Closed",
};

const state = { view: "review", tickets: [], selectedId: null, overview: null };

const euros = new Intl.NumberFormat("en-GB", { style: "currency", currency: "EUR" });
const dateTime = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const $ = (selector) => document.querySelector(selector);

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatDuration(minutes) {
  const absolute = Math.abs(Math.round(minutes));
  if (absolute < 60) {
    return `${absolute} min`;
  }
  const hours = Math.floor(absolute / 60);
  if (hours < 48) {
    return absolute % 60 ? `${hours} h ${absolute % 60} min` : `${hours} h`;
  }
  return `${Math.round(hours / 24)} days`;
}

function timeAgo(value) {
  const minutes = (Date.now() - new Date(value).getTime()) / 60000;
  return minutes < 1 ? "just now" : `${formatDuration(minutes)} ago`;
}

function slaBadge(ticket) {
  if (!ticket.waitingSince || !ticket.slaDueAt || ["resolved", "closed"].includes(ticket.status)) {
    return "";
  }
  const minutesLeft = (new Date(ticket.slaDueAt).getTime() - Date.now()) / 60000;
  if (minutesLeft < 0) {
    return `<span class="sla sla-breached">Overdue ${formatDuration(minutesLeft)}</span>`;
  }
  const tone = minutesLeft <= 30 ? "sla-risk" : "sla-ok";
  return `<span class="sla ${tone}">${formatDuration(minutesLeft)} left</span>`;
}

function chip(text, tone = "") {
  return text ? `<span class="chip ${tone}">${escapeHtml(text)}</span>` : "";
}

function priorityChip(priority) {
  return priority ? chip(priority, `priority-${priority}`) : "";
}

function sentimentChip(sentiment) {
  return sentiment && sentiment !== "neutral" ? chip(sentiment, `sentiment-${sentiment}`) : "";
}

function showToast(message, tone = "info") {
  const toast = $("#toast");
  toast.textContent = message;
  toast.className = `toast toast-${tone}`;
  toast.hidden = false;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    toast.hidden = true;
  }, 4000);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers ?? {}) },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.message ?? `Request failed (${response.status})`);
  }
  return payload;
}

function renderViews() {
  const counts = { review: state.overview?.awaitingReview, escalated: state.overview?.escalated };
  $("#views").innerHTML = views
    .map(
      (view) => `
        <button type="button" data-view="${view.key}" class="${view.key === state.view ? "active" : ""}">
          ${view.label}${counts[view.key] ? `<span class="count">${counts[view.key]}</span>` : ""}
        </button>`,
    )
    .join("");
}

function renderTicketList() {
  const list = $("#ticket-list");
  if (state.tickets.length === 0) {
    list.innerHTML = `<li class="list-empty">Nothing here. Claude and the team are on top of it.</li>`;
    return;
  }
  list.innerHTML = state.tickets
    .map(
      (ticket) => `
        <li>
          <a href="#ticket-${ticket.id}" class="ticket-row ${ticket.id === state.selectedId ? "selected" : ""}">
            <div class="row-top">
              <span class="customer">${escapeHtml(ticket.customer.name)}${ticket.customer.isVip ? ' <span class="vip">VIP</span>' : ""}</span>
              <span class="when">${timeAgo(ticket.updatedAt)}</span>
            </div>
            <div class="subject">${escapeHtml(ticket.subject)}</div>
            <div class="summary">${escapeHtml(ticket.summary ?? "Waiting for triage…")}</div>
            <div class="row-chips">
              ${chip(intentLabels[ticket.intent])}
              ${priorityChip(ticket.priority)}
              ${sentimentChip(ticket.sentiment)}
              ${ticket.handledBy === "ai" ? chip("AI reply", "ai") : ""}
              ${slaBadge(ticket)}
            </div>
          </a>
        </li>`,
    )
    .join("");
}

function renderConversation(ticket) {
  return ticket.messages
    .map(
      (message) => `
        <article class="message message-${message.direction}">
          <header>
            <strong>${escapeHtml(message.author)}</strong>
            <span>${message.direction === "internal" ? "Internal note · " : ""}${dateTime.format(new Date(message.createdAt))}</span>
          </header>
          <p>${escapeHtml(message.body)}</p>
        </article>`,
    )
    .join("");
}

function renderSources(sources) {
  if (!sources?.length) {
    return `<p class="muted small">No help center article was used.</p>`;
  }
  return `<ul class="sources">${sources
    .map((source) => `<li><span class="source-icon">§</span>${escapeHtml(source.title)}</li>`)
    .join("")}</ul>`;
}

function renderAction(action) {
  if (!action) {
    return "";
  }
  const amount = action.amount ? ` · ${euros.format(action.amount)}` : "";
  return `
    <div class="proposed-action">
      <span class="label">Proposed action</span>
      <strong>${actionLabels[action.type] ?? action.type} · ${escapeHtml(action.orderNumber)}${amount}</strong>
      ${action.details ? `<p class="small">${escapeHtml(action.details)}</p>` : ""}
    </div>`;
}

function confidenceMeter(confidence) {
  const percent = Math.round(confidence * 100);
  const tone = percent >= 85 ? "high" : percent >= 60 ? "medium" : "low";
  return `
    <div class="confidence confidence-${tone}">
      <span>Confidence</span>
      <div class="meter"><div style="width: ${percent}%"></div></div>
      <strong>${percent} %</strong>
    </div>`;
}

function renderDraft(ticket) {
  const draft = ticket.drafts[0];
  if (!draft) {
    return "";
  }
  const pending = draft.status === "pending";
  const header = pending
    ? `<h3>Claude's draft reply <span class="chip review">Waiting for your review</span></h3>`
    : `<h3>Claude's draft <span class="chip">${escapeHtml(draft.status)}${draft.reviewedBy ? ` by ${escapeHtml(draft.reviewedBy)}` : ""}</span></h3>`;

  const reasons = draft.routeReasons?.length
    ? `<div class="route-reasons"><span class="label">Why a human should check it</span><ul>${draft.routeReasons
        .map((reason) => `<li>${escapeHtml(reason)}</li>`)
        .join("")}</ul></div>`
    : "";

  const body = pending
    ? `<textarea id="draft-body" rows="12">${escapeHtml(draft.body)}</textarea>`
    : `<p class="draft-text">${escapeHtml(draft.finalBody ?? draft.body)}</p>`;

  const actions = pending
    ? `
      <div class="draft-actions">
        ${draft.proposedAction ? `<label class="apply"><input type="checkbox" id="apply-action" checked /> Also apply the proposed action</label>` : ""}
        <button type="button" class="button ghost" data-reject="${draft.id}">Reject and handle myself</button>
        <button type="button" class="button primary" data-approve="${draft.id}">Approve and send</button>
      </div>`
    : "";

  return `
    <section class="card draft ${pending ? "draft-pending" : ""}">
      ${header}
      ${confidenceMeter(draft.confidence)}
      ${reasons}
      ${renderAction(draft.proposedAction)}
      ${body}
      <div class="draft-sources"><span class="label">Grounded in</span>${renderSources(draft.sources)}</div>
      ${actions}
    </section>`;
}

function renderOrders(ticket) {
  if (!ticket.orders.length) {
    return `<p class="muted small">No orders for this customer.</p>`;
  }
  return ticket.orders
    .map(
      (order) => `
        <div class="order ${order.number === ticket.orderNumber ? "order-current" : ""}">
          <div class="order-top"><strong>${order.number}</strong>${chip(order.status)}</div>
          <div class="small">${order.items.map((item) => `${item.quantity} × ${escapeHtml(item.name)}`).join("<br>")}</div>
          <div class="small muted">${euros.format(order.total)} · ${dateTime.format(new Date(order.placedAt))}${order.carrier ? ` · ${escapeHtml(order.carrier)}` : ""}</div>
        </div>`,
    )
    .join("");
}

function renderTimeline(ticket) {
  return `<ol class="timeline">${ticket.events
    .map(
      (event) => `
        <li>
          <span class="dot"></span>
          <div>
            <strong>${eventLabels[event.kind] ?? event.kind}</strong>
            <span class="muted">${escapeHtml(event.actor)} · ${dateTime.format(new Date(event.createdAt))}</span>
            ${event.detail ? `<p class="small">${escapeHtml(event.detail)}</p>` : ""}
          </div>
        </li>`,
    )
    .join("")}</ol>`;
}

function renderDetail(ticket) {
  $("#detail").innerHTML = `
    <header class="detail-header">
      <div>
        <span class="ticket-ref">#${ticket.id} · ${ticket.channel === "email" ? "Email" : "Contact form"}</span>
        <h2>${escapeHtml(ticket.subject)}</h2>
        <div class="row-chips">
          ${chip(statusLabels[ticket.status], `status-${ticket.status}`)}
          ${chip(intentLabels[ticket.intent])}
          ${priorityChip(ticket.priority)}
          ${sentimentChip(ticket.sentiment)}
          ${ticket.language ? chip(ticket.language.toUpperCase()) : ""}
          ${slaBadge(ticket)}
        </div>
      </div>
      ${ticket.assignee ? `<div class="assignee">Assigned to <strong>${escapeHtml(ticket.assignee)}</strong></div>` : ""}
    </header>
    <div class="detail-grid">
      <div class="detail-main">
        ${ticket.summary ? `<section class="card ai-summary"><span class="label">Claude's summary</span><p>${escapeHtml(ticket.summary)}</p></section>` : ""}
        ${renderDraft(ticket)}
        <section class="card"><h3>Conversation</h3>${renderConversation(ticket)}</section>
      </div>
      <aside class="detail-side">
        <section class="card customer-card">
          <h3>${escapeHtml(ticket.customer.name)}${ticket.customer.isVip ? ' <span class="vip">VIP</span>' : ""}</h3>
          <p class="small muted">${escapeHtml(ticket.customer.email)}</p>
          ${ticket.csatScore ? `<p class="csat">Satisfaction: <strong>${ticket.csatScore}/5</strong>${ticket.csatComment ? ` · “${escapeHtml(ticket.csatComment)}”` : ""}</p>` : ""}
          <h4>Orders</h4>
          ${renderOrders(ticket)}
        </section>
        <section class="card"><h3>Activity</h3>${renderTimeline(ticket)}</section>
      </aside>
    </div>`;
}

async function loadTickets() {
  const [tickets, overview] = await Promise.all([api(`/api/tickets?view=${state.view}`), api("/api/reports/overview")]);
  state.tickets = tickets.tickets;
  state.overview = overview;
  renderViews();
  renderTicketList();
}

async function loadSelected() {
  if (!state.selectedId) {
    return;
  }
  const editing = document.activeElement?.id === "draft-body";
  if (editing) {
    return;
  }
  renderDetail(await api(`/api/tickets/${state.selectedId}`));
}

async function refresh() {
  try {
    await Promise.all([loadTickets(), loadSelected()]);
  } catch (error) {
    showToast(error.message, "error");
  }
}

function selectFromHash() {
  const match = location.hash.match(/^#ticket-(\d+)$/);
  state.selectedId = match ? Number(match[1]) : null;
  renderTicketList();
  loadSelected().catch((error) => showToast(error.message, "error"));
}

$("#views").addEventListener("click", (event) => {
  const button = event.target.closest("[data-view]");
  if (!button) {
    return;
  }
  state.view = button.dataset.view;
  loadTickets().catch((error) => showToast(error.message, "error"));
});

$("#detail").addEventListener("click", async (event) => {
  const approve = event.target.closest("[data-approve]");
  const reject = event.target.closest("[data-reject]");
  if (!approve && !reject) {
    return;
  }

  try {
    if (approve) {
      approve.disabled = true;
      await api(`/api/drafts/${approve.dataset.approve}/approve`, {
        method: "POST",
        body: JSON.stringify({
          reviewer,
          body: $("#draft-body").value,
          applyAction: $("#apply-action")?.checked ?? false,
        }),
      });
      showToast("Approved. The reply is on its way to the customer.", "success");
    } else {
      const reason = prompt("Why are you rejecting this draft?");
      if (!reason) {
        return;
      }
      await api(`/api/drafts/${reject.dataset.reject}/reject`, {
        method: "POST",
        body: JSON.stringify({ reviewer, reason }),
      });
      showToast("Draft rejected. The ticket is now assigned to you.", "info");
    }
    setTimeout(refresh, 1500);
  } catch (error) {
    showToast(error.message, "error");
    if (approve) {
      approve.disabled = false;
    }
  }
});

window.addEventListener("hashchange", selectFromHash);

function renderScenarios(scenarios) {
  $("#scenario-list").innerHTML = scenarios
    .map(
      (scenario) => `
        <li class="scenario">
          <div class="scenario-top">
            <strong>${escapeHtml(scenario.customer)}</strong>
            ${chip(scenario.followUp ? "Reply on thread" : scenario.channel === "web_form" ? "Contact form" : "Email")}
          </div>
          <div class="subject">${escapeHtml(scenario.subject)}</div>
          <p class="small muted">${escapeHtml(scenario.preview)}…</p>
          <div class="scenario-bottom">
            <span class="expected">${escapeHtml(scenario.expected)}</span>
            <button type="button" class="button" data-scenario="${scenario.key}">Send</button>
          </div>
        </li>`,
    )
    .join("");
}

async function setUpDemo() {
  const demo = await api("/api/demo").catch(() => ({ enabled: false }));
  if (!demo.enabled) {
    return;
  }
  renderScenarios(demo.scenarios);
  $("#open-demo").hidden = false;
  const links = [
    demo.mailboxUrl ? `<a href="${demo.mailboxUrl}" target="_blank" rel="noopener">Sent emails</a>` : "",
    demo.workflowsUrl ? `<a href="${demo.workflowsUrl}" target="_blank" rel="noopener">n8n workflows</a>` : "",
  ].join("");
  if (links) {
    $("#demo-links").innerHTML = links;
    $("#demo-links").hidden = false;
  }
}

$("#open-demo").addEventListener("click", () => {
  $("#demo-panel").hidden = false;
});

$("#close-demo").addEventListener("click", () => {
  $("#demo-panel").hidden = true;
});

$("#scenario-list").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-scenario]");
  if (!button) {
    return;
  }
  button.disabled = true;
  try {
    const result = await api(`/api/demo/scenarios/${button.dataset.scenario}`, { method: "POST" });
    showToast(`Message sent. Expected: ${result.expected}`, "success");
    state.view = "all";
    setTimeout(refresh, 4000);
    setTimeout(refresh, 12000);
  } catch (error) {
    showToast(error.message, "error");
  } finally {
    setTimeout(() => {
      button.disabled = false;
    }, 3000);
  }
});

$("#agent").innerHTML = `<span class="avatar">MC</span><div><strong>${reviewer}</strong><span>Support lead</span></div>`;

setUpDemo();

await refresh();
selectFromHash();
setInterval(refresh, 10000);
