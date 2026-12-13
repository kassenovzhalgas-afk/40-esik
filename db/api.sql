-- 40 есік — серверные функции (API).
-- Все функции SECURITY DEFINER с пустым search_path: таблицы закрыты,
-- а функция сама проверяет секретную ссылку, код класса или номер устройства.
-- Ожидаемые интерфейсом ошибки возвращаются как {"error": "..."}.

-- ───────────── служебные функции (схема private, наружу не видна) ─────────────

create or replace function private.hash(p text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(p, ''), 'UTF8')), 'hex')
$$;

-- секрет ссылки: 40 hex-символов, 154 случайных бита
create or replace function private.token() returns text
language sql volatile set search_path = '' as $$
  select replace(gen_random_uuid()::text, '-', '') || left(replace(gen_random_uuid()::text, '-', ''), 8)
$$;

-- код класса: 6 символов без похожих букв и цифр (нет I, L, O, 0, 1)
create or replace function private.class_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  b bytea := uuid_send(gen_random_uuid());
  s text := '';
begin
  for i in 0..5 loop
    s := s || substr(alphabet, (get_byte(b, i) % 31) + 1, 1);
  end loop;
  return s;
end $$;

-- код встречи: 4 цифры
create or replace function private.meeting_code() returns text
language sql volatile set search_path = '' as $$
  select lpad(((('x' || left(replace(gen_random_uuid()::text, '-', ''), 7))::bit(28)::int) % 10000)::text, 4, '0')
$$;

create or replace function private.school_key(p text) returns text
language sql immutable set search_path = '' as $$
  select lower(regexp_replace(coalesce(p, ''), '[^[:alnum:]]', '', 'g'))
$$;

create or replace function private.class_label(c public.classes) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('school', c.school, 'grade', c.grade, 'letter', c.letter, 'lang', c.lang)
$$;

create or replace function private.in_dict(p_kind text, p_code text, p_parents text[] default null) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.dict d
                 where d.kind = p_kind and d.code = p_code and (p_parents is null or d.parent = any (p_parents)))
$$;

-- кому видна карточка: своему классу, параллели, школе или всему городу
create or replace function private.visible(k public.cards, kc public.classes, v public.classes) returns boolean
language sql stable set search_path = '' as $$
  select case
    when v.id is null then k.visibility = 'city'
    else k.class_id = v.id
      or k.visibility = 'city'
      or (k.visibility = 'school' and kc.school_key = v.school_key)
      or (k.visibility = 'parallel' and kc.school_key = v.school_key and kc.grade = v.grade)
  end
$$;

-- проверка карточки: только значения из справочника, никакого свободного текста
create or replace function private.check_card(p jsonb) returns text
language plpgsql stable set search_path = '' as $$
declare
  v_edu text := p ->> 'edu';
  v_inst text := nullif(p ->> 'institution', '');
