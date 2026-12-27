"use client";

import { BellPlus, BellRing } from "lucide-react";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { setFollow } from "@/server/actions/follow";

/** Follow / Following: get a notification whenever this player wins or loses a match. */
export function FollowButton({ playerId, name, following }: { playerId: string; name: string; following: boolean }) {
  const { t } = useT();
  const [on, setOn] = useOptimistic(following);
  const [pending, start] = useTransition();
  const Icon = on ? BellRing : BellPlus;
  return (
    <Button
      type="button"
      size="sm"
      variant={on ? "outline" : "default"}
      className="shrink-0"
      aria-pressed={on}
      aria-label={`${on ? t.follow.following : t.follow.follow}: ${name}`}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const next = !on;
          setOn(next);
          try {
            const r = await setFollow(playerId, next);
            if (!r.ok) return void toast.error(t.common.error);
            if (!next) toast.success(t.follow.unfollowed(name));
            else if (r.data.reachable) toast.success(t.follow.followed(name));
            else toast.warning(t.follow.unreachable);
          } catch {
            toast.error(t.common.error);
          }
        })
      }
    >
      <Icon className="size-4" aria-hidden />
      {on ? t.follow.following : t.follow.follow}
    </Button>
  );
}
