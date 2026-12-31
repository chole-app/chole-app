import { describe, expect, it } from "vitest";
import { dbAvailable, sqlRollback } from "./psql";

// rating_state().version (PERFORMANCE.md Step 3): it moves only when the cached ladder's data changes, so
// writes that don't call updateTag('ratings') don't make every request reload the snapshot.

const P1 = "30000000-0000-0000-0000-000000000001";
const P2 = "30000000-0000-0000-0000-000000000002";
const M1 = "40000000-0000-0000-0000-000000000001";
const M2 = "40000000-0000-0000-0000-000000000002";

const SETUP = `
insert into players (id, display_name) values ('${P1}', 'Version A'), ('${P2}', 'Version B');
insert into matches (id, player_a_id, player_b_id, submitted_by, best_of, sets_a, sets_b, status, played_on) values
  ('${M1}', '${P1}', '${P2}', null, 3, 2, 0, 'confirmed', '2026-12-01');
create temp table seen (v text);
create or replace function pg_temp.mark() returns void language sql as
  $$ delete from seen; insert into seen select rating_state()->>'version'; $$;
create or replace function pg_temp.moved() returns boolean language sql as
  $$ select (rating_state()->>'version') is distinct from (select v from seen); $$;
`;

/** Runs `step` and asserts whether the version moved. clock_timestamp() advances within the transaction. */
const check = (label: string, step: string, moves: boolean) => `
select pg_temp.mark();
${step};
do $$ begin assert pg_temp.moved() = ${moves}, '${label}: expected moved=${moves}'; end $$;`;

describe.skipIf(!dbAvailable())("rating_state version", () => {
  it("ignores writes outside the snapshot and moves for rating-relevant ones", () => {
    const out = sqlRollback(`${SETUP}
${check("pending insert", `insert into matches (id, player_a_id, player_b_id, submitted_by, best_of, sets_a, sets_b, status, played_on, auto_confirm_at)
  values ('${M2}', '${P1}', '${P2}', '${P1}', 3, 2, 1, 'pending', '2026-12-02', now() + interval '1 day')`, false)}
${check("pending edit", `update matches set sets_b = 0 where id = '${M2}'`, false)}
${check("dispute", `update matches set status = 'disputed' where id = '${M2}'`, false)}
${check("text size", `update players set text_size = 2 where id = '${P1}'`, false)}
${check("language", `update players set preferred_lang = 'en' where id = '${P1}'`, false)}
${check("last best of", `update players set last_best_of = 5 where id = '${P1}'`, false)}
${check("role", `update players set role = 'admin' where id = '${P1}'`, false)}
${check("confirm", `update matches set status = 'confirmed' where id = '${M2}'`, true)}
${check("edit confirmed", `update matches set sets_b = 1 where id = '${M2}'`, true)}
${check("void", `update matches set status = 'voided' where id = '${M2}'`, true)}
${check("unvoid", `update matches set status = 'confirmed' where id = '${M2}'`, true)}
${check("delete confirmed", `delete from matches where id = '${M2}'`, true)}
${check("insert confirmed", `insert into matches (player_a_id, player_b_id, best_of, sets_a, sets_b, status, played_on)
  values ('${P1}', '${P2}', 3, 2, 0, 'confirmed', '2026-12-03')`, true)}
${check("name edit", `update players set display_name = 'Version A2' where id = '${P1}'`, true)}
${check("photo", `update players set avatar_version = avatar_version + 1 where id = '${P1}'`, true)}
${check("deactivate", `update players set status = 'deactivated' where id = '${P2}'`, true)}
${check("club staff", `update players set club_staff = true where id = '${P1}'`, true)}
${check("new player", `insert into players (display_name) values ('Version C')`, true)}
${check("club setting", `update club_settings set provisional_matches = provisional_matches`, true)}
${check("confirm hours loser", `update club_settings set confirm_hours_loser = confirm_hours_loser`, true)}
${check("confirm hours winner", `update club_settings set confirm_hours_winner = confirm_hours_winner`, true)}
${check("dispute hours", `update club_settings set dispute_hours = dispute_hours`, true)}
select 'ok';`);
    expect(out.trim().split("\n").at(-1)).toBe("ok");
  });
});
