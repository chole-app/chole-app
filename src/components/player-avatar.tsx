"use client";

import { useLayoutEffect, useState } from "react";
import { useActiveNow } from "@/components/active-now";
import { useT } from "@/components/i18n-provider";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const COLORS = ["#df8928", "#59b47d", "#32604d", "#c6b96b", "#529bb1", "#b8613a", "#7a6bb0", "#3f8f8a"];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** First letter of the first and last word (works for Hebrew and English). */
export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = [...words[0]][0] ?? "";
  const last = words.length > 1 ? ([...words[words.length - 1]][0] ?? "") : "";
  return (first + last).toUpperCase();
}

export function PlayerAvatar({
  id,
  name,
  url,
  size = 40,
  className,
  priority = false,
  enlarge = false,
}: {
  id: string;
  name: string;
  url: string | null;
  size?: number;
  className?: string;
  /** The page's main image (a profile's photo): load it right away instead of lazily. */
  priority?: boolean;
  /** Tap/click to view the photo enlarged in a dialog (only when not inside a link/button). */
  enlarge?: boolean;
}) {
  const { t } = useT();
  /** At the club now: checked in, or had a match in the last hour. */
  const active = useActiveNow(id);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => () => setOpen(false), []);
  const style = { width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)) };
  if (url && !failed) {
    const img = (
      // eslint-disable-next-line @next/next/no-img-element -- pre-sized 256px WebP from Storage; no Vercel image quota
      <img
        src={url}
        alt={active ? t.common.activeNow : ""}
        title={active ? t.common.activeNow : undefined}
        width={size}
        height={size}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        onError={() => setFailed(true)}
        className={cn("shrink-0 rounded-full object-cover bg-muted", active && "active-now", className)}
        style={style}
      />
    );
    if (!enlarge) return img;
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={name}
          className="shrink-0 cursor-zoom-in rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {img}
        </button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="w-auto max-w-[calc(100%-2rem)] p-4">
            <DialogHeader>
              <DialogTitle>{name}</DialogTitle>
            </DialogHeader>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={url}
              alt={name}
              className="aspect-square w-72 max-w-[80vw] rounded-2xl bg-muted object-cover"
            />
          </DialogContent>
        </Dialog>
      </>
    );
  }
  return (
    <span
      {...(active ? { role: "img", "aria-label": t.common.activeNow, title: t.common.activeNow } : { "aria-hidden": true })}
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-medium text-white", active && "active-now", className)}
      style={{ ...style, backgroundColor: COLORS[hash(id) % COLORS.length] }}
    >
      {initials(name)}
    </span>
  );
}
