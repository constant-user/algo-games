-- ============================================================
--  АлгоИгры — сервер общего рейтинга (Supabase / PostgreSQL)
--
--  КАК ЗАПУСТИТЬ:
--  1. Открыть проект Supabase → SQL Editor → New query
--  2. Вставить весь этот файл и нажать Run
--  3. Скрипт безопасен — его можно запускать повторно
--
--  БЕЗОПАСНОСТЬ:
--  * RLS запрещает прямой доступ к таблицам — только функции
--  * функции выполняются от имени postgres (security definer)
--  * пароли хранятся как bcrypt-хеш (необратимый)
--  * правила «очки только за первое прохождение» — на сервере
-- ============================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- таблицы ----------

create table if not exists users (
  nick        text not null,                       -- как ввёл игрок (для отображения)
  nick_lower  text primary key,                    -- lower(nick): уникальность без учёта регистра
  pass_hash   text not null,                       -- bcrypt
  created_at  timestamptz not null default now()
);

create table if not exists sessions (
  token       text primary key,                    -- случайный токен сессии
  nick_lower  text not null references users(nick_lower) on delete cascade,
  created_at  timestamptz not null default now()
);

create table if not exists scores (
  nick_lower  text not null references users(nick_lower) on delete cascade,
  game        text not null,
  score       integer not null,
  created_at  timestamptz not null default now(),
  primary key (nick_lower, game),                  -- один результат на игру = первая попытка
  check (game in ('maze', 'hanoi', 'coins')),
  check (score >= 0 and score <= 300)
);

alter table users    enable row level security;
alter table sessions enable row level security;
alter table scores   enable row level security;

revoke all on table users, sessions, scores from anon, authenticated;

-- ---------- регистрация ----------

create or replace function api_register(p_nick text, p_pass text)
returns json
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_token text;
begin
  if p_nick is null or p_nick !~ '^[A-Za-z0-9_А-Яа-яЁё]{3,16}$' then
    raise exception 'bad_nick';
  end if;
  if p_pass is null or length(p_pass) < 4 then
    raise exception 'bad_pass';
  end if;

  insert into users (nick, nick_lower, pass_hash)
  values (p_nick, lower(p_nick), crypt(p_pass, gen_salt('bf', 10)))
  on conflict (nick_lower) do nothing;

  if not found then
    raise exception 'nick_taken';
  end if;

  v_token := encode(gen_random_bytes(24), 'hex');
  insert into sessions (token, nick_lower) values (v_token, lower(p_nick));

  return json_build_object('token', v_token, 'nick', p_nick);
end;
$$;

-- ---------- вход ----------

create or replace function api_login(p_nick text, p_pass text)
returns json
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_hash  text;
  v_nick  text;
  v_token text;
begin
  select pass_hash, nick into v_hash, v_nick
    from users
   where nick_lower = lower(coalesce(p_nick, ''));

  if v_hash is null or v_hash <> crypt(coalesce(p_pass, ''), v_hash) then
    raise exception 'bad_credentials';
  end if;

  v_token := encode(gen_random_bytes(24), 'hex');
  insert into sessions (token, nick_lower) values (v_token, lower(v_nick));

  return json_build_object('token', v_token, 'nick', v_nick);
end;
$$;

-- ---------- выход ----------

create or replace function api_logout(p_token text)
returns text
language plpgsql security definer
set search_path = public, extensions
as $$
begin
  delete from sessions where token = p_token;
  return 'ok';
end;
$$;

-- ---------- удаление своей учётной записи ----------

create or replace function api_unregister(p_token text)
returns text
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_nl text;
begin
  select nick_lower into v_nl from sessions where token = p_token;
  if v_nl is null then
    raise exception 'auth_required';
  end if;
  delete from users where nick_lower = v_nl;   -- каскадом уходят сессии и очки
  return 'ok';
end;
$$;

-- ---------- сдача результата (ТОЛЬКО первая попытка!) ----------

create or replace function api_submit(p_token text, p_game text, p_score integer)
returns json
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_nl    text;
  v_rows  integer;
  v_first integer;
  v_total integer;
