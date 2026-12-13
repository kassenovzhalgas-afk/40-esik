-- 40 есік — схема базы.
-- Порядок применения (Supabase → SQL Editor): schema.sql, dict.sql, api.sql.
-- Таблицы закрыты: RLS включён, политик нет, права у anon/authenticated отозваны.
-- Читать и писать можно только через функции из api.sql.

create schema if not exists private;

-- Справочник: сферы, профессии, учебные заведения, вилки дохода и т. д.
-- Генерируется из app/lists.js скриптом tools/gen-dict.mjs, чтобы база принимала
-- только значения из списков и в карточку нельзя было вписать телефон или имя.
create table if not exists private.dict (
  kind   text not null,
  code   text not null,
  parent text,
  primary key (kind, code)
);

create table if not exists public.classes (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique,                 -- код класса для учеников, 6 символов
  school       text not null,                        -- как написал учитель
  school_key   text not null,                        -- нормализованное имя школы для пула школы
  grade        int  not null check (grade between 5 and 12),
  letter       text not null default '' check (length(letter) <= 3),
  lang         text not null default 'ru' check (lang in ('kz', 'ru')),
  students     int  not null default 0 check (students between 0 and 60),
  teacher_hash text not null unique,                 -- sha256 секретной ссылки учителя
  parent_hash  text not null unique,                 -- sha256 ссылки для родительского чата
  psych_hash   text not null unique,                 -- sha256 ссылки школьного психолога
  metric_final jsonb,                                -- снимок метрики до удаления запросов и встреч
  created_at   timestamptz not null default now()
);

create table if not exists public.cards (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references public.classes (id) on delete cascade,
  number       int  not null,
  sphere       text not null,
  profession   text not null,
  edu          text not null,
  institution  text,
  studied_away boolean not null default false,
  returned     boolean not null default false,
  work_place   text not null,
  employer     text,                                 -- тип места работы, только если родитель указал
  income       text,                                 -- вилка дохода, по желанию; ученикам не отдаётся
  offers       text[] not null check (cardinality(offers) between 1 and 3),
  visibility   text not null default 'class' check (visibility in ('class', 'parallel', 'school', 'city')),
  approved     boolean not null default false,       -- ученики видят карточку только после одобрения учителем
  hidden       boolean not null default false,       -- скрыта учителем или психологом
  edit_hash    text not null unique,                 -- sha256 секретной ссылки родителя
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (class_id, number)
);

create table if not exists public.meetings (
  id            uuid primary key default gen_random_uuid(),
  card_id       uuid not null references public.cards (id) on delete cascade,
  starts_at     timestamptz not null,
  place         text not null check (place in ('school', 'work', 'video')),
  format        text not null check (format in ('talk', 'visit', 'task')),
  status        text not null default 'proposed' check (status in ('proposed', 'confirmed', 'done', 'cancelled')),
  code          text not null check (code ~ '^[0-9]{4}$'), -- наружу отдаёт только parent_meeting(reveal)
  code_shown_at timestamptz,                         -- код действует 2 часа с этого момента
  attended      int check (attended between 0 and 60), -- сколько учеников пришло, по отметке учителя
  next_step     text check (next_step in ('visit', 'task', 'none')),
  created_at    timestamptz not null default now()
);

create table if not exists public.requests (
  id         uuid primary key default gen_random_uuid(),
  card_id    uuid not null references public.cards (id) on delete cascade,
  class_id   uuid not null references public.classes (id) on delete cascade, -- класс ученика
  device     uuid not null,                          -- случайный номер, созданный телефоном ученика
  format     text not null check (format in ('talk', 'visit', 'task')),
  meeting_id uuid references public.meetings (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (card_id, device)                           -- с одного телефона — один запрос на карточку
);

create table if not exists public.code_attempts (
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  device     uuid not null,
  attempts   int  not null default 0,
  primary key (meeting_id, device)
);

create table if not exists public.confirmations (
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  device     uuid not null,
  own_parent boolean not null default false,         -- «это мой родитель» — в метрику не идёт
  created_at timestamptz not null default now(),
  primary key (meeting_id, device)
);

create table if not exists public.reflections (
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  device     uuid not null,
  surprise   text not null check (surprise in ('salary', 'path', 'work', 'in_aktobe', 'nothing')),
  next       text not null check (next in ('task', 'visit', 'other_prof', 'nothing')),
  interest   int  not null check (interest between 1 and 5),
  created_at timestamptz not null default now(),
  primary key (meeting_id, device)
);

create table if not exists public.complaints (
  id         uuid primary key default gen_random_uuid(),
  card_id    uuid not null references public.cards (id) on delete cascade,
  reason     text not null check (reason in ('behavior', 'wrong_info', 'contacts', 'other')),
  body       text not null default '' check (length(body) <= 300),
  resolved   boolean not null default false,
  created_at timestamptz not null default now()
);

-- «Угадай свой класс»: догадка ученика до того, как он открыл карту класса, и правда на тот момент.
-- Без имён: класс, случайный номер телефона, вопрос и два числа. Это замер «невидимости» профессий рядом:
-- насколько ученик ошибается в том, сколько родителей класса работают в Актобе, пришли без вуза и вернулись.
create table if not exists public.guesses (
  class_id   uuid not null references public.classes (id) on delete cascade,
  device     uuid not null,
  question   text not null check (question in ('city', 'no_uni', 'returned')),
  guess      int  not null,
  truth      int  not null,
  n          int  not null check (n >= 5),               -- сколько карточек класса было видно; меньше 5 — не спрашиваем
  created_at timestamptz not null default now(),
  primary key (class_id, device, question),
  check (guess between 0 and n and truth between 0 and n)
);

create index if not exists cards_class_idx      on public.cards (class_id);
create index if not exists requests_card_idx    on public.requests (card_id);
create index if not exists requests_meeting_idx on public.requests (meeting_id);
create index if not exists requests_device_idx  on public.requests (device);
create index if not exists requests_class_idx   on public.requests (class_id);
create index if not exists meetings_card_idx    on public.meetings (card_id);
create index if not exists complaints_card_idx  on public.complaints (card_id);

alter table public.classes       enable row level security;
alter table public.cards         enable row level security;
alter table public.meetings      enable row level security;
alter table public.requests      enable row level security;
alter table public.code_attempts enable row level security;
alter table public.confirmations enable row level security;
alter table public.reflections   enable row level security;
alter table public.complaints    enable row level security;
alter table public.guesses       enable row level security;
-- Справочник в схеме private наружу не выставлен, но RLS включаем и ему: Supabase помечает таблицы без RLS.
alter table private.dict        enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
-- Публичному ключу нужен только вход в схему public, чтобы вызывать функции (api.sql);
-- не полагаемся на настройки проекта Supabase: права к таблицам закрыты строками выше.
grant usage on schema public to anon, authenticated;
