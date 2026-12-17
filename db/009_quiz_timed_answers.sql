-- Keep matches already in progress on the rules they started with.
alter table matches add column timed_answers boolean not null default false;

create table match_answers (
  match_id uuid not null,
  position integer not null,
  player_id text not null,
  correct boolean not null,
  submitted_at timestamptz not null,
  primary key (match_id, position, player_id),
  foreign key (match_id, position) references match_questions (match_id, position) on delete cascade,
  foreign key (match_id, player_id) references match_players (match_id, player_id) on delete cascade
);
