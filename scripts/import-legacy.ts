/**
 * Import of the club's earlier match history (PLAN.md §6). INSERT-ONLY: never updates or deletes an existing row or file,
 * except filling still-empty name_he (data/legacy/roster.csv) and email / phone (data/legacy/contacts.csv).
 *
 * data/legacy/ is gitignored (the repo is public); contacts.csv there is: legacy_id,email,phone
 *
 *   npm run import:legacy                        # uses .env.local (local Supabase)
 *   npm run import:legacy -- --bootstrap-admin   # also set role=admin for BOOTSTRAP_ADMIN_EMAILS
 *   npm run import:legacy -- --dry-run           # print what would happen
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { normalizeEmail, normalizePhone, parseCsv } from "../src/lib/contact";
import {
  cleanName,
  gameScores,
  gamesWon,
  inferBestOf,
  selectRoster,
  type LegacyMatch,
  type LegacyPlayer,
} from "../src/lib/legacy-roster";

const ROOT = join(__dirname, "..");
const DATA = join(ROOT, "data", "legacy");
const args = new Set(process.argv.slice(2));
const DRY = args.has("--dry-run");
const BOOTSTRAP = args.has("--bootstrap-admin");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key)
  throw new Error(
    "NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set (see .env.local)",
  );
const db = createClient(url, key, { auth: { persistSession: false } });

const adminEmails = new Set(
  (process.env.BOOTSTRAP_ADMIN_EMAILS ?? "")
    .split(",")
    .map(normalizeEmail)
    .filter(Boolean),
);

const must = <T>(
  r: { data: T | null; error: { message: string } | null },
  what: string,
): T => {
  if (r.error || r.data === null)
    throw new Error(`${what}: ${r.error?.message ?? "no data"}`);
  return r.data;
};

async function main() {
  const players = JSON.parse(
    readFileSync(join(DATA, "players.json"), "utf8"),
  ) as (LegacyPlayer & {
    avatar_file: string | null;
  })[];
  const matches = JSON.parse(
    readFileSync(join(DATA, "matches.json"), "utf8"),
  ) as LegacyMatch[];
  const rosterCsv = parseCsv(
    readFileSync(join(DATA, "roster.csv"), "utf8"),
  );
  // Emails and phones are private: they live only in the gitignored data/legacy/contacts.csv.
  const contactsPath = join(DATA, "contacts.csv");
  const contacts = existsSync(contactsPath)
    ? parseCsv(readFileSync(contactsPath, "utf8"))
    : [];
  const contactOf = new Map(contacts.map((r) => [r.legacy_id, r]));
  const extra = new Map<string, Record<string, string>>(
    rosterCsv.map((r) => {
      const c = contactOf.get(r.legacy_id);
      return [
        r.legacy_id,
        { ...r, email: c?.email ?? "", phone: c?.phone ?? "" },
      ];
    }),
  );
  const roster = selectRoster(players, matches);
  const rosterPlayers = players.filter((p) => roster.has(p.legacyId));

  const summary: Record<string, number> = {};
  const bump = (k: string, n = 1) => (summary[k] = (summary[k] ?? 0) + n);

  // ---------------------------------------------------------------- players
  const existing = must(
    await db
      .from("players")
      .select("id, legacy_id, display_name_he, email, phone, role"),
    "read players",
  );
  const bySpx = new Map(
    existing
      .filter((p) => p.legacy_id)
      .map((p) => [p.legacy_id as string, p]),
  );

  const toInsert = [];
  for (const p of rosterPlayers) {
    if (bySpx.has(p.legacyId)) continue;
    const x = extra.get(p.legacyId);
    const email = x?.email ? normalizeEmail(x.email) : null;
    const phone = x?.phone ? normalizePhone(x.phone) : null;
    if (x?.phone && !phone)
      console.warn(
        `  ! ${p.legacyId}: can't parse phone "${x.phone}", skipped`,
      );
    toInsert.push({
      legacy_id: p.legacyId,
      display_name: x?.name_en || cleanName(p.firstName, p.lastName),
      display_name_he: x?.name_he || null,
      email,
      phone,
      role: email && adminEmails.has(email) ? "admin" : "player",
    });
  }
  const newSpx = new Set(toInsert.map((p) => p.legacy_id));
  if (toInsert.length && !DRY) {
    const r = await db
      .from("players")
      .upsert(toInsert, { onConflict: "legacy_id", ignoreDuplicates: true });
    if (r.error) throw new Error(`insert players: ${r.error.message}`);
  }
  bump("players inserted", toInsert.length);
  bump("players already present", rosterPlayers.length - toInsert.length);

  // Fill still-empty name_he / email / phone on existing players (never overwrite).
  for (const p of existing) {
    const x = p.legacy_id ? extra.get(p.legacy_id) : undefined;
    if (!x) continue;
    const patch: Record<string, string> = {};
    if (!p.display_name_he && x.name_he) patch.display_name_he = x.name_he;
    if (!p.email && x.email) patch.email = normalizeEmail(x.email);
    const phone = x.phone ? normalizePhone(x.phone) : null;
    if (!p.phone && phone) patch.phone = phone;
    if (!Object.keys(patch).length) continue;
    bump(`filled empty fields`);
    if (DRY) continue;
    const r = await db.from("players").update(patch).eq("id", p.id);
    if (r.error)
      console.warn(
        `  ! ${p.legacy_id}: could not fill ${Object.keys(patch).join(", ")}: ${r.error.message}`,
      );
  }

  if (BOOTSTRAP && adminEmails.size && !DRY) {
    const r = must(
      await db
        .from("players")
        .update({ role: "admin" })
        .in("email", [...adminEmails])
        .select("display_name"),
      "bootstrap admins",
    );
    console.log(
      `  admins: ${r.map((p) => p.display_name).join(", ") || "(no player has those emails yet)"}`,
    );
  }

  if (DRY) {
    console.log("dry run:", summary);
    return;
  }

  const all = must(
    await db.from("players").select("id, legacy_id, avatar_path"),
    "re-read players",
  );
  const idOf = new Map(
    all
      .filter((p) => p.legacy_id)
      .map((p) => [p.legacy_id as string, p.id as string]),
  );

  // ---------------------------------------------------------------- matches + external results
  const matchRows = [];
  const externalRows = [];
  for (const m of matches) {
    const g = gamesWon(m);
    const winnerIn = roster.has(m.winner_id);
    const loserIn = roster.has(m.loser_id);
    const createdAt = m.created_at ?? `${m.date}T12:00:00.000Z`;
    if (winnerIn && loserIn) {
      matchRows.push({
        player_a_id: idOf.get(m.winner_id),
        player_b_id: idOf.get(m.loser_id),
        submitted_by: null,
        best_of: inferBestOf(g.winner),
        sets_a: g.winner,
        sets_b: g.loser,
        game_scores: gameScores(m, true),
        status: "confirmed",
        confirm_source: "import",
        played_on: m.date,
        confirmed_at: createdAt,
        created_at: createdAt,
        legacy_result_id: m.result_id,
      });
    } else if (winnerIn || loserIn) {
      const won = winnerIn;
      externalRows.push({
        player_id: idOf.get(won ? m.winner_id : m.loser_id),
        opponent_name: won ? m.loser_name.trim() : m.winner_name.trim(),
        opponent_legacy_id: won ? m.loser_id : m.winner_id,
        won,
        sets_for: won ? g.winner : g.loser,
        sets_against: won ? g.loser : g.winner,
        game_scores: gameScores(m, won),
        event_name: m.event_name,
        played_on: m.date,
        legacy_result_id: m.result_id,
      });
    }
  }
  const insertedMatches = must(
    await db
      .from("matches")
      .upsert(matchRows, {
        onConflict: "legacy_result_id",
        ignoreDuplicates: true,
      })
      .select("id"),
    "insert matches",
  );
  bump("matches inserted", insertedMatches.length);
  bump("matches already present", matchRows.length - insertedMatches.length);

  const insertedExternal = must(
    await db
      .from("external_results")
      .upsert(externalRows, {
        onConflict: "player_id,legacy_result_id",
        ignoreDuplicates: true,
      })
      .select("id"),
    "insert external results",
  );
  bump("external results inserted", insertedExternal.length);
  bump(
    "external results already present",
    externalRows.length - insertedExternal.length,
  );

  // ---------------------------------------------------------------- avatars (new players only)
  for (const p of rosterPlayers) {
    if (!newSpx.has(p.legacyId)) continue;
    if (!p.avatar_file) continue; // players without a real photo have none
    const src = join(DATA, p.avatar_file);
    if (!existsSync(src)) continue;
    const id = idOf.get(p.legacyId)!;
    const path = `players/${id}.webp`;
    // Center-crop to a square (e.g. Ben Behar's 932x2048 portrait) and resize to 256 px WebP.
    const webp = await sharp(src)
      .rotate()
      .resize(256, 256, { fit: "cover", position: "attention" })
      .webp({ quality: 82 })
      .toBuffer();
    const up = await db.storage
      .from("avatars")
      .upload(path, webp, { contentType: "image/webp", upsert: false, cacheControl: "31536000" }); // a year: URLs carry ?v=
    if (up.error) {
      console.warn(
        `  ! ${p.legacyId}: avatar upload failed: ${up.error.message}`,
      );
      continue;
    }
    const set = await db
      .from("players")
      .update({ avatar_path: path, avatar_version: 1 })
      .eq("id", id);
    if (set.error) throw new Error(`set avatar: ${set.error.message}`);
    bump("avatars uploaded");
  }

  console.log("Import done:");
  for (const [k, v] of Object.entries(summary))
    console.log(`  ${k.padEnd(34)} ${v}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
