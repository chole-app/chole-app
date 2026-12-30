import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CLUB_DETAIL_KEYS, type ClubDetails } from "@/lib/club-details";
import { db } from "./db";

export const CLUB_DETAILS_TAG = "club-details";

export async function readClubDetails(): Promise<ClubDetails> {
  const { data, error } = await db().from("club_details").select(CLUB_DETAIL_KEYS.join(", ")).single();
  if (error) throw new Error(`club_details: ${error.message}`);
  return data as unknown as ClubDetails;
}

/** Cached for long: adminSetClubDetails and "Refresh ratings" call updateTag('club-details'). */
export async function getClubDetails(): Promise<ClubDetails> {
  "use cache";
  cacheTag(CLUB_DETAILS_TAG);
  cacheLife("days");
  return readClubDetails();
}
