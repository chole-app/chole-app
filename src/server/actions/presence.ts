"use server";

import type { PresentPlayer } from "@/lib/active-now";
import { type ActionResult, requirePlayer, run } from "../auth";
import { getPresent, setPresence } from "../presence";

/** "I'm here" / "I left" for the logged-in player; returns the new list. */
export async function setHere(here: boolean): Promise<ActionResult<PresentPlayer[]>> {
  return run(async () => {
    const me = await requirePlayer();
    await setPresence(me.id, here === true);
    return getPresent();
  });
}