begin
  if jsonb_typeof(p) is distinct from 'object' then return 'bad_card'; end if;
  if not private.in_dict('sphere', p ->> 'sphere') then return 'bad_sphere'; end if;
  if not private.in_dict('profession', p ->> 'profession', array[p ->> 'sphere']) then return 'bad_profession'; end if;
  if not private.in_dict('edu', v_edu) then return 'bad_edu'; end if;
  if v_inst is not null and (
       v_edu in ('school', 'courses')
       or not private.in_dict('institution', v_inst,
            case v_edu when 'college' then array['college']
                       when 'university' then array['university']
                       else array['college', 'university'] end)) then
    return 'bad_institution';
  end if;
  if not private.in_dict('work_place', p ->> 'work_place') then return 'bad_work_place'; end if;
  if nullif(p ->> 'employer', '') is not null and not private.in_dict('employer', p ->> 'employer') then
    return 'bad_employer';
  end if;
  if nullif(p ->> 'income', '') is not null and not private.in_dict('income', p ->> 'income') then
    return 'bad_income';
  end if;
  if jsonb_typeof(p -> 'offers') is distinct from 'array' then return 'bad_offers'; end if;
  if jsonb_array_length(p -> 'offers') not between 1 and 3 then return 'bad_offers'; end if;
  if exists (select 1 from jsonb_array_elements(p -> 'offers') o
             where jsonb_typeof(o) <> 'string' or not private.in_dict('offer', o #>> '{}')) then
    return 'bad_offers';
  end if;
  if coalesce(p ->> 'visibility', 'class') not in ('class', 'parallel', 'school', 'city') then return 'bad_visibility'; end if;
  if coalesce(jsonb_typeof(p -> 'studied_away'), 'boolean') <> 'boolean'
     or coalesce(jsonb_typeof(p -> 'returned'), 'boolean') <> 'boolean' then
    return 'bad_bool';
  end if;
  return null;
end $$;

create or replace function private.offers(p jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select array(select distinct o from jsonb_array_elements_text(p -> 'offers') o order by o)
$$;

-- сводка вилок дохода по сфере: только если в сфере 5+ карточек (k-анонимность)
create or replace function private.summaries(p_school_key text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('sphere', s.sphere, 'n', s.n, 'min', s.mn, 'median', s.md, 'max', s.mx)
                            order by s.sphere), '[]'::jsonb)
  from (
    select k.sphere, count(*) as n, min(k.income) as mn, max(k.income) as mx,
           percentile_disc(0.5) within group (order by k.income) as md
    from public.cards k
    join public.classes kc on kc.id = k.class_id
    where k.approved and not k.hidden and k.income is not null
      and case when p_school_key is null then k.visibility = 'city' else kc.school_key = p_school_key end
    group by k.sphere
    having count(*) >= 5
  ) s
$$;

-- «Угадай свой класс»: насколько ученики ошиблись, по каждому вопросу. gap — средняя ошибка в процентных
-- пунктах от числа карточек (минус — недооценили), guess и truth — средние доли в процентах.
-- Округление — до целого, половина от нуля (как round в Postgres).
create or replace function private.guess_stats(p_class uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'devices', (select count(distinct device) from public.guesses where class_id = p_class),
    'q', coalesce((select jsonb_object_agg(question, s) from (
       select g.question, jsonb_build_object(
                'n', count(*),
                'under', count(*) filter (where g.guess < g.truth),
                'exact', count(*) filter (where g.guess = g.truth),
                'over', count(*) filter (where g.guess > g.truth),
                'gap', round(avg((g.guess - g.truth) * 100.0 / g.n)),
                'guess', round(avg(g.guess * 100.0 / g.n)),
                'truth', round(avg(g.truth * 100.0 / g.n))) as s
       from public.guesses g where g.class_id = p_class group by g.question) x), '{}'::jsonb))
$$;

-- метрика класса: ученики с подтверждённым действием по своему запросу за 14 дней с создания класса.
-- Засчитывается код встречи, введённый с телефона, который сам запросил эту встречу; «мой родитель» не идёт;
-- на встречу засчитывается не больше подтверждений, чем учеников пришло по отметке учителя.
create or replace function private.metric(p_class uuid) returns jsonb
language sql stable set search_path = '' as $$
  with c as (select * from public.classes where id = p_class),
  ranked as (
    select f.meeting_id, f.device, m.attended,
           row_number() over (partition by f.meeting_id order by f.created_at, f.device) as rn
    from public.confirmations f
    join public.meetings m on m.id = f.meeting_id
    join c on true
    where not f.own_parent
      and m.starts_at >= c.created_at - interval '1 day'
      and m.starts_at < c.created_at + interval '14 days'
  ),
  mine as (
    select r.* from ranked r
    where exists (select 1 from public.requests q
                  where q.meeting_id = r.meeting_id and q.device = r.device and q.class_id = p_class)
  ),
  refl as (
    select x.* from public.reflections x
    where exists (select 1 from public.requests q
                  where q.meeting_id = x.meeting_id and q.device = x.device and q.class_id = p_class)
  )
  select jsonb_build_object(
    'students', (select students from c),
    'confirmed', (select count(distinct device) from mine where attended is not null and rn <= attended),
    'provisional', (select count(distinct device) from mine),
    'requesters', (select count(distinct device) from public.requests where class_id = p_class),
    'cards', (select count(*) from public.cards where class_id = p_class),
    'approved', (select count(*) from public.cards where class_id = p_class and approved and not hidden),
    'meetings_done', (select count(*) from public.meetings m join public.cards k on k.id = m.card_id
                      where k.class_id = p_class and m.status = 'done'),
    'reflections', (select count(*) from refl),
    'interest_avg', (select round(avg(interest), 1) from refl),
    'surprise', coalesce((select jsonb_object_agg(surprise, n) from
                  (select surprise, count(*) as n from refl group by surprise) s), '{}'::jsonb),
    'next', coalesce((select jsonb_object_agg(next, n) from
                  (select next, count(*) as n from refl group by next) s), '{}'::jsonb),
    'day', (select floor(extract(epoch from now() - created_at) / 86400)::int from c),
    'guess', private.guess_stats(p_class),
    'final', false
  )
$$;

-- запросы и встречи живут 60 дней; до удаления метрика класса сохраняется обезличенным снимком
create or replace function private.cleanup() returns void
language sql volatile set search_path = '' as $$
  update public.classes set metric_final = private.metric(id) || '{"final": true}'::jsonb
   where metric_final is null and created_at < now() - interval '30 days';
  delete from public.meetings where created_at < now() - interval '60 days';
  delete from public.requests where created_at < now() - interval '60 days';
  delete from public.complaints where resolved and created_at < now() - interval '60 days';
  delete from public.guesses where created_at < now() - interval '60 days';
$$;

create or replace function private.card_json(k public.cards) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', k.id, 'number', k.number, 'sphere', k.sphere, 'profession', k.profession,
    'edu', k.edu, 'institution', k.institution, 'studied_away', k.studied_away, 'returned', k.returned,
    'work_place', k.work_place, 'employer', k.employer, 'offers', to_jsonb(k.offers))
$$;

create or replace function private.complaints_json(p_class uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'card_id', k.id, 'card_number', k.number, 'sphere', k.sphere, 'profession', k.profession,
           'reason', x.reason, 'body', x.body, 'resolved', x.resolved, 'created_at', x.created_at,
           'card_hidden', k.hidden)
         order by x.resolved, x.created_at desc, x.id), '[]'::jsonb)
  from public.complaints x join public.cards k on k.id = x.card_id
  where k.class_id = p_class
