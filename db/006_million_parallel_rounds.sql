-- A station can host independent rounds. Each device can only have one unfinished round.
drop index if exists million_rounds_active;
create unique index million_rounds_active_device on million_rounds (player_device_id)
  where completed_at is null and player_device_id is not null;

create index million_rounds_device_latest on million_rounds (session_id, player_device_id, round_number desc);
