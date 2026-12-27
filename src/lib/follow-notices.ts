// Who hears what when a match is confirmed. Pure, so it can be unit-tested.

export interface FollowRow {
  followerId: string;
  followedId: string;
}

export interface FollowNotice {
  /** The followed player the message is about, and who they played. */
  about: string;
  opponent: string;
  won: boolean;
  recipients: string[];
}

/**
 * One message per follower and match: whoever follows both players hears the winner's side only.
 * The two players themselves get nothing (they have their own match notifications).
 */
export function followNotices(match: { a: string; b: string; setsA: number; setsB: number }, follows: readonly FollowRow[]): FollowNotice[] {
  const [winner, loser] = match.setsA > match.setsB ? [match.a, match.b] : [match.b, match.a];
  const followersOf = (id: string) =>
    new Set(follows.filter((f) => f.followedId === id && f.followerId !== winner && f.followerId !== loser).map((f) => f.followerId));
  const ofWinner = followersOf(winner);
  const ofLoser = [...followersOf(loser)].filter((id) => !ofWinner.has(id));
  return [
    { about: winner, opponent: loser, won: true, recipients: [...ofWinner] },
    { about: loser, opponent: winner, won: false, recipients: ofLoser },
  ].filter((n) => n.recipients.length > 0);
}