$$;

-- ───────────── учитель ─────────────

create or replace function public.create_class(p_school text, p_grade int, p_letter text default '',
                                               p_lang text default 'ru', p_students int default 0)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_code text;
  v_teacher text := private.token();
  v_parent text := private.token();
  v_psych text := private.token();
  v_id uuid;
  n int := 0;
begin
  if p_school is null or length(btrim(p_school)) < 2 or length(p_school) > 80 then
    return jsonb_build_object('error', 'bad_school');
  end if;
  if p_grade is null or p_grade not between 5 and 12 then
    return jsonb_build_object('error', 'bad_grade');
  end if;
  if coalesce(p_students, 0) not between 0 and 60 then
    return jsonb_build_object('error', 'bad_students');
  end if;
  if coalesce(length(btrim(p_letter)), 0) > 3 then
    return jsonb_build_object('error', 'bad_letter');
  end if;
  loop
    v_code := private.class_code();
    exit when not exists (select 1 from public.classes where code = v_code);
    n := n + 1;
    if n > 20 then raise exception 'class code space exhausted'; end if;
  end loop;
  insert into public.classes (code, school, school_key, grade, letter, lang, students, teacher_hash, parent_hash, psych_hash)
  values (v_code, btrim(p_school), private.school_key(p_school), p_grade, upper(btrim(coalesce(p_letter, ''))),
          case when p_lang = 'kz' then 'kz' else 'ru' end, coalesce(p_students, 0),
          private.hash(v_teacher), private.hash(v_parent), private.hash(v_psych))
  returning id into v_id;
  return jsonb_build_object('class_id', v_id, 'code', v_code,
                            'teacher_token', v_teacher, 'parent_token', v_parent, 'psych_token', v_psych);
end $$;

create or replace function public.teacher_dashboard(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  c public.classes;
begin
  perform private.cleanup();
  select * into c from public.classes where teacher_hash = private.hash(p_token);
  if not found then return jsonb_build_object('error', 'bad_token'); end if;
  return jsonb_build_object(
    'class', private.class_label(c) || jsonb_build_object('code', c.code, 'students', c.students, 'created_at', c.created_at),
    'cards', coalesce((
      select jsonb_agg(private.card_json(k) || jsonb_build_object(
               'visibility', k.visibility, 'approved', k.approved, 'hidden', k.hidden, 'created_at', k.created_at,
               'pending', (select count(*) from public.requests r where r.card_id = k.id and r.meeting_id is null),
               'pending_other', (select count(*) from public.requests r
                                 where r.card_id = k.id and r.meeting_id is null and r.class_id <> c.id),
               'total', (select count(*) from public.requests r where r.card_id = k.id),
               'complaints_open', (select count(*) from public.complaints x where x.card_id = k.id and not x.resolved))
             order by k.number)
      from public.cards k where k.class_id = c.id), '[]'::jsonb),
    'meetings', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'card_id', m.card_id, 'card_number', k.number, 'sphere', k.sphere, 'profession', k.profession,
               'starts_at', m.starts_at, 'place', m.place, 'format', m.format, 'status', m.status,
               'attended', m.attended, 'next_step', m.next_step, 'host', k.class_id = c.id,
               'requests', (select count(*) from public.requests r where r.meeting_id = m.id),
               'my_students', (select count(*) from public.requests r where r.meeting_id = m.id and r.class_id = c.id),
               'confirmations', (select count(*) from public.confirmations f where f.meeting_id = m.id and not f.own_parent),
               'complaints_open', (select count(*) from public.complaints x where x.card_id = k.id and not x.resolved))
             order by m.starts_at desc, m.id)
      from public.meetings m join public.cards k on k.id = m.card_id
      where k.class_id = c.id
         or exists (select 1 from public.requests r where r.meeting_id = m.id and r.class_id = c.id)), '[]'::jsonb),
    'complaints', private.complaints_json(c.id),
    'metric', coalesce(c.metric_final, private.metric(c.id))
  );
