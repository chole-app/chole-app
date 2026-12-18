"use client";

import { useState, useTransition } from "react";
import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { unsubscribeEmail } from "@/server/actions/unsubscribe";

/** A button, not an automatic unsubscribe on load: link scanners open email links too. */
export function UnsubscribeForm({ playerId, token, kind }: { playerId: string; token: string; kind: "notify" | "admin" | "matches" }) {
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
            const r = await unsubscribeEmail(playerId, token, kind);
            setState(r.ok ? "done" : "invalid");
          })
        }
      >
        {u.confirm}
      </Button>
    </div>
  );
}
