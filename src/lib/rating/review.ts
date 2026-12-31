import { addDays, monthOf } from "../dates";
import { HOT_STREAK_MIN, monthHighlights } from "./awards";
import { type RatedMatch, type ReplayPlayer, type ReplayResult, replay, withNow } from "./replay";

export type ReviewKind = "week" | "month";

export const WEEKLY_MOST_IMPROVED_MIN_MATCHES = 2;
export const WEEKLY_GIANT_KILLER_MIN_GAP = 50;

export interface ReviewPeriod {
  kind: ReviewKind;
  start: string; // 'YYYY-MM-DD'
  end: string; // 'YYYY-MM-DD'
  isInProgress: boolean;
}

export interface ReviewHighlightAward {
  playerId: string;
  /** Rating gain (mostImproved), match count (mostActive), or rating gap beaten (giantKiller). */
  value: number;
  matchId?: string;
  opponentId?: string;
}

export interface ReviewHighlights {
  mostImproved: ReviewHighlightAward | null;
  mostActive: ReviewHighlightAward | null;
  giantKiller: ReviewHighlightAward | null;
}

export interface ReviewLadderRow {
  rank: number;
  playerId: string;
  rating: number;
  /** Positive = moved up; negative = moved down; null = newly established in this period. */
  rankDelta: number | null;
  ratingDelta: number;
  matches: number;
  wins: number;
  losses: number;
  streak: number;
}

export interface ReviewMover {
  playerId: string;
  delta: number;
  matches: number;
  wins: number;
}

export interface ReviewStreak {
  playerId: string;
  streak: number;
  rating: number;
}

export interface ReviewData {
  period: ReviewPeriod;
  matchesCount: number;
  setsCount: number;
  activePlayersCount: number;
  highlights: ReviewHighlights;
  topLadder: ReviewLadderRow[];
  topMovers: ReviewMover[];
  hotStreaks: ReviewStreak[];
}

interface PlayerPeriodStats {
  playerId: string;
  name: string;
  matches: number;
  wins: number;
  losses: number;
  delta: number;
  ratedBeforePeriod: number;
}

/**
 * Computes a complete Weekly or Monthly review snapshot from the club's replay state and rated matches.
 * Historical periods replay up to `period.end` so rank and rating deltas reflect the period itself.
 */
