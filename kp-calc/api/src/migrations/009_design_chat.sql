-- Дизайн-проект через чат: загруженные файлы проекта (PDF, картинки) и переписка с нейросетью.
create table design_files (
  id uuid primary key default gen_random_uuid(),
  design_id uuid not null references design_projects(id) on delete cascade,
  name text not null,
  mime text not null check (mime in ('application/pdf', 'image/png', 'image/jpeg', 'image/webp')),
  size int not null,
  storage text not null check (storage in ('db', 's3')),
  -- содержимое в базе, если S3 не подключён
  data bytea,
  created_by uuid references users(id),
  created_at timestamptz not null default now()
);
create index design_files_design_idx on design_files (design_id);

-- chat — [{ role: 'user' | 'assistant', text, at, by? }]; ai_status — 'idle' | 'thinking' | 'error'
alter table design_projects add column chat jsonb not null default '[]';
alter table design_projects add column ai_status text not null default 'idle';
alter table design_projects add column ai_error text;
alter table design_projects add column ai_started_at timestamptz;
