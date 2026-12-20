"use client";

import { useEffect } from "react";
import { applyLargeText, LARGE_TEXT_CLASS } from "@/lib/text-size";

/** Keeps this device in step with the player's saved text size (and resets it when logged out). */
export function TextSizeSync({ large }: { large: boolean }) {
  useEffect(() => {
    if (document.documentElement.classList.contains(LARGE_TEXT_CLASS) !== large) applyLargeText(large);
    else if (large !== document.cookie.split("; ").includes("large_text=1")) applyLargeText(large);
  }, [large]);
  return null;
}