end $$;

create or replace function public.teacher_update(p_token text, p_students int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_students is null or p_students not between 0 and 60 then
    return jsonb_build_object('error', 'bad_students');
  end if;
  update public.classes set students = p_students where teacher_hash = private.hash(p_token);
  if not found then return jsonb_build_object('error', 'bad_token'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- новая ссылка для родительского чата или психолога, если старую потеряли (старая перестаёт работать)
create or replace function public.teacher_new_link(p_token text, p_kind text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_new text := private.token();
begin
  if p_kind is null or p_kind not in ('parent', 'psych') then return jsonb_build_object('error', 'bad_kind'); end if;
  update public.classes
     set parent_hash = case when p_kind = 'parent' then private.hash(v_new) else parent_hash end,
         psych_hash = case when p_kind = 'psych' then private.hash(v_new) else psych_hash end
   where teacher_hash = private.hash(p_token);
  if not found then return jsonb_build_object('error', 'bad_token'); end if;
  return jsonb_build_object('token', v_new);
end $$;

create or replace function public.teacher_card(p_token text, p_card_id uuid, p_action text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  c public.classes;
begin
  select * into c from public.classes where teacher_hash = private.hash(p_token);
  if not found then return jsonb_build_object('error', 'bad_token'); end if;
  if p_action is null or p_action not in ('approve', 'hide', 'unhide') then return jsonb_build_object('error', 'bad_action'); end if;
  update public.cards
     set approved = approved or p_action = 'approve',
         hidden = case p_action when 'hide' then true when 'unhide' then false else hidden end
   where id = p_card_id and class_id = c.id;
  if not found then return jsonb_build_object('error', 'bad_card'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.teacher_meeting(p_token text, p_meeting_id uuid, p_action text, p_value int default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  c public.classes;
  m public.meetings;
begin
  select * into c from public.classes where teacher_hash = private.hash(p_token);
  if not found then return jsonb_build_object('error', 'bad_token'); end if;
  select m0.* into m from public.meetings m0 join public.cards k on k.id = m0.card_id
   where m0.id = p_meeting_id and k.class_id = c.id;
  if not found then return jsonb_build_object('error', 'bad_meeting'); end if;
  if p_action = 'confirm' then
    if m.status <> 'proposed' then return jsonb_build_object('error', 'bad_status'); end if;
    update public.meetings set status = 'confirmed' where id = m.id;
  elsif p_action = 'cancel' then
    if m.status not in ('proposed', 'confirmed') then return jsonb_build_object('error', 'bad_status'); end if;
    update public.meetings set status = 'cancelled' where id = m.id;
    update public.requests set meeting_id = null where meeting_id = m.id;
  elsif p_action = 'attended' then
    if m.status not in ('confirmed', 'done') then return jsonb_build_object('error', 'bad_status'); end if;
    if p_value is null or p_value not between 0 and 60 then return jsonb_build_object('error', 'bad_value'); end if;
    update public.meetings set attended = p_value, status = 'done' where id = m.id;
  else
    return jsonb_build_object('error', 'bad_action');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ───────────── школьный психолог ─────────────

create or replace function public.psych_view(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c public.classes;
begin
  select * into c from public.classes where psych_hash = private.hash(p_token);
  if not found then return jsonb_build_object('error', 'bad_token'); end if;
  return jsonb_build_object('class', private.class_label(c), 'complaints', private.complaints_json(c.id));
end $$;

-- скрыть или вернуть карточку (учитель или психолог)
create or replace function public.psych_card(p_token text, p_card_id uuid, p_action text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_action is null or p_action not in ('hide', 'unhide') then return jsonb_build_object('error', 'bad_action'); end if;
  update public.cards k set hidden = (p_action = 'hide')
    from public.classes c
   where k.id = p_card_id and c.id = k.class_id and private.hash(p_token) in (c.psych_hash, c.teacher_hash);
  if not found then return jsonb_build_object('error', 'bad_token'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- учитель или психолог отмечает жалобу разобранной
create or replace function public.resolve_complaint(p_token text, p_complaint_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.complaints x set resolved = true
    from public.cards k, public.classes c
   where x.id = p_complaint_id and k.id = x.card_id and c.id = k.class_id
     and private.hash(p_token) in (c.teacher_hash, c.psych_hash);
  if not found then return jsonb_build_object('error', 'bad_token'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- ───────────── родитель ─────────────

create or replace function public.parent_class_info(p_parent_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c public.classes;
begin
  select * into c from public.classes where parent_hash = private.hash(p_parent_token);
  if not found then return jsonb_build_object('error', 'bad_token'); end if;
  return jsonb_build_object('class', private.class_label(c));
end $$;

create or replace function public.create_card(p_parent_token text, p_card jsonb, p_consent boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  c public.classes;
  v_token text := private.token();
  v_number int;
  v_id uuid;
  v_err text;
begin
  select * into c from public.classes where parent_hash = private.hash(p_parent_token) for update;
  if not found then return jsonb_build_object('error', 'bad_token'); end if;
  if p_consent is not true then return jsonb_build_object('error', 'no_consent'); end if;
  v_err := private.check_card(p_card);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  if (select count(*) from public.cards where class_id = c.id) >= 80 then return jsonb_build_object('error', 'too_many'); end if;
  select coalesce(max(number), 0) + 1 into v_number from public.cards where class_id = c.id;
  insert into public.cards (class_id, number, sphere, profession, edu, institution, studied_away, returned,
                            work_place, employer, income, offers, visibility, edit_hash)
  values (c.id, v_number, p_card ->> 'sphere', p_card ->> 'profession', p_card ->> 'edu',
          nullif(p_card ->> 'institution', ''), coalesce((p_card ->> 'studied_away')::boolean, false),
          coalesce((p_card ->> 'returned')::boolean, false), p_card ->> 'work_place',
          nullif(p_card ->> 'employer', ''), nullif(p_card ->> 'income', ''),
          private.offers(p_card), coalesce(p_card ->> 'visibility', 'class'), private.hash(v_token))
  returning id into v_id;
  return jsonb_build_object('card_id', v_id, 'number', v_number, 'edit_token', v_token);
end $$;

-- правка снимает одобрение: изменённую карточку учитель одобряет заново
create or replace function public.update_card(p_edit_token text, p_card jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_err text := private.check_card(p_card);
begin
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  update public.cards set
    sphere = p_card ->> 'sphere', profession = p_card ->> 'profession', edu = p_card ->> 'edu',
    institution = nullif(p_card ->> 'institution', ''),
    studied_away = coalesce((p_card ->> 'studied_away')::boolean, false),
    returned = coalesce((p_card ->> 'returned')::boolean, false),
    work_place = p_card ->> 'work_place', employer = nullif(p_card ->> 'employer', ''),
    income = nullif(p_card ->> 'income', ''),
    offers = private.offers(p_card), visibility = coalesce(p_card ->> 'visibility', 'class'),
    approved = false, updated_at = now()
  where edit_hash = private.hash(p_edit_token);
  if not found then return jsonb_build_object('error', 'bad_token'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.delete_card(p_edit_token text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from public.cards where edit_hash = private.hash(p_edit_token);
  if not found then return jsonb_build_object('error', 'bad_token'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.parent_view(p_edit_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  k public.cards;
  c public.classes;
  v_pending int;
begin
  select * into k from public.cards where edit_hash = private.hash(p_edit_token);
  if not found then return jsonb_build_object('error', 'bad_token'); end if;
  select * into c from public.classes where id = k.class_id;
  select count(*) into v_pending from public.requests where card_id = k.id and meeting_id is null;
  return jsonb_build_object(
    'card', private.card_json(k) || jsonb_build_object('income', k.income, 'visibility', k.visibility,
              'approved', k.approved, 'hidden', k.hidden, 'created_at', k.created_at),
    'class', private.class_label(c),
    'requests', jsonb_build_object(
      'total', (select count(*) from public.requests where card_id = k.id),
      'pending', v_pending,
      'talk', (select count(*) from public.requests where card_id = k.id and meeting_id is null and format = 'talk'),
      'visit', (select count(*) from public.requests where card_id = k.id and meeting_id is null and format = 'visit'),
      'task', (select count(*) from public.requests where card_id = k.id and meeting_id is null and format = 'task'),
      'quorum', v_pending >= 3),
    'meetings', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'starts_at', m.starts_at, 'place', m.place, 'format', m.format,
               'status', m.status, 'attended', m.attended, 'next_step', m.next_step,
               'code_shown', m.code_shown_at is not null,
               'requests', (select count(*) from public.requests r where r.meeting_id = m.id),
               'confirmations', (select count(*) from public.confirmations f where f.meeting_id = m.id and not f.own_parent))
             order by m.starts_at desc, m.id)
      from public.meetings m where m.card_id = k.id), '[]'::jsonb)
  );
end $$;

-- Встречу предлагает родитель; подтверждает учитель. При 3+ запросах — любая групповая встреча.
-- При 1–2 запросах — только разговор в школе или по видеозвонку (при учителе).
create or replace function public.propose_meeting(p_edit_token text, p_starts_at timestamptz, p_place text, p_format text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  k public.cards;
  v_id uuid;
  v_pending int;
begin
  select * into k from public.cards where edit_hash = private.hash(p_edit_token) for update;
  if not found then return jsonb_build_object('error', 'bad_token'); end if;
  if p_starts_at is null or p_starts_at < now() - interval '1 hour' or p_starts_at > now() + interval '60 days' then
    return jsonb_build_object('error', 'bad_time');
  end if;
  if p_place is null or p_place not in ('school', 'work', 'video') then return jsonb_build_object('error', 'bad_place'); end if;
  if p_format is null or not (p_format = any (k.offers)) then return jsonb_build_object('error', 'bad_format'); end if;
  if exists (select 1 from public.meetings where card_id = k.id and status in ('proposed', 'confirmed')
             and starts_at > now() - interval '2 hours') then
    return jsonb_build_object('error', 'has_meeting');
  end if;
  select count(*) into v_pending from public.requests where card_id = k.id and meeting_id is null;
  if v_pending = 0 then return jsonb_build_object('error', 'no_requests'); end if;
  if v_pending < 3 and (p_format <> 'talk' or p_place = 'work') then
    return jsonb_build_object('error', 'no_quorum');
  end if;
  insert into public.meetings (card_id, starts_at, place, format, code)
  values (k.id, p_starts_at, p_place, p_format, private.meeting_code())
  returning id into v_id;
  update public.requests set meeting_id = v_id where card_id = k.id and meeting_id is null;
  return jsonb_build_object('ok', true, 'meeting_id', v_id, 'requests', v_pending);
end $$;

-- reveal: показать код встречи (не раньше чем за 30 минут до начала; код действует 2 часа);
-- cancel: отменить встречу; next: предложить группе следующий шаг
create or replace function public.parent_meeting(p_edit_token text, p_meeting_id uuid, p_action text, p_value text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  m public.meetings;
begin
  select m0.* into m from public.meetings m0 join public.cards k on k.id = m0.card_id
   where m0.id = p_meeting_id and k.edit_hash = private.hash(p_edit_token);
  if not found then return jsonb_build_object('error', 'bad_token'); end if;
  if p_action = 'reveal' then
    if m.status not in ('confirmed', 'done') then return jsonb_build_object('error', 'not_confirmed'); end if;
    if now() < m.starts_at - interval '30 minutes' then
      return jsonb_build_object('error', 'too_early', 'starts_at', m.starts_at);
    end if;
    update public.meetings set code_shown_at = coalesce(code_shown_at, now()) where id = m.id returning * into m;
    return jsonb_build_object('code', m.code, 'valid_until', m.code_shown_at + interval '2 hours',
                              'expired', now() > m.code_shown_at + interval '2 hours');
  elsif p_action = 'cancel' then
    if m.status not in ('proposed', 'confirmed') then return jsonb_build_object('error', 'bad_status'); end if;
    update public.meetings set status = 'cancelled' where id = m.id;
    update public.requests set meeting_id = null where meeting_id = m.id;
    return jsonb_build_object('ok', true);
  elsif p_action = 'next' then
    if m.status not in ('confirmed', 'done') then return jsonb_build_object('error', 'bad_status'); end if;
    if p_value is null or p_value not in ('visit', 'task', 'none') then return jsonb_build_object('error', 'bad_value'); end if;
    update public.meetings set next_step = p_value where id = m.id;
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('error', 'bad_action');
end $$;

-- ───────────── ученик ─────────────

-- карта класса по коду; без кода — карта города (только карточки, открытые всему городу)
create or replace function public.class_map(p_code text default null, p_device uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c public.classes;
begin
  if coalesce(btrim(p_code), '') <> '' then
    select * into c from public.classes where code = upper(btrim(p_code));
    if not found then return jsonb_build_object('error', 'bad_code'); end if;
  end if;
  return jsonb_build_object(
    'class', case when c.id is null then null else private.class_label(c) end,
    'cards', coalesce((
      select jsonb_agg(private.card_json(k) || jsonb_build_object(
               'scope', case when c.id is null then 'city'
                             when k.class_id = c.id then 'class'
                             when kc.school_key = c.school_key then 'school'
                             else 'city' end,
               'interest', (select count(*) from public.requests r where r.card_id = k.id),
               'requested', (select r.format from public.requests r where r.card_id = k.id and r.device = p_device),
               'meeting', (select jsonb_build_object('starts_at', m.starts_at, 'place', m.place, 'format', m.format)
                             from public.meetings m
                            where m.card_id = k.id and m.status = 'confirmed' and m.starts_at > now() - interval '2 hours'
                            order by m.starts_at limit 1))
             order by (k.class_id = c.id) desc nulls last, k.number, k.id)
      from public.cards k join public.classes kc on kc.id = k.class_id
      where k.approved and not k.hidden and private.visible(k, kc, c)), '[]'::jsonb),
    'summaries', private.summaries(c.school_key),
    -- итог «Угадай свой класс» для экрана зала: только когда ответили 3+ телефона, чтобы не выдать ответ одного
    'guess', case when c.id is null then null
                  else (select case when (gs ->> 'devices')::int >= 3 then gs end
                          from (select private.guess_stats(c.id) as gs) x) end
  );
end $$;

-- «Угадай свой класс»: до первого открытия карты ученик угадывает, сколько из N родителей класса
-- работают в самом Актобе (city), пришли в профессию без вуза (no_uni) и учились в другом городе и вернулись (returned).
-- Правду считает база по одобренным и не скрытым карточкам своего класса; спрашиваем, только если карточек 5+.
-- В метрику идёт только первая попытка с телефона: повтор правду показывает, но не записывается.
create or replace function public.log_guess(p_code text, p_device uuid, p_guesses jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  c public.classes;
  v_n int;
  v_truth jsonb;
  v_first boolean;
  q text;
begin
  if p_device is null then return jsonb_build_object('error', 'bad_device'); end if;
  select * into c from public.classes where code = upper(btrim(coalesce(p_code, '')));
  if not found then return jsonb_build_object('error', 'bad_code'); end if;
  select count(*),
         jsonb_build_object('city', count(*) filter (where k.work_place = 'city'),
                            'no_uni', count(*) filter (where k.edu in ('school', 'courses', 'college')),
                            'returned', count(*) filter (where k.returned))
    into v_n, v_truth
    from public.cards k where k.class_id = c.id and k.approved and not k.hidden;
  if v_n < 5 then return jsonb_build_object('error', 'few_cards', 'n', v_n); end if;
  if jsonb_typeof(p_guesses) is distinct from 'object' then return jsonb_build_object('error', 'bad_guess'); end if;
  foreach q in array array['city', 'no_uni', 'returned'] loop
    -- проверки по очереди, чтобы до приведения к int дошли только целые числа
    if jsonb_typeof(p_guesses -> q) is distinct from 'number' then return jsonb_build_object('error', 'bad_guess'); end if;
    if (p_guesses ->> q) !~ '^[0-9]{1,3}$' then return jsonb_build_object('error', 'bad_guess'); end if;
    if (p_guesses ->> q)::int > v_n then return jsonb_build_object('error', 'bad_guess'); end if;
  end loop;
  v_first := not exists (select 1 from public.guesses where class_id = c.id and device = p_device);
  if v_first then
    if (select count(*) from public.guesses where class_id = c.id and created_at > now() - interval '1 day') >= 600 then
      return jsonb_build_object('error', 'too_many');
    end if;
    insert into public.guesses (class_id, device, question, guess, truth, n)
    select c.id, p_device, x, (p_guesses ->> x)::int, (v_truth ->> x)::int, v_n
      from unnest(array['city', 'no_uni', 'returned']) x;
  end if;
  return jsonb_build_object('ok', true, 'n', v_n, 'truth', v_truth, 'first', v_first);
end $$;

-- запрос «Хочу поговорить»: только с кодом класса, с одного телефона — один запрос на карточку
create or replace function public.request_meeting(p_code text, p_device uuid, p_card_id uuid, p_format text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  c public.classes;
  k public.cards;
  kc public.classes;
  v_meeting uuid;
begin
  if p_device is null then return jsonb_build_object('error', 'bad_device'); end if;
  select * into c from public.classes where code = upper(btrim(coalesce(p_code, '')));
  if not found then return jsonb_build_object('error', 'need_code'); end if;
  select * into k from public.cards where id = p_card_id and approved and not hidden;
  if not found then return jsonb_build_object('error', 'bad_card'); end if;
  select * into kc from public.classes where id = k.class_id;
  if not private.visible(k, kc, c) then return jsonb_build_object('error', 'bad_card'); end if;
  if p_format is null or not (p_format = any (k.offers)) then return jsonb_build_object('error', 'bad_format'); end if;
  if exists (select 1 from public.requests where card_id = k.id and device = p_device) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if (select count(*) from public.requests where device = p_device and created_at > now() - interval '1 day') >= 20 then
    return jsonb_build_object('error', 'too_many');
  end if;
  select id into v_meeting from public.meetings
   where card_id = k.id and status in ('proposed', 'confirmed') and starts_at > now() - interval '2 hours'
   order by starts_at limit 1;
  insert into public.requests (card_id, class_id, device, format, meeting_id)
  values (k.id, c.id, p_device, p_format, v_meeting);
  return jsonb_build_object('ok', true, 'meeting_id', v_meeting,
    'pending', (select count(*) from public.requests where card_id = k.id and meeting_id is null));
end $$;

create or replace function public.my_status(p_device uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_device is null then return jsonb_build_object('error', 'bad_device'); end if;
  return jsonb_build_object('requests', coalesce((
    select jsonb_agg(jsonb_build_object(
             'card_id', k.id, 'card_number', k.number, 'sphere', k.sphere, 'profession', k.profession,
             'format', r.format, 'created_at', r.created_at,
             'pending', (select count(*) from public.requests q where q.card_id = k.id and q.meeting_id is null),
             'meeting', case when m.id is null then null else jsonb_build_object(
                 'id', m.id, 'starts_at', m.starts_at, 'place', m.place, 'format', m.format, 'status', m.status,
                 'code_open', m.code_shown_at is not null and now() <= m.code_shown_at + interval '2 hours') end,
             'confirmed', f.device is not null,
             'own_parent', coalesce(f.own_parent, false),
             'reflected', exists (select 1 from public.reflections x where x.meeting_id = m.id and x.device = p_device),
             'attempts_left', 5 - coalesce((select a.attempts from public.code_attempts a
                                             where a.meeting_id = m.id and a.device = p_device), 0))
           order by r.created_at desc, r.id)
    from public.requests r
    join public.cards k on k.id = r.card_id
    left join public.meetings m on m.id = r.meeting_id
    left join public.confirmations f on f.meeting_id = m.id and f.device = p_device
    where r.device = p_device), '[]'::jsonb));
end $$;

create or replace function public.confirm_code(p_device uuid, p_meeting_id uuid, p_code text, p_own_parent boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  m public.meetings;
  v_attempts int;
begin
  if p_device is null then return jsonb_build_object('error', 'bad_device'); end if;
  select * into m from public.meetings where id = p_meeting_id for update;
  if not found then return jsonb_build_object('error', 'bad_meeting'); end if;
  if not exists (select 1 from public.requests where meeting_id = m.id and device = p_device) then
    return jsonb_build_object('error', 'not_requested');
  end if;
  if exists (select 1 from public.confirmations where meeting_id = m.id and device = p_device) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if m.status not in ('confirmed', 'done') or m.code_shown_at is null then
    return jsonb_build_object('error', 'not_started');
  end if;
  if now() > m.code_shown_at + interval '2 hours' then return jsonb_build_object('error', 'expired'); end if;
  select attempts into v_attempts from public.code_attempts where meeting_id = m.id and device = p_device;
  if coalesce(v_attempts, 0) >= 5 then return jsonb_build_object('error', 'locked', 'left', 0); end if;
  if btrim(coalesce(p_code, '')) <> m.code then
    insert into public.code_attempts as a (meeting_id, device, attempts) values (m.id, p_device, 1)
    on conflict (meeting_id, device) do update set attempts = a.attempts + 1
    returning attempts into v_attempts;
    return jsonb_build_object('error', 'wrong_code', 'left', greatest(0, 5 - v_attempts));
  end if;
  insert into public.confirmations (meeting_id, device, own_parent) values (m.id, p_device, coalesce(p_own_parent, false));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.submit_reflection(p_device uuid, p_meeting_id uuid, p_surprise text, p_next text, p_interest int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.confirmations where meeting_id = p_meeting_id and device = p_device) then
    return jsonb_build_object('error', 'not_confirmed');
  end if;
  if p_surprise is null or p_surprise not in ('salary', 'path', 'work', 'in_aktobe', 'nothing')
     or p_next is null or p_next not in ('task', 'visit', 'other_prof', 'nothing')
     or p_interest is null or p_interest not between 1 and 5 then
    return jsonb_build_object('error', 'bad_answer');
  end if;
  insert into public.reflections (meeting_id, device, surprise, next, interest)
  values (p_meeting_id, p_device, p_surprise, p_next, p_interest)
  on conflict (meeting_id, device) do update set surprise = excluded.surprise, next = excluded.next, interest = excluded.interest;
  return jsonb_build_object('ok', true);
end $$;

-- жалоба без данных автора; видят учитель и школьный психолог
create or replace function public.complain(p_card_id uuid, p_reason text, p_body text default '')
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_reason is null or p_reason not in ('behavior', 'wrong_info', 'contacts', 'other') then
    return jsonb_build_object('error', 'bad_reason');
  end if;
  if length(coalesce(p_body, '')) > 300 then return jsonb_build_object('error', 'bad_body'); end if;
  if not exists (select 1 from public.cards where id = p_card_id) then return jsonb_build_object('error', 'bad_card'); end if;
  if (select count(*) from public.complaints where card_id = p_card_id and created_at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('error', 'too_many');
  end if;
  insert into public.complaints (card_id, reason, body) values (p_card_id, p_reason, btrim(coalesce(p_body, '')));
  return jsonb_build_object('ok', true);
end $$;

-- ───────────── права ─────────────

revoke all on all functions in schema private from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;

notify pgrst, 'reload schema';
