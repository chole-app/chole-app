import type { Dict } from "@/lib/i18n";

/** "2027-02" → "February 2027" */
export function monthName(t: Dict, month: string): string {
  const [y, m] = month.split("-").map(Number);
  return t.competition.monthYear(t.months[m - 1], y);
}
