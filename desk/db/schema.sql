create extension if not exists pgcrypto;

create table customers (
  id serial primary key,
  email text not null unique,
  name text not null,
  language text not null default 'en',
  is_vip boolean not null default false,
  created_at timestamptz not null default now()
);

create table orders (
  id serial primary key,
  number text not null unique,
  customer_id integer not null references customers (id),
  status text not null check (status in ('processing', 'shipped', 'delivered', 'cancelled', 'returned')),
  items jsonb not null,
  total numeric(10, 2) not null,
  shipping_address text not null,
  carrier text,
  tracking_number text,
  tracking_events jsonb not null default '[]',
  estimated_delivery date,
  placed_at timestamptz not null,
  shipped_at timestamptz,
  delivered_at timestamptz
);

create index orders_customer_idx on orders (customer_id);

create table help_articles (
  id serial primary key,
  slug text not null unique,
  title text not null,
  category text not null,
  body text not null,
  search_vector tsvector generated always as (
    setweight(to_tsvector('english', title), 'A') || setweight(to_tsvector('english', body), 'B')
  ) stored
);

create index help_articles_search_idx on help_articles using gin (search_vector);

create table tickets (
  id serial primary key,
  customer_id integer not null references customers (id),
  channel text not null check (channel in ('email', 'web_form')),
  subject text not null,
  status text not null default 'new'
    check (status in ('new', 'triaged', 'awaiting_review', 'escalated', 'answered', 'resolved', 'closed')),
  intent text,
  priority text check (priority in ('urgent', 'high', 'normal', 'low')),
  sentiment text check (sentiment in ('negative', 'neutral', 'positive')),
  language text,
  summary text,
  order_number text,
  handled_by text check (handled_by in ('ai', 'agent')),
  assignee text,
  waiting_since timestamptz,
  sla_due_at timestamptz,
  first_response_at timestamptz,
  escalated_at timestamptz,
  resolved_at timestamptz,
  survey_token uuid not null default gen_random_uuid() unique,
  survey_sent_at timestamptz,
  csat_score smallint check (csat_score between 1 and 5),
  csat_comment text,
  reopen_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tickets_status_idx on tickets (status);
create index tickets_customer_idx on tickets (customer_id);
create index tickets_sla_idx on tickets (sla_due_at) where waiting_since is not null;

create table messages (
  id serial primary key,
  ticket_id integer not null references tickets (id) on delete cascade,
  direction text not null check (direction in ('inbound', 'outbound', 'internal')),
  author text not null,
  body text not null,
  email_message_id text unique,
  created_at timestamptz not null default now()
);

create index messages_ticket_idx on messages (ticket_id, created_at);

create table drafts (
  id serial primary key,
  ticket_id integer not null references tickets (id) on delete cascade,
  body text not null,
  confidence numeric(3, 2) not null check (confidence between 0 and 1),
  sources jsonb not null default '[]',
  proposed_action jsonb,
  risk_flags text[] not null default '{}',
  route text not null check (route in ('auto_send', 'review')),
  route_reasons text[] not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'sent')),
  final_body text,
  apply_action boolean not null default false,
  reviewed_by text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create index drafts_ticket_idx on drafts (ticket_id);

create table refunds (
  id serial primary key,
  order_id integer not null references orders (id),
  ticket_id integer references tickets (id),
  amount numeric(10, 2) not null check (amount > 0),
  reason text not null,
  approved_by text not null,
  created_at timestamptz not null default now()
);

create table ticket_events (
  id serial primary key,
  ticket_id integer not null references tickets (id) on delete cascade,
  kind text not null,
  actor text not null,
  detail text,
  created_at timestamptz not null default now()
);

create index ticket_events_ticket_idx on ticket_events (ticket_id, created_at);

alter sequence tickets_id_seq restart with 1042;
