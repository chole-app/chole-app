import { describe, expect, it } from "vitest";
import { dbAvailable, sqlRollback } from "./psql";

// merge_players (PLAN.md §7) against the real schema, inside a rolled-back transaction.

const SETUP = `
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'src@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'tgt@example.test', 'authenticated', 'authenticated');
insert into players (id, display_name, role, email, auth_user_id, avatar_path, avatar_version) values
  ('10000000-0000-0000-0000-000000000001', 'Source', 'admin', 'src@example.test', '00000000-0000-0000-0000-0000000000a1', 'players/src.webp', 3),
  ('10000000-0000-0000-0000-000000000002', 'Target', 'player', null, null, null, 0),
  ('10000000-0000-0000-0000-000000000003', 'Other',  'player', null, null, null, 0),
  ('10000000-0000-0000-0000-000000000004', 'Older dup', 'player', null, null, null, 0),
  ('10000000-0000-0000-0000-000000000099', 'Actor', 'admin', null, null, null, 0);
update players set merged_into = '10000000-0000-0000-0000-000000000001', status = 'deactivated'
  where id = '10000000-0000-0000-0000-000000000004';
insert into matches (id, player_a_id, player_b_id, submitted_by, best_of, sets_a, sets_b, status, played_on) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', null, 5, 3, 1, 'confirmed', '2026-12-01'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 5, 3, 2, 'confirmed', '2026-12-02'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 3, 2, 0, 'confirmed', '2026-12-03');
insert into external_results (player_id, opponent_name, won, sets_for, sets_against, played_on, legacy_result_id) values
  ('10000000-0000-0000-0000-000000000001', 'X', true, 3, 0, '2026-01-01', 'r1'),
  ('10000000-0000-0000-0000-000000000001', 'Y', false, 0, 3, '2026-01-02', 'r2'),
  ('10000000-0000-0000-0000-000000000002', 'X', true, 3, 0, '2026-01-01', 'r1');
`;

describe.skipIf(!dbAvailable())("merge_players", () => {
  it("voids matches between the two, moves everything else, moves the login and keeps admin", () => {
    const out = sqlRollback(`${SETUP}
select merge_players('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000099');
do $$
declare s players; t players;
begin
  select * into s from players where id = '10000000-0000-0000-0000-000000000001';
  select * into t from players where id = '10000000-0000-0000-0000-000000000002';
  -- match between them: voided, ids NOT rewritten
  assert (select status from matches where id = '20000000-0000-0000-0000-000000000001') = 'voided', 'between-match not voided';
  assert (select player_a_id from matches where id = '20000000-0000-0000-0000-000000000001') = s.id, 'between-match ids rewritten';
  -- other matches move, both sides and submitted_by
  assert (select player_a_id from matches where id = '20000000-0000-0000-0000-000000000002') = t.id, 'a side not moved';
  assert (select submitted_by from matches where id = '20000000-0000-0000-0000-000000000002') = t.id, 'submitted_by not moved';
  assert (select player_b_id from matches where id = '20000000-0000-0000-0000-000000000003') = t.id, 'b side not moved';
  -- external results: duplicate r1 kept once, r2 moved, none left on source
  assert (select count(*) from external_results where player_id = t.id) = 2, 'external results not merged';
  assert (select count(*) from external_results where player_id = s.id) = 0, 'external results left on source';
  -- login + email move, admin role kept, photo inherited with a bumped version
  assert t.auth_user_id = '00000000-0000-0000-0000-0000000000a1', 'login not moved';
  assert t.email = 'src@example.test', 'email not moved';
  assert t.role = 'admin', 'admin role lost';
  assert t.avatar_path = 'players/src.webp' and t.avatar_version = 4, 'photo fallback wrong';
  -- source retired; chain re-pointed
  assert s.merged_into = t.id and s.status = 'deactivated' and s.auth_user_id is null and s.email is null, 'source not retired';
  assert (select merged_into from players where id = '10000000-0000-0000-0000-000000000004') = t.id, 'chain not re-pointed';
  assert (select count(*) from admin_actions where action = 'merge_players' and target_id = t.id) = 1, 'no audit row';
end $$;
select 'ok';`);
    expect(out.trim().split("\n").at(-1)).toBe("ok");
  });

  it("keeps the target's own photo when it has one", () => {
    const out = sqlRollback(`${SETUP}
update players set avatar_path = 'players/tgt.webp', avatar_version = 7 where id = '10000000-0000-0000-0000-000000000002';
select merge_players('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000099');
select avatar_path || ':' || avatar_version from players where id = '10000000-0000-0000-0000-000000000002';`);
    expect(out.trim().split("\n").at(-1)).toBe("players/tgt.webp:7");
  });

  it("moves follows both ways, without duplicates or self-follows", () => {
    const out = sqlRollback(`${SETUP}
insert into follows (follower_id, followed_id) values
  ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003'),
  ('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003'),
  ('10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001');
select merge_players('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000099');
select 'f:' || string_agg(right(follower_id::text, 1) || '>' || right(followed_id::text, 1), ',' order by follower_id) from follows
  where follower_id::text like '10000000-%';`);
    expect(out.trim().split("\n").at(-1)).toBe("f:2>3,3>2");
  });

  it("keeps club staff when the merged profile was staff", () => {
    const out = sqlRollback(`${SETUP}
update players set club_staff = true where id = '10000000-0000-0000-0000-000000000001';
select merge_players('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000099');
select 'staff:' || club_staff from players where id = '10000000-0000-0000-0000-000000000002';`);
    expect(out.trim().split("\n").at(-1)).toBe("staff:true");
  });

  it("refuses when both profiles have logins", () => {
    expect(() =>
      sqlRollback(`${SETUP}
update players set auth_user_id = '00000000-0000-0000-0000-0000000000a2' where id = '10000000-0000-0000-0000-000000000002';
select merge_players('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000099');`),
    ).toThrow(/both profiles have logins/);
  });

  it("refuses merging a player into themself or into a merged-away player", () => {
    expect(() =>
      sqlRollback(`${SETUP}
select merge_players('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000099');`),
    ).toThrow(/same player/);
    expect(() =>
      sqlRollback(`${SETUP}
select merge_players('10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000099');`),
    ).toThrow(/merged away/);
  });
});

describe.skipIf(!dbAvailable())("schema constraints", () => {
  it.each([
    ["self match", "insert into matches (player_a_id, player_b_id, best_of, sets_a, sets_b, status, played_on) select id, id, 5, 3, 1, 'confirmed', '2026-12-01' from players limit 1"],
    ["impossible score", "insert into matches (player_a_id, player_b_id, best_of, sets_a, sets_b, status, played_on) select a.id, b.id, 5, 3, 3, 'confirmed', '2026-12-01' from players a, players b where a.id <> b.id limit 1"],
    ["mixed-case email", "insert into players (display_name, email) values ('X', 'Mixed@Example.test')"],
    ["bad phone", "insert into players (display_name, phone) values ('X', '054-1234567')"],
    ["pending without deadline", "insert into matches (player_a_id, player_b_id, best_of, sets_a, sets_b, status, played_on) select a.id, b.id, 5, 3, 1, 'pending', '2026-12-01' from players a, players b where a.id <> b.id limit 1"],
  ])("rejects %s", (_, sql) => {
    expect(() => sqlRollback(`${sql};`)).toThrow(/violates check constraint/);
  });
});
