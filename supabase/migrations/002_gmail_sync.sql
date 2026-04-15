alter table user_integrations
  add column if not exists gmail_last_synced_at timestamptz;
