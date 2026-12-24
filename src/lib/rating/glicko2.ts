// Pure Glicko-2 math (Glickman 2013), one match per update (PLAN.md §5).
// Everything here works on the internal Glicko-2 scale: mu = (r - 1500) / SCALE, phi = RD / SCALE.

export const SCALE = 173.7178;
export const INITIAL_RATING = 1500;
/** Default RD of a new player; the club's value is in club_settings (admin). */
export const INITIAL_RD = 350;
/** RD never grows past this while a player is idle, whatever new players start at. */
export const MAX_RD = 350;
export const INITIAL_SIGMA = 0.06;
export const TAU = 0.5;
const EPSILON = 1e-6;
export const MAX_PHI = MAX_RD / SCALE;

export interface Glicko {
  mu: number;
  phi: number;
  sigma: number;
}

/** A new player. `rating` and `rd` are the club's starting values (club_settings); the scale stays anchored at 1500. */
export const initialGlicko = (rating = INITIAL_RATING, rd = INITIAL_RD): Glicko => ({
  mu: (rating - INITIAL_RATING) / SCALE,
  phi: rd / SCALE,
  sigma: INITIAL_SIGMA,
});

export const toRating = (g: Glicko) => INITIAL_RATING + SCALE * g.mu;
export const toRd = (g: Glicko) => SCALE * g.phi;

/** Idle-period step: one rating period per day, phi² += days·sigma², capped at MAX_RD. */
export function applyIdleDays(g: Glicko, days: number): Glicko {
  const d = Math.max(0, days);
  if (d === 0) return g;
  return { ...g, phi: Math.min(MAX_PHI, Math.sqrt(g.phi ** 2 + d * g.sigma ** 2)) };
}

const gFn = (phi: number) => 1 / Math.sqrt(1 + (3 * phi ** 2) / Math.PI ** 2);

/**
 * One Glicko-2 update for `p` after a match against `opp` with score 1 (win) or 0 (loss).
 * `weight` is how much the result counts: 1 is one match; 1.5 counts like one and a half (longer formats).
 */
export function update(p: Glicko, opp: Glicko, score: 0 | 1, weight = 1): Glicko {
  const g = gFn(opp.phi);
  const E = 1 / (1 + Math.exp(-g * (p.mu - opp.mu)));
  const v = 1 / (weight * g ** 2 * E * (1 - E));
  const delta = v * weight * g * (score - E);
  const a = Math.log(p.sigma ** 2);
  const phi2 = p.phi ** 2;

  const f = (x: number) => {
    const ex = Math.exp(x);
    return (ex * (delta ** 2 - phi2 - v - ex)) / (2 * (phi2 + v + ex) ** 2) - (x - a) / TAU ** 2;
  };

  // Illinois algorithm for the new volatility.
  let A = a;
  let B: number;
  if (delta ** 2 > phi2 + v) {
    B = Math.log(delta ** 2 - phi2 - v);
  } else {
    let k = 1;
    while (f(a - k * TAU) < 0) k++;
    B = a - k * TAU;
  }
  let fA = f(A);
  let fB = f(B);
  while (Math.abs(B - A) > EPSILON) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA /= 2;
    }
    B = C;
    fB = fC;
  }
  const sigma = Math.exp(A / 2);
  const phiStar = Math.sqrt(phi2 + sigma ** 2);
  const phi = 1 / Math.sqrt(1 / phiStar ** 2 + 1 / v);
  const mu = p.mu + phi ** 2 * weight * g * (score - E);
  return { mu, phi, sigma };
}
