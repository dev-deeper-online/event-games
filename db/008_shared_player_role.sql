-- Players are identified by their device, with legacy roles kept for existing sessions.
alter table devices drop constraint devices_role_check;
alter table devices add constraint devices_role_check
  check (role in ('display', 'player', 'player1', 'player2', 'guest'));
