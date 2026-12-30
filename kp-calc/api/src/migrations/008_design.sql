-- Дизайн-проект: индивидуальные объекты по заявке и дизайн-проекту (методика — docs/design-project/method.md).
-- Справочник ставок себестоимости (₽ за м², м.п., шт): правят владелец и руководитель; менеджер видит названия без цен.
create table design_rates (
  key text primary key,
  name text not null,
  unit text not null,
  cost double precision not null,
  budget_cost double precision,
  budget_name text,
  confirmed boolean not null default false,
  note text not null default '',
  sort int not null default 0
);

-- Проекты у клиента: разделы → позиции → состав (input — DesignInput движка), итог для реестра.
create table design_projects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id),
  title text not null,
  input jsonb not null,
  total double precision not null default 0,
  rev int not null default 1,
  created_by uuid references users(id),
  updated_by uuid references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index design_projects_client_idx on design_projects (client_id);

-- КП из дизайн-проекта — в общей таблице kps (снимок с kind = 'design'), ссылка на проект для новой версии.
alter table kps add column design_id uuid references design_projects(id);
