import { getMe } from "@/server/auth";
import { getLadder } from "@/server/queries";
import { RankMovedCard } from "./rank-moved-card";

/** "Your rank moved" (shown once per change, on this device). Wrap in <Suspense fallback={null}>. */
export async function RankMoved() {
  const [me, { ladder, byId, result }] = await Promise.all([getMe(), getLadder()]);
  if (!me || me.status !== "active") return null;
  const mine = ladder.find((e) => e.id === me.id);
  if (!mine) return null;
  const established = ladder.filter((e) => e.section === "established");
  const names = Object.fromEntries(
    established.map((e) => [e.id, { displayName: byId[e.id].displayName, displayNameHe: byId[e.id].displayNameHe }]),
  );
  return (
    <RankMovedCard
      me={me.id}
      now={{ rated: mine.rated, rating: mine.rating, rank: mine.rank, order: established.map((e) => e.id), provisionalMatches: result.rules.provisionalMatches }}
      names={names}
    />
  );
}