begin
  select nick_lower into v_nl from sessions where token = p_token;
  if v_nl is null then
    raise exception 'auth_required';
  end if;
  if p_game is null or p_game not in ('maze', 'hanoi', 'coins') then
    raise exception 'bad_game';
  end if;
  if p_score is null or p_score < 0 or p_score > 300 then
    raise exception 'bad_score';
  end if;

  -- если результат уже есть — запись НЕ происходит (первая попытка фиксируется навсегда)
  insert into scores (nick_lower, game, score)
  values (v_nl, p_game, p_score)
  on conflict (nick_lower, game) do nothing;
  get diagnostics v_rows = row_count;

  select coalesce(sum(score), 0)::integer into v_total
    from scores where nick_lower = v_nl;

  if v_rows > 0 then
    return json_build_object('saved', true, 'score', p_score, 'total', v_total);
  end if;

  select score into v_first from scores where nick_lower = v_nl and game = p_game;
  return json_build_object('saved', false, 'score', v_first, 'attempt', p_score, 'total', v_total);
end;
$$;

-- ---------- мои результаты ----------

create or replace function api_my_scores(p_token text)
returns json
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_nl     text;
  v_nick   text;
  v_scores json;
begin
  select s.nick_lower, u.nick into v_nl, v_nick
    from sessions s
    join users u on u.nick_lower = s.nick_lower
   where s.token = p_token;
  if v_nl is null then
    raise exception 'auth_required';
  end if;

  select coalesce(json_object_agg(game, score), '{}'::json)
    into v_scores
    from scores where nick_lower = v_nl;

  return json_build_object('nick', v_nick, 'scores', v_scores);
end;
$$;

-- ---------- таблица лидеров (публичная) ----------
-- Показывает ВСЕХ зарегистрированных игроков (без очков — с нулём),
-- сверху — по сумме очков. ORDER BY внутри подзапроса обязателен:
-- именно он отбирает реальный топ-10 до агрегации.

create or replace function api_leaderboard()
returns json
language sql security definer
set search_path = public, extensions
as $$
  select coalesce(json_agg(x order by x.total desc, x.nick asc), '[]'::json)
  from (
    select u.nick,
           coalesce(sum(s.score), 0)::integer as total,
           count(s.game)::integer             as games
      from users u
      left join scores s on s.nick_lower = u.nick_lower
     group by u.nick, u.nick_lower
     order by total desc, u.nick asc
     limit 10
  ) x;
$$;

-- ---------- полный рейтинг для «живого» сайта (все игроки + очки по играм) ----------
-- Отдельный сайт https://constant-user.github.io/algo-games-rating/ опрашивает
-- эту функцию каждые 2 секунды и показывает изменения в реальном времени:
-- кто пришёл, кто сколько набрал и в какой игре.

create or replace function api_rating()
returns json
language sql security definer
set search_path = public, extensions
as $$
  select coalesce(json_agg(x order by x.total desc, x.nick asc), '[]'::json)
  from (
    select u.nick,
           coalesce(sum(s.score), 0)::integer as total,
           count(s.game)::integer as games,
           coalesce(json_object_agg(s.game, s.score)
                     filter (where s.game is not null), '{}'::json) as scores
      from users u
      left join scores s on s.nick_lower = u.nick_lower
     group by u.nick, u.nick_lower
  ) x;
$$;

-- ---------- доступ для клиентов (anon-ключ сайта) ----------

grant execute on function api_register(text, text) to anon, authenticated, service_role;
grant execute on function api_login(text, text)     to anon, authenticated, service_role;
grant execute on function api_logout(text)          to anon, authenticated, service_role;
grant execute on function api_unregister(text)      to anon, authenticated, service_role;
grant execute on function api_submit(text, text, integer) to anon, authenticated, service_role;
grant execute on function api_my_scores(text)       to anon, authenticated, service_role;
grant execute on function api_leaderboard()         to anon, authenticated, service_role;
grant execute on function api_rating()              to anon, authenticated, service_role;

-- перезагрузить кэш схемы PostgREST
notify pgrst, 'reload schema';
