import type { Metadata } from "next";
import { AppLink as Link } from "@/components/app-link";
import { Suspense } from "react";
import { Delta, Num } from "@/components/num";
import { ShareButton } from "@/components/share-button";
import { dictFor, isLocale, type Locale } from "@/lib/i18n";
import {
  applyIdleDays,
  type Glicko,
  INITIAL_RATING,
  INITIAL_SIGMA,
  MAX_RD,
  SCALE,
  TAU,
  toRating,
  toRd,
  update,
} from "@/lib/rating/glicko2";
import { type ClubRules, DEFAULT_RULES } from "@/lib/rating/replay";
import { previewMetadata } from "@/lib/site";
import { MAX_BACKDATE_DAYS } from "@/lib/validation/match";
import { getLocale } from "@/server/i18n";
import { getClubRules } from "@/server/queries";

// How the rating is calculated and what was imported from previous matches. The worked examples are computed
// with the same Glicko-2 code the ladder uses, so they can't drift from the real numbers.

const PATH = "/how-it-works";

export async function generateMetadata({ params }: PageProps<"/[lang]/how-it-works">): Promise<Metadata> {
  const { lang } = await params;
  const locale: Locale = isLocale(lang) ? lang : "he";
  const t = dictFor(locale).meta;
  return previewMetadata(locale, { title: t.howItWorksTitle, description: t.howItWorksDescription, path: PATH });
}

const REPO = "https://github.com/chole-app/chole-app/tree/main/src/lib/rating";
const PAPER = "https://www.glicko.net/glicko/glicko2.pdf";

// Import snapshot (scripts/import-legacy.ts, run 2026-12-16).
const SPX = {
  total: 230,
  rated: 159,
  external: 29,
  ignored: 42,
  roster: 35,
  chole: 30,
  guests: 5,
  otherPlayers: 10,
  adjustments: 36,
  photos: 22,
};

const at = (r: number, rd: number): Glicko => ({ mu: (r - INITIAL_RATING) / SCALE, phi: rd / SCALE, sigma: INITIAL_SIGMA });

function outcome(self: Glicko, opp: Glicko) {
  const win = update(self, opp, 1);
  const loss = update(self, opp, 0);
  return { win: toRating(win) - toRating(self), loss: toRating(loss) - toRating(self), rdAfter: toRd(win) };
}

/** Worked examples; `rd` is what a brand-new player starts with. */
const examples = (rd: number) => [
  { self: at(1500, rd), opp: at(1500, rd) },
  { self: at(1600, 60), opp: at(1500, 60) },
  { self: at(1500, 60), opp: at(1600, 60) },
  { self: at(1500, rd), opp: at(1700, 60) },
  { self: at(1700, 60), opp: at(1500, rd) },
].map((e) => ({ ...e, ...outcome(e.self, e.opp) }));

const IDLE = [7, 30, 90, 365].map((days) => ({ days, rd: toRd(applyIdleDays(at(1500, 60), days)) }));

export default async function HowItWorksPage() {
  const locale = await getLocale();
  return (
    <article className="space-y-8 pb-6 text-[0.9375rem] leading-relaxed">
      {locale === "he" ? <Hebrew /> : <English />}
    </article>
  );
}

// ------------------------------------------------------------------ building blocks

/** A club setting (admin), streamed in; the static page shows the default meanwhile. */
function Rule({ name }: { name: keyof ClubRules }) {
  return (
    <Suspense fallback={<Num>{DEFAULT_RULES[name]}</Num>}>
      <RuleLive name={name} />
    </Suspense>
  );
}

async function RuleLive({ name }: { name: keyof ClubRules }) {
  const rules = await getClubRules();
  return <Num>{rules[name]}</Num>;
}

function confirmWindowText(locale: Locale, loser: number, winner: number) {
  if (locale === "he") {
    const h = (n: number) => (n === 1 ? "שעה" : n === 2 ? "שעתיים" : <><Num>{n}</Num> שעות</>);
    if (loser === winner) {
      return <>משחק שנרשם נספר כשהיריב מאשר אותו, או אוטומטית {h(loser)} אחרי הרישום אם אף אחד לא ערער.</>;
    }
    return (
      <>
        משחק שנרשם נספר כשהיריב מאשר אותו, או אוטומטית אחרי הרישום אם אף אחד לא ערער: {h(loser)} אם היריב הפסיד,{" "}
        {h(winner)} אם היריב ניצח.
      </>
    );
  }
  const h = (n: number) => (n === 1 ? "1 hour" : <><Num>{n}</Num> hours</>);
  if (loser === winner) {
    return <>A logged match counts once the opponent confirms it, or automatically {h(loser)} after it was logged if nobody disputes it.</>;
  }
  return (
    <>
      A logged match counts once the opponent confirms it, or automatically after it was logged if nobody disputes it:{" "}
      {h(loser)} if the opponent lost, {h(winner)} if the opponent won.
    </>
  );
}

