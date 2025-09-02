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
    setweight(to_tsvector('simple', title), 'A') || setweight(to_tsvector('english', body), 'B')
  ) stored
);

create index help_articles_search_idx on help_articles using gin (search_vector);
