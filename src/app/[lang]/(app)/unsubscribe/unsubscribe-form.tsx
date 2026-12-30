"use client";

import { useState, useTransition } from "react";
import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { isNextControlFlowError, reloadIfStaleAction } from "@/lib/action-client";
import { unfollowByLink } from "@/server/actions/follow";
import { unsubscribeEmail } from "@/server/actions/unsubscribe";

/** A button, not an automatic unsubscribe on load: link scanners open email links too. */
export function UnsubscribeForm({ playerId, token, kind }: { playerId: string; token: string; kind: "notify" | "night" | "admin" | "matches" }) {
  const { t } = useT();
  const u = kind === "notify" ? t.unsubscribe : { ...t.unsubscribe, ...t.unsubscribe[kind] };
  const [state, setState] = useState<"ask" | "done" | "invalid">(playerId && token ? "ask" : "invalid");
  const [pending, start] = useTransition();

  if (state === "invalid") return <p className="text-muted-foreground">{t.unsubscribe.invalid}</p>;
  if (state === "done")
    return (
      <div className="space-y-2">
        <p>{u.done}</p>
        <p className="text-sm text-muted-foreground">{t.unsubscribe.turnBackOn}</p>
      </div>
    );
  return (
    <div className="space-y-4">
      <p>{u.question}</p>
      <Button
        disabled={pending}
        onClick={() =>
          start(async () => {
            try {
              const r = await unsubscribeEmail(playerId, token, kind);
              setState(r.ok ? "done" : "invalid");
            } catch (err) {
              if (isNextControlFlowError(err)) throw err;
              if (reloadIfStaleAction(err)) return;
              console.error(err);
              setState("invalid");
            }
          })
        }
      >
        {u.confirm}
      </Button>
    </div>
  );
}

/** The "Unfollow" link in a follow email. */
export function UnfollowForm({ followerId, followedId, token, name }: { followerId: string; followedId: string; token: string; name: string | null }) {
  const { t } = useT();
  const [state, setState] = useState<"ask" | "done" | "invalid">("ask");
  const [pending, start] = useTransition();
  if (!name || state === "invalid") return <p className="text-muted-foreground">{t.unsubscribe.invalid}</p>;
  if (state === "done") return <p>{t.follow.unfollowed(name)}</p>;
  return (
    <div className="space-y-4">
      <p>{t.follow.unfollowQuestion(name)}</p>
      <Button
        disabled={pending}
        onClick={() =>
          start(async () => {
            try {
              const r = await unfollowByLink(followerId, followedId, token);
              setState(r.ok ? "done" : "invalid");
            } catch (err) {
              if (isNextControlFlowError(err)) throw err;
              if (reloadIfStaleAction(err)) return;
              console.error(err);
              setState("invalid");
            }
          })
        }
      >
        {t.follow.unfollow}
      </Button>
    </div>
  );
}
