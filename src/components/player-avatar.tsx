"use client";

import { useState } from "react";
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
}: {
  id: string;
  name: string;
  url: string | null;
  size?: number;
  className?: string;
  /** The page's main image (a profile's photo): load it right away instead of lazily. */
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)) };
  if (url && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- pre-sized 256px WebP from Storage; no Vercel image quota
      <img
        src={url}
        alt=""
        width={size}
        height={size}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        onError={() => setFailed(true)}
        className={cn("shrink-0 rounded-full object-cover bg-muted", className)}
        style={style}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-medium text-white", className)}
      style={{ ...style, backgroundColor: COLORS[hash(id) % COLORS.length] }}
    >
      {initials(name)}
    </span>
  );
}
