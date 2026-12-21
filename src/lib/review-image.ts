import { formatDay, type Dict, type Locale, nameIn } from "./i18n";
import type { ReviewData } from "./rating/review";
import { SITE_URL } from "./site";

export type ReviewTheme = "dark" | "light";

export interface ReviewPlayerInfo {
  id: string;
  displayName: string;
  displayNameHe: string | null;
  avatarUrl: string | null;
}

export interface ReviewPayload {
  review: ReviewData;
  players: Record<string, ReviewPlayerInfo>;
}

export interface RenderedReview {
  blob: Blob;
  url: string;
  filename: string;
}

const W = 1080;
const H = 1350;
const PAD = 56;
const GAP = 20;
const INNER_W = W - PAD * 2;

const AVATAR_COLORS = ["#df8928", "#59b47d", "#32604d", "#c6b96b", "#529bb1", "#b8613a", "#7a6bb0", "#3f8f8a"];

interface Palette {
  bg: string;
  card: string;
  cardAlt: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentSoft: string;
  win: string;
  loss: string;
  gold: string;
  silver: string;
  bronze: string;
}

const PALETTES: Record<ReviewTheme, Palette> = {
  dark: {
    bg: "#0b1611",
    card: "#132620",
    cardAlt: "#1a332b",
    border: "rgba(255, 255, 255, 0.11)",
    text: "#f3fbf6",
    muted: "#9fb3a8",
    accent: "#df8928",
    accentSoft: "rgba(223, 137, 40, 0.18)",
    win: "#59b47d",
    loss: "#e5484d",
    gold: "#f5c451",
    silver: "#c8d2cc",
    bronze: "#d48b57",
  },
  light: {
    bg: "#f4f8f3",
    card: "#fcfefc",
    cardAlt: "#eaf2ec",
    border: "#d0dbd3",
    text: "#0e1913",
    muted: "#54615a",
    accent: "#df8928",
    accentSoft: "rgba(223, 137, 40, 0.14)",
    win: "#2f8f5b",
    loss: "#cc272e",
    gold: "#c78b12",
    silver: "#6b7871",
    bronze: "#a85d2d",
  },
};

function hashId(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = [...words[0]][0] ?? "";
  const last = words.length > 1 ? ([...words[words.length - 1]][0] ?? "") : "";
  return (first + last).toUpperCase();
}

/** Isolates signed numbers (+12, -5, ▲2) so RTL mode never flips the sign. */
const lri = (s: string) => `\u2066${s}\u2069`;

function loadImage(src: string, timeoutMs = 3000): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);
    img.onload = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(img);
      }
    };
    img.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    };
    img.src = src;
  });
}

function invertLogo(img: HTMLImageElement): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth || img.width;
  c.height = img.naturalHeight || img.height;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  const d = data.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 255 - d[i];
    d[i + 1] = 255 - d[i + 1];
    d[i + 2] = 255 - d[i + 2];
  }
  ctx.putImageData(data, 0, 0);
  return c;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

export function formatPeriodHeading(
  period: ReviewData["period"],
  t: Dict,
): string {
  if (period.kind === "month") {
    const [y, m] = period.start.split("-").map(Number);
    return `${t.months[m - 1]} ${y}`;
  }
  const [sy, sm, sd] = period.start.split("-").map(Number);
  const [ey, em, ed] = period.end.split("-").map(Number);
  if (sy === ey && sm === em) {
    return `${sd}–${t.day(ed, t.months[em - 1])} ${ey}`;
  }
  if (sy === ey) {
    return `${formatDay(t, period.start)} – ${formatDay(t, period.end)} ${ey}`;
  }
  return `${formatDay(t, period.start)} ${sy} – ${formatDay(t, period.end)} ${ey}`;
}

export function reviewFilename(period: ReviewData["period"]): string {
  return period.kind === "month"
    ? `chole-rank-monthly-${period.start.slice(0, 7)}.jpg`
    : `chole-rank-weekly-${period.start}.jpg`;
}