function disputeWindowText(locale: Locale, hours: number) {
  if (hours <= 0) return null;
  if (locale === "he") {
    const h = hours === 1 ? "שעה" : hours === 2 ? "שעתיים" : <><Num>{hours}</Num> שעות</>;
    return <> גם אחרי האישור, כל אחד מהשחקנים יכול לערער על התוצאה במשך {h}. משחק בערעור לא נספר עד שמנהל מחליט.</>;
  }
  const h = hours === 1 ? "1 hour" : <><Num>{hours}</Num> hours</>;
  return <> After that, either player can still dispute the result for {h}. A disputed match doesn&apos;t count until an admin decides.</>;
}

function ConfirmWindow({ locale }: { locale: Locale }) {
  return (
    <Suspense
      fallback={
        <>
          {confirmWindowText(locale, DEFAULT_RULES.confirmHoursLoser, DEFAULT_RULES.confirmHoursWinner)}
          {disputeWindowText(locale, DEFAULT_RULES.disputeHours)}
        </>
      }
    >
      <ConfirmWindowLive locale={locale} />
    </Suspense>
  );
}

async function ConfirmWindowLive({ locale }: { locale: Locale }) {
  const rules = await getClubRules();
  return (
    <>
      {confirmWindowText(locale, rules.confirmHoursLoser, rules.confirmHoursWinner)}
      {disputeWindowText(locale, rules.disputeHours)}
    </>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 space-y-3">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

function List({ children }: { children: React.ReactNode }) {
  return <ul className="list-disc space-y-1.5 ps-5 marker:text-muted-foreground">{children}</ul>;
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="space-y-2 rounded-xl border bg-card p-4">{children}</div>;
}

/** Formulas always read left to right, also on the Hebrew page. */
function Formula({ children }: { children: React.ReactNode }) {
  return (
    <div dir="ltr" className="overflow-x-auto rounded-lg bg-muted px-3 py-2 text-start font-mono text-[0.8125rem] whitespace-pre">
      {children}
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="space-y-1.5">
      <p className="font-semibold">
        <Num className="me-1.5 inline-flex size-6 items-center justify-center rounded-full bg-muted text-xs">{n}</Num>
        {title}
      </p>
      {children}
    </li>
  );
}

function Toc({ items }: { items: [string, string][] }) {
  return (
    <nav className="rounded-xl border bg-card p-4 text-sm">
      <ol className="list-decimal space-y-1 ps-5 marker:text-muted-foreground">
        {items.map(([id, label]) => (
          <li key={id}>
            <a href={`#${id}`} className="underline-offset-4 hover:underline">
              {label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

const fmt = (g: Glicko) => (
  <>
    <Num className="block font-semibold">{Math.round(toRating(g))}</Num>
    <Num className="block text-xs whitespace-nowrap text-muted-foreground">RD {Math.round(toRd(g))}</Num>
  </>
);

function ExamplesTable(props: { labels: string[]; locale: Locale }) {
  return (
    <Suspense fallback={<ExamplesTableView {...props} rd={DEFAULT_RULES.startingRd} />}>
      <ExamplesTableLive {...props} />
    </Suspense>
  );
}

async function ExamplesTableLive(props: { labels: string[]; locale: Locale }) {
  const rules = await getClubRules();
  return <ExamplesTableView {...props} rd={rules.startingRd} />;
}

function ExamplesTableView({ labels, locale, rd }: { labels: string[]; locale: Locale; rd: number }) {
  const h =
    locale === "he"
      ? { you: "את/ה", opp: "יריב/ה", win: "ניצחון", loss: "הפסד" }
      : { you: "You", opp: "Opponent", win: "Win", loss: "Loss" };
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className="w-full text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b">
            <th className="px-3 py-2 text-start font-medium">{h.you}</th>
            <th className="px-3 py-2 text-start font-medium">{h.opp}</th>
            <th className="px-3 py-2 text-end font-medium">{h.win}</th>
            <th className="px-3 py-2 text-end font-medium">{h.loss}</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {examples(rd).map((e, i) => (
            <tr key={i}>
              <td className="px-3 pt-2 align-top">
                {fmt(e.self)}
                <div className="pb-2 text-xs text-muted-foreground">{labels[i]}</div>
              </td>
              <td className="px-3 py-2 align-top">{fmt(e.opp)}</td>
              <td className="px-3 py-2 text-end align-top font-semibold">
                <Delta value={e.win} />
              </td>
              <td className="px-3 py-2 text-end align-top font-semibold">
                <Delta value={e.loss} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function IdleRow({ locale }: { locale: Locale }) {
  const unit = (d: number) =>
    locale === "he"
      ? d === 7
        ? "שבוע"
        : d === 30
          ? "חודש"
          : d === 90
            ? "3 חודשים"
            : "שנה"
      : d === 7
        ? "1 week"
        : d === 30
          ? "1 month"
          : d === 90
            ? "3 months"
            : "1 year";
  return (
    <div className="grid grid-cols-4 gap-2 text-center text-sm">
      {IDLE.map((x) => (
        <div key={x.days} className="rounded-lg border bg-card px-2 py-2">
          <div className="text-xs text-muted-foreground">{unit(x.days)}</div>
          <Num className="font-semibold">RD {Math.round(x.rd)}</Num>
        </div>
      ))}
    </div>
  );
}

function MathSteps({ he }: { he: boolean }) {
  const T = he
    ? {
        convert: "המרה לסקאלה הפנימית",
        idle: "זמן בלי משחקים",
        idleText: `d הוא מספר הימים (לפי שעון ישראל) מאז המשחק הקודם של השחקן. אי-הוודאות גדלה, אבל לא יותר מ-RD ${MAX_RD}. הדירוג עצמו לא משתנה.`,
        g: "משקל היריב",
        gText: "יריב עם אי-ודאות גדולה (φ גבוה) מקבל משקל קטן יותר: על התוצאה מולו פחות סומכים.",
        e: "התוצאה הצפויה",
        eText: "ההסתברות לנצח לפי הדירוגים לפני המשחק. 0.5 אם הדירוגים שווים.",
        v: "השונות המשוערת",
        d: "השיפור המשוער",
        dText: (
          <>
            <Num>s = 1</Num> בניצחון, <Num>s = 0</Num> בהפסד. רק מי ניצח במשחק משנה, לא התוצאה במערכות.
          </>
        ),
        sigma: "תנודתיות חדשה",
        sigmaText: "σ′ היא השורש של הפונקציה הזאת, ומחושבת בשיטת Illinois עד דיוק ε = 10⁻⁶ (שלב 5 במאמר של Glickman). τ קובע כמה מהר התנודתיות יכולה להשתנות.",
        phi: "אי-ודאות חדשה",
        mu: "דירוג חדש",
        back: "חזרה לסקאלה הרגילה",
      }
    : {
        convert: "Convert to the internal scale",
        idle: "Time without matches",
        idleText: `d is the number of days (Israel time) since the player's previous match. Uncertainty grows, but never past RD ${MAX_RD}. The rating itself doesn't change.`,
        g: "Opponent weight",
        gText: "An opponent with a lot of uncertainty (high φ) counts for less: their result is trusted less.",
        e: "Expected score",
        eText: "The chance of winning, from the ratings before the match. 0.5 when the ratings are equal.",
        v: "Estimated variance",
        d: "Estimated improvement",
        dText: "s = 1 for a win, s = 0 for a loss. Only who won the match matters, not the game score.",
        sigma: "New volatility",
        sigmaText: "σ′ is the root of this function, found with the Illinois method to ε = 10⁻⁶ (step 5 of Glickman's paper). τ limits how fast volatility can change.",
        phi: "New uncertainty",
        mu: "New rating",
        back: "Back to the normal scale",
      };
  return (
    <ol className="space-y-4">
      <Step n={1} title={T.convert}>
        <Formula>{`μ = (r − ${INITIAL_RATING}) / ${SCALE}\nφ = RD / ${SCALE}`}</Formula>
      </Step>
      <Step n={2} title={T.idle}>
        <Formula>{`φ² ← min( φ² + d·σ² , (${MAX_RD} / ${SCALE})² )`}</Formula>
        <p className="text-sm text-muted-foreground">{T.idleText}</p>
      </Step>
      <Step n={3} title={T.g}>
        <Formula>{"g(φⱼ) = 1 / √(1 + 3·φⱼ² / π²)"}</Formula>
        <p className="text-sm text-muted-foreground">{T.gText}</p>
      </Step>
      <Step n={4} title={T.e}>
        <Formula>{"E = 1 / (1 + exp(−g(φⱼ) · (μ − μⱼ)))"}</Formula>
        <p className="text-sm text-muted-foreground">{T.eText}</p>
      </Step>
      <Step n={5} title={T.v}>
        <Formula>{"v = 1 / (g(φⱼ)² · E · (1 − E))"}</Formula>
      </Step>
      <Step n={6} title={T.d}>
        <Formula>{"Δ = v · g(φⱼ) · (s − E)"}</Formula>
        <p className="text-sm text-muted-foreground">{T.dText}</p>
      </Step>
      <Step n={7} title={T.sigma}>
        <Formula>{"f(x) = eˣ(Δ² − φ² − v − eˣ) / (2(φ² + v + eˣ)²) − (x − ln σ²) / τ²\nσ′ = e^(x*/2),  where f(x*) = 0"}</Formula>
        <p className="text-sm text-muted-foreground">{T.sigmaText}</p>
      </Step>
      <Step n={8} title={T.phi}>
        <Formula>{"φ* = √(φ² + σ′²)\nφ′ = 1 / √(1/φ*² + 1/v)"}</Formula>
      </Step>
      <Step n={9} title={T.mu}>
        <Formula>{"μ′ = μ + φ′² · g(φⱼ) · (s − E)"}</Formula>
      </Step>
      <Step n={10} title={T.back}>
        <Formula>{`r′ = ${INITIAL_RATING} + ${SCALE} · μ′\nRD′ = ${SCALE} · φ′`}</Formula>
      </Step>
    </ol>
  );
}

const ext = "font-medium text-accent underline underline-offset-4";

// ------------------------------------------------------------------ English

function English() {
  return (
    <>
      <header className="space-y-2">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-2xl font-bold">How the rating works</h1>
          <ShareButton path={PATH} title="How the rating works" />
        </div>
        <p className="text-muted-foreground">
          Every player has one rating number, calculated from the club matches logged in the app and the club&apos;s
          match history imported from previous matches. Here is the short version, the rules, the exact math, and
          what was imported from the club&apos;s earlier records.
        </p>
      </header>

      <Toc
        items={[
          ["short", "The short version"],
          ["examples", "Examples"],
          ["ladder", "The ladder"],
          ["counts", "Which matches count"],
          ["math", "The math (Glicko-2)"],
          ["history", "Matches imported from before"],
        ]}
      />

      <Section id="short" title="The short version">
        <List>
          <li>
            Everyone starts at <Rule name="startingRating" />.
          </li>
          <li>
            Win and your rating goes up; lose and it goes down. Only the winner of the match counts: a 3–0 and a 3–2 are
            worth the same. Longer matches count more: a best of 5 counts <Rule name="bo5WeightPct" />% and a best of
            7 <Rule name="bo7WeightPct" />% of a best of 3, because the stronger player is more likely to win a longer
            match.
          </li>
          <li>
            Beating a higher-rated player earns more than beating a lower-rated one. Losing to a lower-rated player costs
            more than losing to a higher-rated one.
          </li>
          <li>
            Next to each rating, the app keeps track of how sure it is about it (the RD, &quot;rating deviation&quot;).
            New players start with a lot of uncertainty, so their first matches move them a lot. After a few matches
            the rating settles and moves less.
          </li>
          <li>
            Not playing for a while never lowers your rating. It only makes the app less sure about it, so your next
            matches move it a bit more.
          </li>
          <li>
            The whole ladder is recalculated from the full match history, in the order the matches were played. A match
            confirmed late or dated in the past can therefore slightly change numbers that came after it.
          </li>
        </List>
      </Section>

      <Section id="examples" title="Examples">
        <p>
          Calculated live with the same code that runs the ladder. &quot;RD <Rule name="startingRd" />&quot; is a brand-new player; &quot;RD
          60&quot; is a settled one.
        </p>
        <ExamplesTable
          locale="en"
          labels={[
            "Two brand-new players",
            "Settled favourite",
            "Settled underdog",
            "New player vs a settled stronger one",
            "Settled player vs a new one",
          ]}
        />
        <p className="text-sm text-muted-foreground">
          The settled player barely moves against a new player, because the new player&apos;s rating isn&apos;t
          reliable yet. Before you play, the log screen shows &quot;What&apos;s at stake&quot;: the same calculation
          for you and your opponent, for a win and for a loss.
        </p>
      </Section>

      <Section id="ladder" title="The ladder">
        <List>
          <li>
            <b>Ladder</b>: players with at least <Rule name="provisionalMatches" /> rated matches who played in the last{" "}
            <Rule name="inactiveAfterDays" /> days, ranked by rating.
          </li>
          <li>
            <b>Provisional</b>: fewer than <Rule name="provisionalMatches" /> rated matches. Listed below the ladder,
            without a rank, until the rating has settled a little.
          </li>
          <li>
            <b>Inactive</b>: no match for more than <Rule name="inactiveAfterDays" /> days. Hidden under a toggle. The
            rating is kept, and the player returns with their next match.
          </li>
          <li>
            <b>No matches yet</b>: players on the club list who haven&apos;t played a rated match.
          </li>
          <li>
            Ratings are shown rounded, but the order uses the exact value. On an exact tie: more rated matches first,
            then by name.
          </li>
          <li>
            <b>Peak</b> is the highest rating from rated match <Rule name="provisionalMatches" /> on, so a newcomer&apos;s big
            early jumps don&apos;t become a permanent peak. <b>Streak</b> is the current run of wins or losses.
          </li>
        </List>
      </Section>

      <Section id="counts" title="Which matches count">
        <List>
          <li>
            <ConfirmWindow locale="en" />
          </li>
          <li>A disputed match doesn&apos;t count until an admin resolves it. A voided match never counts.</li>
          <li>
            A match can be dated up to <Num>{MAX_BACKDATE_DAYS}</Num> days back, never in the future. Matches are
            calculated in the order they were played (by date, then by the time they were logged).
          </li>
          <li>
            When a player leaves the club, their matches stay in the history, so nobody else&apos;s rating changes.
          </li>
          <li>Notifications never quote a rating change, because it can still shift.</li>
        </List>
      </Section>

      <Section id="math" title="The math (Glicko-2)">
        <p>
          Chole Rank uses{" "}
          <a href={PAPER} className={ext} target="_blank" rel="noreferrer">
            Glicko-2
          </a>{" "}
          by Mark Glickman, a rating system used by chess sites and many leagues. Each player has three numbers:
        </p>
        <List>
          <li>
            <b>r</b>, the rating.
          </li>
          <li>
            <b>RD</b>, the rating deviation: how uncertain the rating is. Roughly, the true level is within ±2·RD of r.
          </li>
          <li>
            <b>σ</b>, the volatility: how consistent the player&apos;s results are.
          </li>
        </List>
        <Card>
          <p className="text-sm font-semibold">Settings</p>
          <Formula>
            start: r = <Rule name="startingRating" />{", RD = "}<Rule name="startingRd" />{`, σ = ${INITIAL_SIGMA}\nτ = ${TAU}    scale = ${SCALE}`}
          </Formula>
          <p className="text-sm text-muted-foreground">
            Every match is its own rating period, processed one at a time in the order played. Both players are updated
            from their values just before the match, with s = 1 for the winner and s = 0 for the loser. For one player
            against opponent j:
          </p>
        </Card>
        <MathSteps he={false} />
        <p>How uncertainty grows for a settled player (RD 60) who doesn&apos;t play:</p>
        <IdleRow locale="en" />
        <p className="text-sm text-muted-foreground">
          The code is public:{" "}
          <a href={REPO} className={ext} target="_blank" rel="noreferrer">
            src/lib/rating
          </a>
          . The ratings are never stored; they are recalculated from the match list, so the same matches always give
          the same ladder.
        </p>
      </Section>

      <Section id="history" title="Matches imported from before">
        <p>
          Before this app, club matches were recorded on another system. That data was imported on 16 December 2026:{" "}
          <Num>{SPX.total}</Num> matches from 29 June to 13 December 2026, with the players and their photos.
        </p>
        <Card>
          <p className="font-semibold">Who is on the club list</p>
          <p>
            <Num>{SPX.roster}</Num> players: the <Num>{SPX.chole}</Num> listed with the Chole club in the imported data, plus{" "}
            <Num>{SPX.guests}</Num> players from other clubs who played at least one match against a Chole player (Ben
            Behar, Tamir Hovav, Shai Lilintal, Tom Arie, Avraham Harazi).
          </p>
        </Card>
        <Card>
          <p className="font-semibold text-win">Included in the rating</p>
          <p>
            <Num>{SPX.rated}</Num> matches where both players are on the club list. They came in as confirmed matches,
            with their dates, game scores and format (best of 3, 5 or 7, worked out from the number of games won).
          </p>
        </Card>
        <Card>
          <p className="font-semibold">Shown, but not rated</p>
          <p>
            <Num>{SPX.external}</Num> matches of a club player against someone outside the list. They appear on the
            player&apos;s profile under &quot;Other imported results (not rated)&quot;.
          </p>
        </Card>
        <Card>
          <p className="font-semibold text-loss">Left out</p>
          <List>
            <li>
              <b>The old ratings.</b> Nobody&apos;s previous rating number was carried over. Everyone restarted at{" "}
              <Rule name="startingRating" /> and the <Num>{SPX.rated}</Num> matches were replayed with the rules above.
            </li>
            <li>
              <b>
                <Num>{SPX.adjustments}</Num> manual rating adjustments
              </b>{" "}
              made in the old system (including the cuts of 10 November 2026). Only real match results count.
            </li>
            <li>
              <Num>{SPX.ignored}</Num> matches between two players who aren&apos;t on the club list (other players at
              challenge nights).
            </li>
            <li>
              <Num>{SPX.otherPlayers}</Num> players in the downloaded data who never played a club player.
            </li>
            <li>The old system&apos;s default silhouette picture: those players simply have no photo.</li>
          </List>
        </Card>
        <p>
          That&apos;s why ratings here differ from the old rating numbers: a different formula, no manual adjustments,
          and only matches between club players count. The order of the players is mostly similar.
        </p>
        <List>
          <li>Names in all capitals or all lowercase were tidied (&quot;MAURIZIO UZZIELLI&quot; → &quot;Maurizio Uzzielli&quot;). Hebrew names are added by the club.</li>
          <li>
            <Num>{SPX.photos}</Num> photos were cropped to a square and made smaller.
          </li>
          <li>
            The import only adds what&apos;s missing. Running it again never overwrites anything changed in the app:
            names, photos, voided matches.
          </li>
          <li>From now on matches are logged here.</li>
        </List>
      </Section>

      <p className="text-sm">
        <Link href="/" className={ext}>
          ← Back to the ladder
        </Link>
      </p>
    </>
  );
}

// ------------------------------------------------------------------ Hebrew

function Hebrew() {
  return (
    <>
      <header className="space-y-2">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-2xl font-bold">איך מחושב הדירוג</h1>
          <ShareButton path={PATH} title="איך מחושב הדירוג" />
        </div>
        <p className="text-muted-foreground">
          לכל שחקן יש מספר דירוג אחד, שמחושב מהמשחקים שנרשמים באפליקציה ומהיסטוריית המשחקים של המועדון שיובאה ממשחקים קודמים.
          כאן יש את הגרסה הקצרה, הכללים, החישוב המדויק, ומה יובא מהרישומים הקודמים של המועדון.
        </p>
      </header>

      <Toc
        items={[
          ["short", "בקצרה"],
          ["examples", "דוגמאות"],
          ["ladder", "טבלת הדירוג"],
          ["counts", "אילו משחקים נספרים"],
          ["math", "החישוב (Glicko-2)"],
          ["history", "משחקים שיובאו מלפני כן"],
        ]}
      />

      <Section id="short" title="בקצרה">
        <List>
          <li>
            כולם מתחילים ב-<Rule name="startingRating" />.
          </li>
          <li>
            ניצחת: הדירוג עולה. הפסדת: הוא יורד. רק מי ניצח במשחק משנה: <Num>3–0</Num> ו-<Num>3–2</Num> שווים אותו
            דבר. משחקים ארוכים שווים יותר: הטוב מ-5 שווה <Rule name="bo5WeightPct" />% והטוב מ-7{" "}
            <Rule name="bo7WeightPct" />% ממשחק הטוב מ-3, כי במשחק ארוך יותר לשחקן החזק יש סיכוי גבוה יותר לנצח.
          </li>
          <li>ניצחון על שחקן עם דירוג גבוה ממך שווה יותר מניצחון על שחקן נמוך ממך. הפסד לשחקן נמוך ממך עולה יותר.</li>
          <li>
            לצד כל דירוג, האפליקציה שומרת גם כמה היא בטוחה בו (RD, &quot;סטיית הדירוג&quot;). שחקן חדש מתחיל עם הרבה
            אי-ודאות, ולכן המשחקים הראשונים שלו מזיזים אותו הרבה. אחרי כמה משחקים הדירוג מתייצב וזז פחות.
          </li>
          <li>
            הפסקה ממשחקים אף פעם לא מורידה את הדירוג. היא רק מגדילה את אי-הוודאות, כך שהמשחקים הבאים יזיזו אותו קצת יותר.
          </li>
          <li>
            כל הטבלה מחושבת מחדש מכל היסטוריית המשחקים, לפי סדר המשחקים. לכן משחק שאושר באיחור או נרשם בתאריך קודם יכול
            לשנות מעט מספרים שבאו אחריו.
          </li>
        </List>
      </Section>

      <Section id="examples" title="דוגמאות">
        <p>
          מחושב בזמן אמת, עם אותו קוד שמחשב את הטבלה. <Num>RD <Rule name="startingRd" /></Num> הוא שחקן חדש לגמרי; <Num>RD 60</Num> הוא שחקן
          מבוסס.
        </p>
        <ExamplesTable
          locale="he"
          labels={[
            "שני שחקנים חדשים",
            "פייבוריט מבוסס",
            "אנדרדוג מבוסס",
            "שחקן חדש מול שחקן מבוסס וחזק ממנו",
            "שחקן מבוסס מול שחקן חדש",
          ]}
        />
        <p className="text-sm text-muted-foreground">
          השחקן המבוסס כמעט לא זז מול שחקן חדש, כי הדירוג של השחקן החדש עוד לא אמין. לפני משחק, מסך הרישום מציג
          &quot;על מה משחקים&quot;: אותו חישוב בדיוק, לך וליריב, לניצחון ולהפסד.
        </p>
      </Section>

      <Section id="ladder" title="טבלת הדירוג">
        <List>
          <li>
            <b>דירוג</b>: שחקנים עם לפחות <Rule name="provisionalMatches" /> משחקים מדורגים ששיחקו ב-
            <Rule name="inactiveAfterDays" /> הימים האחרונים, לפי הדירוג.
          </li>
          <li>
            <b>דירוג זמני</b>: פחות מ-<Rule name="provisionalMatches" /> משחקים מדורגים. מופיעים מתחת לטבלה, בלי מקום, עד
            שהדירוג מתייצב קצת.
          </li>
          <li>
            <b>לא פעילים</b>: בלי משחק יותר מ-<Rule name="inactiveAfterDays" /> יום. מוסתרים מאחורי כפתור. הדירוג נשמר,
            והשחקן חוזר לטבלה במשחק הבא שלו.
          </li>
          <li>
            <b>עוד לא שיחקו</b>: שחקנים ברשימת המועדון שעוד לא שיחקו משחק מדורג.
          </li>
          <li>הדירוג מוצג מעוגל, אבל הסדר נקבע לפי הערך המדויק. בתיקו מוחלט: קודם מי ששיחק יותר משחקים מדורגים, ואז לפי השם.</li>
          <li>
            <b>שיא</b> הוא הדירוג הגבוה ביותר מהמשחק המדורג ה-<Rule name="provisionalMatches" /> והלאה, כדי שהקפיצות
            הגדולות של ההתחלה לא יהפכו לשיא קבוע. <b>רצף</b> הוא רצף הניצחונות או ההפסדים הנוכחי.
          </li>
        </List>
      </Section>

      <Section id="counts" title="אילו משחקים נספרים">
        <List>
          <li>
            <ConfirmWindow locale="he" />
          </li>
          <li>משחק שיש עליו ערעור לא נספר עד שמנהל מכריע. משחק שבוטל לא נספר אף פעם.</li>
          <li>
            אפשר לרשום משחק עד <Num>{MAX_BACKDATE_DAYS}</Num> ימים אחורה, ואף פעם לא בתאריך עתידי. המשחקים מחושבים לפי
            הסדר שבו שוחקו (לפי תאריך, ואז לפי שעת הרישום).
          </li>
          <li>כששחקן עוזב את המועדון, המשחקים שלו נשארים בהיסטוריה, כך שהדירוג של אף אחד אחר לא משתנה.</li>
          <li>ההתראות אף פעם לא מציינות שינוי בדירוג, כי הוא עוד יכול להשתנות.</li>
        </List>
      </Section>

      <Section id="math" title="החישוב (Glicko-2)">
        <p>
          Chole Rank משתמשת בשיטת{" "}
          <a href={PAPER} className={ext} target="_blank" rel="noreferrer">
            Glicko-2
          </a>{" "}
          של מארק גליקמן, שיטת דירוג שמשמשת אתרי שחמט וליגות רבות. לכל שחקן יש שלושה מספרים:
        </p>
        <List>
          <li>
            <b>r</b>: הדירוג.
          </li>
          <li>
            <b>RD</b>: סטיית הדירוג, כלומר כמה הדירוג לא ודאי. בערך, הרמה האמיתית נמצאת בטווח של <Num>±2·RD</Num> סביב <Num>r</Num>.
          </li>
          <li>
            <b>σ</b>: התנודתיות, כלומר כמה התוצאות של השחקן עקביות.
          </li>
        </List>
        <Card>
          <p className="text-sm font-semibold">הגדרות</p>
          <Formula>
            start: r = <Rule name="startingRating" />{", RD = "}<Rule name="startingRd" />{`, σ = ${INITIAL_SIGMA}\nτ = ${TAU}    scale = ${SCALE}`}
          </Formula>
          <p className="text-sm text-muted-foreground">
            כל משחק הוא תקופת דירוג נפרדת, ומחושב בנפרד לפי סדר המשחקים. שני השחקנים מעודכנים לפי הערכים שלהם רגע לפני
            המשחק, עם <Num>s = 1</Num> למנצח ו-<Num>s = 0</Num> למפסיד. עבור שחקן אחד מול יריב j:
          </p>
        </Card>
        <MathSteps he />
        <p>כך גדלה אי-הוודאות של שחקן מבוסס (RD 60) שלא משחק:</p>
        <IdleRow locale="he" />
        <p className="text-sm text-muted-foreground">
          הקוד פתוח לכולם:{" "}
          <a href={REPO} className={ext} target="_blank" rel="noreferrer">
            src/lib/rating
          </a>
          . הדירוגים לא נשמרים, אלא מחושבים מחדש מרשימת המשחקים, כך שאותם משחקים תמיד נותנים אותה טבלה.
        </p>
      </Section>

      <Section id="history" title="משחקים שיובאו מלפני כן">
        <p>
          לפני האפליקציה, משחקי המועדון נרשמו במערכת אחרת. המידע משם יובא ב-16 בדצמבר 2026:{" "}
          <Num>{SPX.total}</Num> משחקים מ-29 ביוני עד 13 בדצמבר 2026, יחד עם השחקנים והתמונות שלהם.
        </p>
        <Card>
          <p className="font-semibold">מי ברשימת המועדון</p>
          <p>
            <Num>{SPX.roster}</Num> שחקנים: <Num>{SPX.chole}</Num> הרשומים במועדון Chole במידע שיובא, ועוד{" "}
            <Num>{SPX.guests}</Num> שחקנים ממועדונים אחרים ששיחקו לפחות משחק אחד מול שחקן של Chole (Ben Behar, Tamir
            Hovav, Shai Lilintal, Tom Arie, Avraham Harazi).
          </p>
        </Card>
        <Card>
          <p className="font-semibold text-win">נכלל בדירוג</p>
          <p>
            <Num>{SPX.rated}</Num> משחקים שבהם שני השחקנים ברשימת המועדון. הם נכנסו כמשחקים מאושרים, עם התאריך, התוצאות
            במערכות והפורמט (הטוב מ-3, 5 או 7, לפי מספר המערכות שהמנצח לקח).
          </p>
        </Card>
        <Card>
          <p className="font-semibold">מוצג, אבל לא מדורג</p>
          <p>
            <Num>{SPX.external}</Num> משחקים של שחקן מהמועדון מול מישהו שלא ברשימה. הם מופיעים בפרופיל של השחקן תחת
            &quot;תוצאות נוספות שיובאו (לא מדורגות)&quot;.
          </p>
        </Card>
        <Card>
          <p className="font-semibold text-loss">לא נכלל</p>
          <List>
            <li>
              <b>הדירוגים הישנים.</b> אף דירוג קודם לא הועבר. כולם התחילו מחדש ב-<Rule name="startingRating" />, ו-
              <Num>{SPX.rated}</Num> המשחקים חושבו מחדש לפי הכללים שלמעלה.
            </li>
            <li>
              <b>
                <Num>{SPX.adjustments}</Num> תיקוני דירוג ידניים
              </b>{" "}
              שנעשו במערכת הישנה (כולל ההורדות מ-10 בנובמבר 2026). רק תוצאות של משחקים אמיתיים נספרות.
            </li>
            <li>
              <Num>{SPX.ignored}</Num> משחקים בין שני שחקנים שלא ברשימת המועדון (שחקנים אחרים בערבי אתגר).
            </li>
            <li>
              <Num>{SPX.otherPlayers}</Num> שחקנים במידע שהורד שאף פעם לא שיחקו מול שחקן מהמועדון.
            </li>
            <li>תמונת הצללית שהמערכת הישנה הציגה כברירת מחדל: לשחקנים האלה פשוט אין תמונה.</li>
          </List>
        </Card>
        <p>
          לכן הדירוגים כאן שונים ממספרי הדירוג הישנים: נוסחה אחרת, בלי תיקונים ידניים, ורק משחקים בין שחקני
          המועדון נספרים. סדר השחקנים דומה ברובו.
        </p>
        <List>
          <li>
            שמות שנכתבו כולם באותיות גדולות או קטנות סודרו (&quot;MAURIZIO UZZIELLI&quot; ← &quot;Maurizio
            Uzzielli&quot;). את השמות בעברית מוסיף המועדון.
          </li>
          <li>
            <Num>{SPX.photos}</Num> תמונות נחתכו לריבוע והוקטנו.
          </li>
          <li>הייבוא רק מוסיף מה שחסר. הרצה חוזרת שלו אף פעם לא דורסת שינויים שנעשו באפליקציה: שמות, תמונות, משחקים שבוטלו.</li>
          <li>מעכשיו המשחקים נרשמים כאן.</li>
        </List>
      </Section>

      <p className="text-sm">
        <Link href="/" className={ext}>
          → חזרה לטבלה
        </Link>
      </p>
    </>
  );
}
