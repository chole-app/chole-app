"use client";

import { ChevronLeft, ChevronRight, Download, Moon, Share2, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AppLink as Link } from "@/components/app-link";
import { useT } from "@/components/i18n-provider";
import { ShareButton } from "@/components/share-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatPeriodHeading,
  renderReviewJpeg,
  type RenderedReview,
  type ReviewPayload,
  type ReviewTheme,
} from "@/lib/review-image";
import { cn } from "@/lib/utils";

export function ReviewClient({
  payload,
  prevHref,
  nextHref,
  weekHref,
  monthHref,
  sharePath,
}: {
  payload: ReviewPayload;
  prevHref: string;
  nextHref: string | null;
  weekHref: string;
  monthHref: string;
  sharePath: string;
}) {
  const { t, locale } = useT();
  const { review } = payload;
  const [theme, setTheme] = useState<ReviewTheme>("dark");
  const [renderedState, setRenderedState] = useState<{ key: string; value: RenderedReview } | null>(null);
  const [sharing, setSharing] = useState(false);

  const renderKey = `${review.period.kind}:${review.period.start}:${locale}:${theme}`;
  const rendered =
    review.matchesCount > 0 && renderedState?.key === renderKey ? renderedState.value : null;
  const rendering = review.matchesCount > 0 && rendered === null;

  const heading = formatPeriodHeading(review.period, t);
  const Prev = locale === "he" ? ChevronRight : ChevronLeft;
  const Next = locale === "he" ? ChevronLeft : ChevronRight;

  useEffect(() => {
    if (review.matchesCount === 0) return;
    let cancelled = false;
    let createdUrl: string | null = null;
    renderReviewJpeg(payload, { locale, theme, t })
      .then((res) => {
        createdUrl = res.url;
        if (cancelled) {
          URL.revokeObjectURL(res.url);
          return;
        }
        setRenderedState({ key: renderKey, value: res });
      })
      .catch(() => {
        if (!cancelled) toast.error(t.common.error);
      });
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [payload, locale, theme, t, review.matchesCount, renderKey]);

  function downloadFile(res: RenderedReview) {
    const a = document.createElement("a");
    a.href = res.url;
    a.download = res.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function handleShare() {
    if (!rendered || sharing) return;
    setSharing(true);
    try {
      const file = new File([rendered.blob], rendered.filename, { type: "image/jpeg" });
      const title = `${t.appName} · ${heading}`;
      if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title, text: title });
        return;
      }
      downloadFile(rendered);
      toast.success(t.review.downloadedToast);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      downloadFile(rendered);
      toast.success(t.review.downloadedToast);
    } finally {
      setSharing(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="grid flex-1 grid-cols-2 rounded-lg bg-muted p-1 text-sm">
          <Link
            href={weekHref}
            className={cn(
              "rounded-md px-3 py-1.5 text-center transition-colors",
              review.period.kind === "week"
                ? "bg-card font-medium text-foreground shadow-sm"
                : "text-muted-foreground hover:bg-card/60",
            )}
          >
            {t.review.week}
          </Link>
          <Link
            href={monthHref}
            className={cn(
              "rounded-md px-3 py-1.5 text-center transition-colors",
              review.period.kind === "month"
                ? "bg-card font-medium text-foreground shadow-sm"
                : "text-muted-foreground hover:bg-card/60",
            )}
          >
            {t.review.month}
          </Link>
        </div>

        <div className="flex rounded-lg bg-muted p-1 text-xs">
          <button
            type="button"
            onClick={() => setTheme("dark")}
            aria-pressed={theme === "dark"}
            className={cn(
              "flex items-center gap-1 rounded-md px-2.5 py-1.5 transition-colors",
              theme === "dark" ? "bg-card font-medium text-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            <Moon className="size-3.5" aria-hidden />
            {t.review.darkTheme}
          </button>
          <button
            type="button"
            onClick={() => setTheme("light")}
            aria-pressed={theme === "light"}
            className={cn(
              "flex items-center gap-1 rounded-md px-2.5 py-1.5 transition-colors",
              theme === "light" ? "bg-card font-medium text-foreground shadow-sm" : "text-muted-foreground",
            )}
          >
            <Sun className="size-3.5" aria-hidden />
            {t.review.lightTheme}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="icon" aria-label={t.review.prevPeriod}>
          <Link href={prevHref}>
            <Prev className="size-5" />
          </Link>
        </Button>
        <div className="flex flex-1 flex-col items-center gap-1 text-center">
          <h1 className="text-lg font-bold">{heading}</h1>
          {review.period.isInProgress && (
            <Badge variant="outline" className="text-[0.6875rem]">
              {t.review.inProgress}
            </Badge>
          )}
        </div>
        {nextHref ? (
          <Button asChild variant="ghost" size="icon" aria-label={t.review.nextPeriod}>
            <Link href={nextHref}>
              <Next className="size-5" />
            </Link>
          </Button>
        ) : (
          <span className="size-9" />
        )}
      </div>

      {review.matchesCount === 0 ? (
        <div className="space-y-3 rounded-xl border bg-card p-6 text-center">
          <p className="text-muted-foreground">{t.review.noData}</p>
          <Button asChild variant="outline">
            <Link href={prevHref}>{t.review.tryPrev}</Link>
          </Button>
        </div>
      ) : (
        <>
          <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
            {rendering || !rendered ? (
              <div className="relative aspect-[4/5] w-full">
                <Skeleton className="h-full w-full rounded-none" />
                <span className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
                  {t.review.preparing}
                </span>
              </div>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- client-generated blob URL
              <img
                src={rendered.url}
                alt={`${t.appName} · ${heading}`}
                className="aspect-[4/5] w-full object-contain"
              />
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              size="lg"
              className="flex-1"
              disabled={rendering || !rendered || sharing}
              onClick={handleShare}
            >
              <Share2 />
              {t.review.shareWhatsApp}
            </Button>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                className="flex-1 sm:flex-none"
                disabled={rendering || !rendered}
                onClick={() => rendered && downloadFile(rendered)}
              >
                <Download />
                {t.review.downloadJpeg}
              </Button>
              <ShareButton path={sharePath} title={`${t.appName} · ${heading}`} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
