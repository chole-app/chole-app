"use client";

import { useEffect } from "react";
import { applyTextSize, currentTextSize, TEXT_SIZE_CLASS, type TextSize } from "@/lib/text-size";

/** Keeps this device in step with the player's saved text size (and resets it when logged out). */
export function TextSizeSync({ size }: { size: TextSize }) {
  useEffect(() => {
    const cls = TEXT_SIZE_CLASS[size];
    const shown = cls ? document.documentElement.classList.contains(cls) : !document.documentElement.className.match(/text-x?large/);
    if (!shown || currentTextSize() !== size || document.cookie.includes("large_text=")) applyTextSize(size);
  }, [size]);
  return null;
}
