-- Budget becomes Million Challenge: one seat answers five drawn prize questions.
-- Keep old allocations and free the seats at the stations being converted.
update devices set role = 'guest', ready_at = null
where role = 'player1' and session_id in (select id from sessions where game_type = 'budget');
alter table sessions drop constraint if exists sessions_game_type_check;
update sessions set game_type = 'million' where game_type = 'budget';
alter table sessions add constraint sessions_game_type_check check (game_type in ('quiz', 'million'));

create table if not exists million_rounds (
  id uuid primary key default gen_random_uuid(),
  round_number bigint generated always as identity,
  session_id uuid not null references sessions (id) on delete cascade,
  player_name text not null,
  prizes integer[] not null,
  total integer not null default 0,
  completed_at timestamptz,
  player_device_id uuid
);

create index if not exists million_rounds_session on million_rounds (session_id, round_number desc);

-- One running round per station, enforced here so simultaneous starts cannot both win.
create unique index if not exists million_rounds_active on million_rounds (session_id)
  where completed_at is null;

-- The questions drawn for a round, copied so that editing the content cannot change a round in progress.
create table if not exists million_questions (
  round_id uuid not null references million_rounds (id) on delete cascade,
  position integer not null,
  prompt text not null,
  choices text[] not null,
  correct_choice integer not null,
  prize integer not null,
  -- Null until the question before it closes.
  opens_at timestamptz,
  answered_at timestamptz,
  player_choice integer,
  primary key (round_id, position)
);
