import { Gift } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackButton } from "@/components/back-button";
import { PageLoader } from "@/components/ping-pong-loader";
import { clubTime, clubToday } from "@/lib/dates";
import { type Dict, formatDay, nameIn } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { competitionPage, getMyVoucher } from "@/server/competition";
import { getT } from "@/server/i18n";
import { getRatings } from "@/server/queries";
import { VoucherClock, VoucherRefresh } from "./voucher-client";

export const metadata: Metadata = { title: "Voucher", robots: { index: false } };

// What a player shows at the club to get a redeemed prize. Only the player can open it.
export default function VoucherPage({ params }: PageProps<"/[lang]/prizes/voucher/[id]">) {
  return (
    <Suspense fallback={<PageLoader className="h-[600px]" />}>
      <Voucher params={params} />
    </Suspense>
  );
}

const dayWithYear = (t: Dict, iso: string) => {
  const day = clubToday(new Date(iso));
  return `${formatDay(t, day)} ${day.slice(0, 4)}`;
};

async function Voucher({ params }: { params: PageProps<"/[lang]/prizes/voucher/[id]">["params"] }) {
  const [{ id }, { t, locale }, { me }, { byId }] = await Promise.all([params, getT(), competitionPage(), getRatings()]);
  const voucher = me ? await getMyVoucher(byId, me.id, id) : null;
  if (!voucher) notFound();
  const { redemption: x, player, imageUrl } = voucher;
  const c = t.competition;
  const v = c.voucher;
  const pending = x.status === "pending";
  const prize = locale === "he" ? x.prizeNameHe : x.prizeNameEn;

  return (
    <div className="mx-auto max-w-sm space-y-4">
      <BackButton fallback="/prizes" />
      <article className="overflow-hidden rounded-3xl border bg-card text-center">
        <p
          className={cn(
            "px-4 py-4 text-2xl font-bold",
            pending && "bg-[#df8928] text-[#0f1e18]",
            x.status === "delivered" && "bg-[#59b47d] text-[#0f1e18]",
            x.status === "cancelled" && "bg-secondary text-muted-foreground",
          )}
        >
          {c.redemptions[x.status]}
        </p>
        <div className="space-y-1 px-5 pt-5 pb-6">
          {imageUrl ? (
            <img src={imageUrl} alt="" className={cn("mx-auto mb-4 size-44 rounded-2xl object-cover", !pending && "opacity-40 grayscale")} />
          ) : (
            <div className="mx-auto mb-4 flex size-44 items-center justify-center rounded-2xl bg-secondary text-accent">
              <Gift className={cn("size-20", !pending && "opacity-40 grayscale")} aria-hidden />
            </div>
          )}
          <h1 className="text-2xl leading-tight font-bold">{prize}</h1>
          <p className="text-xl font-medium">{nameIn(player, locale)}</p>
        </div>
        <div className="relative space-y-3 border-t-2 border-dashed px-5 py-4">
          {/* The notches of a paper voucher. */}
          <span className="absolute -start-3 -top-3 size-6 rounded-full border bg-background" aria-hidden />
          <span className="absolute -end-3 -top-3 size-6 rounded-full border bg-background" aria-hidden />
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{v.redeemed}</dt>
              <dd className="font-medium">{dayWithYear(t, x.redeemedAt)}</dd>
            </div>
            {!pending && x.handledAt && (
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{x.status === "delivered" ? c.redemptions.delivered : v.cancelled}</dt>
                <dd className="font-medium">
                  {dayWithYear(t, x.handledAt)}, {clubTime(x.handledAt)}
                </dd>
              </div>
            )}
          </dl>
          {pending && <VoucherClock label={v.timeNow} />}
        </div>
      </article>
      <p className="text-center text-sm">{pending ? v.show : x.status === "delivered" ? v.used : v.refunded}</p>
      {pending && <VoucherRefresh />}
    </div>
  );
}
