"use client";

import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { localizedPath } from "@/lib/site";
import { useT } from "./i18n-provider";

/**
 * Shares this page's public link (/en/… for English), so the WhatsApp preview and the page the
 * recipient opens are in the language it was shared in.
 */
export function ShareButton({ path, title }: { path: string; title: string }) {
  const { t, locale } = useT();
  async function share() {
    const url = `${window.location.origin}${localizedPath(locale, path)}`;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
      } catch {
        // Cancelled by the user.
      }
      return;
    }
    await navigator.clipboard.writeText(url);
    toast.success(t.share.copied);
  }
  return (
    <Button variant="outline" size="sm" onClick={share}>
      <Share2 />
      {t.share.button}
    </Button>
  );
}