export function buildReview(
  result: ReplayResult,
  players: readonly ReplayPlayer[],
  ratedMatches: readonly RatedMatch[],
  period: { kind: ReviewKind; start: string; end: string; today: string },
): ReviewData {
  const { kind, start, end, today } = period;
  const inPeriod = ratedMatches.filter((m) => m.playedOn >= start && m.playedOn <= end);
  const matchesCount = inPeriod.length;
  let setsCount = 0;
  const activeIds = new Set<string>();
  for (const m of inPeriod) {
    setsCount += m.setsA + m.setsB;
    activeIds.add(m.playerA);
    activeIds.add(m.playerB);
  }

  const allIds = Object.keys(result.players);
  const asOfEnd = end < today ? end : today;
  const endResult =
    end >= today
      ? result
      : replay(
          allIds,
          ratedMatches.filter((m) => m.playedOn <= end),
          result.rules,
        );
  const startResult = replay(
    allIds,
    ratedMatches.filter((m) => m.playedOn < start),
    result.rules,
  );

  const ladderEnd = withNow(endResult, players, asOfEnd);
  const ladderStart = withNow(startResult, players, addDays(start, -1));
  const startRanks = new Map<string, number>();
  for (const e of ladderStart) {
    if (e.section === "established" && e.rank !== null) startRanks.set(e.id, e.rank);
  }

  const statsById = new Map<string, PlayerPeriodStats>();
  let weeklyGiant: (ReviewHighlightAward & { playedOn: string; name: string }) | null = null;

  for (const p of players) {
    if (p.status !== "active") continue;
    const s = endResult.players[p.id];
    if (!s) continue;
    const inP = s.history.filter((h) => h.playedOn >= start && h.playedOn <= end);
    if (inP.length === 0) continue;

    const first = inP[0];
    const last = inP[inP.length - 1];
    statsById.set(p.id, {
      playerId: p.id,
      name: p.name,
      matches: inP.length,
      wins: inP.filter((h) => h.won).length,
      losses: inP.filter((h) => !h.won).length,
      delta: last.ratingAfter - first.ratingBefore,
      ratedBeforePeriod: first.ratedCount - 1,
    });

    // Club staff get no highlights (monthHighlights does the same for months).
    if (kind === "week" && !p.staff) {
      for (const h of inP) {
        if (!h.won) continue;
        const opp = endResult.players[h.opponentId]?.history.find((x) => x.matchId === h.matchId);
        if (!opp) continue;
        const gap = opp.ratingBefore - h.ratingBefore;
        if (gap < WEEKLY_GIANT_KILLER_MIN_GAP) continue;
        if (
          !weeklyGiant ||
          gap > weeklyGiant.value ||
          (gap === weeklyGiant.value &&
            (h.playedOn > weeklyGiant.playedOn || (h.playedOn === weeklyGiant.playedOn && p.name < weeklyGiant.name)))
        ) {
          weeklyGiant = {
            playerId: p.id,
            value: gap,
            matchId: h.matchId,
            opponentId: h.opponentId,
            playedOn: h.playedOn,
            name: p.name,
          };
        }
      }
    }
  }

  const statsList = [...statsById.values()];
  const staff = new Set(players.filter((p) => p.staff).map((p) => p.id));

  let highlights: ReviewHighlights;
  if (kind === "month") {
    const mh = monthHighlights(endResult, players, monthOf(start), { excludeDeactivated: true });
    let giantOpponentId: string | undefined;
    if (mh.giantKiller?.matchId) {
      giantOpponentId = endResult.players[mh.giantKiller.playerId]?.history.find(
        (h) => h.matchId === mh.giantKiller?.matchId,
      )?.opponentId;
    }
    highlights = {
      mostImproved: mh.mostImproved
        ? { playerId: mh.mostImproved.playerId, value: mh.mostImproved.value }
        : null,
      mostActive: mh.mostActive ? { playerId: mh.mostActive.playerId, value: mh.mostActive.value } : null,
      giantKiller: mh.giantKiller
        ? {
            playerId: mh.giantKiller.playerId,
            value: mh.giantKiller.value,
            matchId: mh.giantKiller.matchId,
            opponentId: giantOpponentId,
          }
        : null,
    };
  } else {
    const improved = statsList
      .filter(
        (r) =>
          !staff.has(r.playerId) &&
          r.ratedBeforePeriod >= endResult.rules.provisionalMatches &&
          r.matches >= WEEKLY_MOST_IMPROVED_MIN_MATCHES &&
          r.delta > 0,
      )
      .sort((a, b) => b.delta - a.delta || b.matches - a.matches || a.name.localeCompare(b.name))[0];

    const active = statsList
      .filter((r) => r.matches >= 1 && !staff.has(r.playerId))
      .sort((a, b) => b.matches - a.matches || b.wins - a.wins || a.name.localeCompare(b.name))[0];

    highlights = {
      mostImproved: improved ? { playerId: improved.playerId, value: improved.delta } : null,
      mostActive: active ? { playerId: active.playerId, value: active.matches } : null,
      giantKiller: weeklyGiant
        ? {
            playerId: weeklyGiant.playerId,
            value: weeklyGiant.value,
            matchId: weeklyGiant.matchId,
            opponentId: weeklyGiant.opponentId,
          }
        : null,
    };
  }

  const topLadder: ReviewLadderRow[] = ladderEnd
    .filter((e) => e.section === "established" && e.rank !== null)
    .slice(0, 5)
    .map((e) => {
      const st = statsById.get(e.id);
      const startRank = startRanks.get(e.id);
      return {
        rank: e.rank!,
        playerId: e.id,
        rating: e.rating,
        rankDelta: startRank !== undefined ? startRank - e.rank! : null,
        ratingDelta: st?.delta ?? 0,
        matches: st?.matches ?? 0,
        wins: st?.wins ?? 0,
        losses: st?.losses ?? 0,
        streak: e.streak,
      };
    });

  const topMovers: ReviewMover[] = statsList
    .filter((r) => Math.round(r.delta) > 0)
    .sort((a, b) => b.delta - a.delta || b.matches - a.matches || a.name.localeCompare(b.name))
    .slice(0, 3)
    .map((r) => ({
      playerId: r.playerId,
      delta: r.delta,
      matches: r.matches,
      wins: r.wins,
    }));

  const hotStreaks: ReviewStreak[] = ladderEnd
    .filter((e) => statsById.has(e.id) && e.streak >= HOT_STREAK_MIN)
    .sort((a, b) => b.streak - a.streak || b.rating - a.rating || a.name.localeCompare(b.name))
    .slice(0, 3)
    .map((e) => ({
      playerId: e.id,
      streak: e.streak,
      rating: e.rating,
    }));

  return {
    period: {
      kind,
      start,
      end,
      isInProgress: end >= today,
    },
    matchesCount,
    setsCount,
    activePlayersCount: activeIds.size,
    highlights,
    topLadder,
    topMovers,
    hotStreaks,
  };
}
