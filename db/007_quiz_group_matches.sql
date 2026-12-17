-- Store the full roster while retaining the recorded players and scores of earlier matches.
alter table matches alter column player1_name drop not null, alter column player2_name drop not null;
alter table match_questions drop constraint if exists match_questions_scorer_check;

create table match_players (
  match_id uuid not null references matches (id) on delete cascade,
  player_id text not null,
  device_id uuid,
  name text not null,
  score integer not null default 0,
  connected_until timestamptz,
  primary key (match_id, player_id),
  unique (match_id, device_id)
);

create index match_players_device on match_players (device_id, match_id) where device_id is not null;

insert into match_players (match_id, player_id, device_id, name, score, connected_until)
select m.id, player.id, player.device_id, player.name, player.score, player.connected_until
from matches m
cross join lateral (values
  ('player1', m.player1_device_id, m.player1_name, m.player1_score, m.player1_connected_until),
  ('player2', m.player2_device_id, m.player2_name, m.player2_score, m.player2_connected_until)
) as player(id, device_id, name, score, connected_until)
where player.name is not null;

-- Copy writes from the previous deployment during rollout, and support legacy match imports.
create function copy_legacy_match_players() returns trigger language plpgsql as $$
begin
  insert into match_players (match_id, player_id, device_id, name, score, connected_until)
  select new.id, player.id, player.device_id, player.name, player.score, player.connected_until
  from (values
    ('player1', new.player1_device_id, new.player1_name, new.player1_score, new.player1_connected_until),
    ('player2', new.player2_device_id, new.player2_name, new.player2_score, new.player2_connected_until)
  ) as player(id, device_id, name, score, connected_until)
  where player.name is not null
  on conflict (match_id, player_id) do update set
    device_id = excluded.device_id,
    name = excluded.name,
    score = excluded.score,
    connected_until = excluded.connected_until;
  return new;
end;
$$;

create trigger match_legacy_player_write
after insert or update of player1_name, player2_name, player1_device_id, player2_device_id,
  player1_score, player2_score, player1_connected_until, player2_connected_until on matches
for each row execute function copy_legacy_match_players();
