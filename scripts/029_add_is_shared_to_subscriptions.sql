-- Migration 029: Add is_shared flag to subscriptions
-- Shared subscriptions bypass the "mine only" scope filter and appear for all users.

alter table public.subscriptions
  add column if not exists is_shared boolean not null default false;

comment on column public.subscriptions.is_shared is
  'When true this subscription is shared among multiple users and appears in all data-scope views';
