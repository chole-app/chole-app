"use client";

import { useState } from "react";
import { useT } from "@/components/i18n-provider";
import { Delta } from "@/components/num";
import type { MatchFormat, Preview } from "@/lib/rating/replay";
import { cn } from "@/lib/utils";

/** Profile head to head: "If you win / If you lose", with a format switch (longer formats count more). */
export function WhatIf({ previews, defaultFormat }: { previews: Record<MatchFormat, Preview>; defaultFormat: MatchFormat }) {
  const { t } = useT();
  const [format, setFormat] = useState<MatchFormat>(defaultFormat);
  const p = previews[format];
  return (
    <div className="space-y-2">
      <div role="radiogroup" aria-label={t.log.format} className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1 text-xs">
        {([3, 5, 7] as const).map((f) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={format === f}
            onClick={() => setFormat(f)}
            className={cn(
              "rounded-md py-1 transition-colors",
              format === f ? "bg-card font-medium text-foreground shadow-sm" : "text-muted-foreground hover:bg-card/60",
            )}
          >
            {t.log.bestOf(f)}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 text-center text-sm">
        <div className="rounded-lg bg-muted p-2">
          <p className="text-muted-foreground">{t.log.ifWin}</p>
          <Delta value={p.win.self} className="text-lg font-semibold" />
        </div>
        <div className="rounded-lg bg-muted p-2">
          <p className="text-muted-foreground">{t.log.ifLose}</p>
          <Delta value={p.loss.self} className="text-lg font-semibold" />
        </div>
      </div>
    </div>
  );
}