export async function renderReviewJpeg(
  payload: ReviewPayload,
  options: { locale: Locale; theme: ReviewTheme; t: Dict },
): Promise<RenderedReview> {
  const { locale, theme, t } = options;
  const { review, players } = payload;
  const pal = PALETTES[theme];
  const isRtl = locale === "he";

  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const fontStack =
    (typeof document !== "undefined" && getComputedStyle(document.documentElement).fontFamily) ||
    "Rubik, system-ui, sans-serif";
  const font = (weight: number, size: number) => `${weight} ${size}px ${fontStack}`;

  // Collect all unique avatar URLs needed for this card and load them in parallel with the logo.
  const avatarUrls = new Map<string, string>();
  const registerPlayer = (id?: string | null) => {
    if (!id) return;
    const p = players[id];
    if (p?.avatarUrl && !avatarUrls.has(id)) avatarUrls.set(id, p.avatarUrl);
  };
  registerPlayer(review.highlights.mostImproved?.playerId);
  registerPlayer(review.highlights.mostActive?.playerId);
  registerPlayer(review.highlights.giantKiller?.playerId);
  for (const r of review.topLadder) registerPlayer(r.playerId);
  for (const m of review.topMovers) registerPlayer(m.playerId);
  for (const s of review.hotStreaks) registerPlayer(s.playerId);

  const [logoRaw, ...loadedAvatars] = await Promise.all([
    loadImage("/logo.png"),
    ...[...avatarUrls.entries()].map(async ([id, url]) => [id, await loadImage(url)] as const),
  ]);
  const avatars = new Map<string, HTMLImageElement | null>(loadedAvatars);

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  ctx.direction = isRtl ? "rtl" : "ltr";
  ctx.textBaseline = "middle";

  // Coordinate helpers that mirror horizontally in RTL.
  const boxX = (startOffset: number, width: number) => (isRtl ? W - PAD - startOffset - width : PAD + startOffset);
  const textStart = (startOffset = 0) => (isRtl ? W - PAD - startOffset : PAD + startOffset);
  const textEnd = (endOffset = 0) => (isRtl ? PAD + endOffset : W - PAD - endOffset);
  const alignStart = () => {
    ctx.textAlign = "start";
  };
  const alignEnd = () => {
    ctx.textAlign = "end";
  };

  const drawCard = (x: number, y: number, w: number, h: number, radius = 20, fill = pal.card) => {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = pal.border;
    ctx.stroke();
    ctx.restore();
  };

  const drawAvatar = (playerId: string, cx: number, cy: number, radius: number) => {
    const p = players[playerId];
    const display = p ? nameIn(p, locale) : "?";
    const img = avatars.get(playerId);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    if (img) {
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      const side = Math.min(iw, ih);
      const sx = (iw - side) / 2;
      const sy = (ih - side) / 2;
      ctx.drawImage(img, sx, sy, side, side, cx - radius, cy - radius, radius * 2, radius * 2);
    } else {
      ctx.fillStyle = AVATAR_COLORS[hashId(playerId) % AVATAR_COLORS.length];
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      ctx.fillStyle = "#ffffff";
      ctx.font = font(600, Math.round(radius * 0.78));
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(initials(display), cx, cy + 1);
    }
    ctx.restore();
  };

  const playerLabel = (id: string) => {
    const p = players[id];
    return p ? nameIn(p, locale) : "?";
  };

  // 1. Background & top accent bar
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = pal.accent;
  ctx.fillRect(0, 0, W, 10);

  // 2. Header
  const logoH = 34;
  const logoW = logoRaw ? Math.round((logoRaw.width / logoRaw.height) * logoH) : 197;
  const logoDraw = logoRaw ? (theme === "dark" ? invertLogo(logoRaw) : logoRaw) : null;
  if (logoDraw) {
    ctx.drawImage(logoDraw, boxX(0, logoW), 44, logoW, logoH);
  }
  ctx.fillStyle = pal.accent;
  ctx.font = font(700, 26);
  alignStart();
  ctx.fillText("RANK", textStart(logoW + 14), 63);

  // Period pill on the end side
  const badgeText = review.period.kind === "month" ? t.review.monthlyBadge : t.review.weeklyBadge;
  ctx.font = font(700, 18);
  const badgeW = Math.ceil(ctx.measureText(badgeText).width) + 34;
  const badgeX = isRtl ? PAD : W - PAD - badgeW;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(badgeX, 43, badgeW, 38, 19);
  ctx.fillStyle = pal.accentSoft;
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = pal.accent;
  ctx.textAlign = "center";
  ctx.fillText(badgeText, badgeX + badgeW / 2, 63);

  // Large period heading
  ctx.fillStyle = pal.text;
  ctx.font = font(700, 44);
  alignStart();
  ctx.fillText(fitText(ctx, formatPeriodHeading(review.period, t), INNER_W), textStart(0), 124);

  // 3. KPI Strip (3 cards)
  const kpiW = (INNER_W - GAP * 2) / 3;
  const kpis = [
    { value: String(review.matchesCount), label: t.review.matches },
    { value: String(review.activePlayersCount), label: t.review.activePlayers },
    { value: String(review.setsCount), label: t.review.sets },
  ];
  kpis.forEach((k, i) => {
    const x = boxX(i * (kpiW + GAP), kpiW);
    drawCard(x, 174, kpiW, 106, 18);
    ctx.textAlign = "center";
    ctx.fillStyle = pal.text;
    ctx.font = font(700, 40);
    ctx.fillText(k.value, x + kpiW / 2, 214);
    ctx.fillStyle = pal.muted;
    ctx.font = font(500, 18);
    ctx.fillText(k.label, x + kpiW / 2, 254);
  });

  // 4. Highlights (3 cards)
  alignStart();
  ctx.fillStyle = pal.muted;
  ctx.font = font(600, 20);
  ctx.fillText(
    review.period.kind === "month" ? t.review.monthlyHighlights : t.review.weeklyHighlights,
    textStart(0),
    318,
  );

  const hlItems = [
    {
      label: t.highlights.mostImproved,
      award: review.highlights.mostImproved,
      sub: (a: NonNullable<ReviewData["highlights"]["mostImproved"]>) => lri(`+${Math.round(a.value)}`),
      subColor: pal.win,
    },
    {
      label: t.highlights.mostActive,
      award: review.highlights.mostActive,
      sub: (a: NonNullable<ReviewData["highlights"]["mostActive"]>) => t.highlights.matches(a.value),
      subColor: pal.muted,
    },
    {
      label: t.highlights.giantKiller,
      award: review.highlights.giantKiller,
      sub: (a: NonNullable<ReviewData["highlights"]["giantKiller"]>) =>
        a.opponentId ? t.review.beatBy(playerLabel(a.opponentId), Math.round(a.value)) : lri(`+${Math.round(a.value)}`),
      subColor: pal.accent,
    },
  ];

  hlItems.forEach((item, i) => {
    const x = boxX(i * (kpiW + GAP), kpiW);
    drawCard(x, 340, kpiW, 188, 18);
    const cx = x + kpiW / 2;

    ctx.textAlign = "center";
    ctx.fillStyle = pal.accent;
    ctx.font = font(600, 18);
    ctx.fillText(fitText(ctx, item.label, kpiW - 24), cx, 368);

    if (item.award) {
      drawAvatar(item.award.playerId, cx, 422, 30);
      ctx.fillStyle = pal.text;
      ctx.font = font(600, 21);
      ctx.fillText(fitText(ctx, playerLabel(item.award.playerId), kpiW - 28), cx, 472);
      ctx.fillStyle = item.subColor;
      ctx.font = font(600, 17);
      ctx.fillText(fitText(ctx, item.sub(item.award), kpiW - 24), cx, 502);
    } else {
      ctx.fillStyle = pal.muted;
      ctx.font = font(500, 19);
      ctx.fillText("—", cx, 442);
    }
  });

  // 5. Top 5 Ladder
  alignStart();
  ctx.fillStyle = pal.muted;
  ctx.font = font(600, 20);
  ctx.fillText(t.review.topLadder, textStart(0), 566);

  const rowH = 66;
  const ladderRows = review.topLadder;
  const ladderBoxH = Math.max(ladderRows.length, 1) * rowH + 24;
  drawCard(PAD, 588, INNER_W, ladderBoxH, 20);

  if (ladderRows.length === 0) {
    ctx.textAlign = "center";
    ctx.fillStyle = pal.muted;
    ctx.font = font(500, 20);
    ctx.fillText(t.review.noData, W / 2, 588 + ladderBoxH / 2);
  } else {
    ladderRows.forEach((row, idx) => {
      const ry = 600 + idx * rowH;
      const cy = ry + rowH / 2;

      if (idx > 0) {
        ctx.strokeStyle = pal.border;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(PAD + 20, ry);
        ctx.lineTo(W - PAD - 20, ry);
        ctx.stroke();
      }

      // Rank badge
      const rankColor =
        row.rank === 1 ? pal.gold : row.rank === 2 ? pal.silver : row.rank === 3 ? pal.bronze : pal.muted;
      ctx.textAlign = "center";
      ctx.fillStyle = rankColor;
      ctx.font = font(700, 24);
      const rankCx = isRtl ? W - PAD - 38 : PAD + 38;
      ctx.fillText(String(row.rank), rankCx, cy);

      // Rank movement pill
      const moveCx = isRtl ? W - PAD - 88 : PAD + 88;
      if (row.rankDelta === null) {
        ctx.fillStyle = pal.accent;
        ctx.font = font(700, 14);
        ctx.fillText(t.review.newRank, moveCx, cy);
      } else if (row.rankDelta > 0) {
        ctx.fillStyle = pal.win;
        ctx.font = font(700, 17);
        ctx.fillText(lri(`▲${row.rankDelta}`), moveCx, cy);
      } else if (row.rankDelta < 0) {
        ctx.fillStyle = pal.loss;
        ctx.font = font(700, 17);
        ctx.fillText(lri(`▼${Math.abs(row.rankDelta)}`), moveCx, cy);
      } else {
        ctx.fillStyle = pal.muted;
        ctx.font = font(500, 18);
        ctx.fillText("–", moveCx, cy);
      }

      // Avatar & player name
      const avatarCx = isRtl ? W - PAD - 144 : PAD + 144;
      drawAvatar(row.playerId, avatarCx, cy, 22);

      alignStart();
      ctx.fillStyle = pal.text;
      ctx.font = font(600, 23);
      ctx.fillText(fitText(ctx, playerLabel(row.playerId), INNER_W - 360), textStart(182), cy);

      // Period rating delta + current rating
      alignEnd();
      ctx.fillStyle = pal.text;
      ctx.font = font(700, 25);
      ctx.fillText(String(Math.round(row.rating)), textEnd(24), cy);

      const dRounded = Math.round(row.ratingDelta);
      if (dRounded !== 0) {
        ctx.fillStyle = dRounded > 0 ? pal.win : pal.loss;
        ctx.font = font(600, 20);
        ctx.fillText(lri(dRounded > 0 ? `+${dRounded}` : String(dRounded)), textEnd(108), cy);
      }
    });
  }

  // 6. Bottom Spotlight: Biggest Movers & Hot Streaks
  const hasMovers = review.topMovers.length > 0;
  const hasStreaks = review.hotStreaks.length > 0;
  const bottomTop = 588 + ladderBoxH + 34;

  if (hasMovers || hasStreaks) {
    const twoCols = hasMovers && hasStreaks;
    const colW = twoCols ? (INNER_W - GAP) / 2 : INNER_W;
    const spotRowH = 66;
    const maxRows = Math.max(review.topMovers.length, review.hotStreaks.length);
    const boxH = maxRows * spotRowH + 22;

    if (hasMovers) {
      const bx = boxX(0, colW);
      alignStart();
      ctx.fillStyle = pal.muted;
      ctx.font = font(600, 20);
      ctx.fillText(t.review.biggestMovers, isRtl ? bx + colW : bx, bottomTop);
      drawCard(bx, bottomTop + 22, colW, boxH, 20);

      review.topMovers.forEach((m, idx) => {
        const ry = bottomTop + 33 + idx * spotRowH;
        const cy = ry + spotRowH / 2;
        if (idx > 0) {
          ctx.strokeStyle = pal.border;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(bx + 18, ry);
          ctx.lineTo(bx + colW - 18, ry);
          ctx.stroke();
        }
        const avCx = isRtl ? bx + colW - 42 : bx + 42;
        drawAvatar(m.playerId, avCx, cy, 20);

        alignStart();
        ctx.fillStyle = pal.text;
        ctx.font = font(600, 20);
        const nameX = isRtl ? bx + colW - 76 : bx + 76;
        ctx.fillText(fitText(ctx, playerLabel(m.playerId), colW - 168), nameX, cy);

        alignEnd();
        ctx.fillStyle = pal.win;
        ctx.font = font(700, 22);
        const valX = isRtl ? bx + 20 : bx + colW - 20;
        ctx.fillText(lri(`+${Math.round(m.delta)}`), valX, cy);
      });
    }

    if (hasStreaks) {
      const bx = twoCols ? boxX(colW + GAP, colW) : boxX(0, colW);
      alignStart();
      ctx.fillStyle = pal.muted;
      ctx.font = font(600, 20);
      ctx.fillText(t.review.hotStreaks, isRtl ? bx + colW : bx, bottomTop);
      drawCard(bx, bottomTop + 22, colW, boxH, 20);

      review.hotStreaks.forEach((s, idx) => {
        const ry = bottomTop + 33 + idx * spotRowH;
        const cy = ry + spotRowH / 2;
        if (idx > 0) {
          ctx.strokeStyle = pal.border;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(bx + 18, ry);
          ctx.lineTo(bx + colW - 18, ry);
          ctx.stroke();
        }
        const avCx = isRtl ? bx + colW - 42 : bx + 42;
        drawAvatar(s.playerId, avCx, cy, 20);

        alignStart();
        ctx.fillStyle = pal.text;
        ctx.font = font(600, 20);
        const nameX = isRtl ? bx + colW - 76 : bx + 76;
        ctx.fillText(fitText(ctx, playerLabel(s.playerId), colW - 190), nameX, cy);

        alignEnd();
        ctx.fillStyle = pal.accent;
        ctx.font = font(700, 19);
        const valX = isRtl ? bx + 20 : bx + colW - 20;
        ctx.fillText(t.review.streakWins(s.streak), valX, cy);
      });
    }
  }

  // 7. Footer
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(PAD, H - 78);
  ctx.lineTo(W - PAD, H - 78);
  ctx.stroke();

  let host = "chole.club";
  try {
    host = new URL(SITE_URL).host;
  } catch {
    // fallback
  }

  ctx.fillStyle = pal.muted;
  ctx.font = font(500, 19);
  alignStart();
  ctx.fillText(host, textStart(0), H - 44);
  alignEnd();
  ctx.fillText(`${t.appName} · Glicko-2`, textEnd(0), H - 44);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Failed to encode JPEG"))),
      "image/jpeg",
      0.92,
    );
  });

  return {
    blob,
    url: URL.createObjectURL(blob),
    filename: reviewFilename(review.period),
  };
}
