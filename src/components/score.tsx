import { cn } from "@/lib/utils";

/**
 * "3-1" between a winner and a loser. Laid out with the page direction (not forced LTR like
 * <Num>), so the winner's sets sit next to the winner: on the left in English, on the right
 * in Hebrew.
 */
export function Score({ winner, loser, className }: { winner: number; loser: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center tabular-nums", className)}>
      <span>{winner}</span>
      <span aria-hidden>-</span>
      <span>{loser}</span>
    </span>
  );
}

/** A win-loss record, "4-0". Follows the reading direction like <Score>: wins first, so on the right in Hebrew (נ-ה). */
export function WinLoss({ wins, losses, className }: { wins: number; losses: number; className?: string }) {
  return <Score winner={wins} loser={losses} className={className} />;
}
