import { AppLink as Link } from "@/components/app-link";
import { nameIn } from "@/lib/i18n";
import { requireAdminPage } from "@/server/auth";
import { auditLog } from "@/server/admin-queries";
import { getT } from "@/server/i18n";
import { getRatings } from "@/server/queries";

export default async function AdminLogPage() {
  await requireAdminPage("/admin/log");
  const [{ t, locale }, rows, r] = await Promise.all([getT(), auditLog(), getRatings()]);
  const fmt = new Intl.DateTimeFormat(locale === "he" ? "he-IL" : "en-GB", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Jerusalem",
  });
  const view = rows.map((a) => {
    const actor = r.byId[a.actorId];
    const href = a.targetId ? (a.targetType === "match" ? `/matches/${a.targetId}` : `/players/${a.targetId}`) : null;
    const target = a.targetType === "player" && a.targetId && r.byId[a.targetId] ? nameIn(r.byId[a.targetId], locale) : a.targetId?.slice(0, 8);
    // Stored as "competition.…"; everyone knows it as the prizes.
    const action = a.action.replace(/^competition\./, "prizes.");
    return { a, action, actor: actor ? nameIn(actor, locale) : "—", href, target, when: fmt.format(new Date(a.createdAt)) };
  });
  const th = "px-3 py-2 text-start font-medium";
  return (
    <>
      {/* Desktop: a table, one column per field. */}
      <div className="hidden overflow-hidden rounded-xl border bg-card lg:block">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className={th}>{t.admin.colTime}</th>
              <th className={th}>{t.admin.colBy}</th>
              <th className={th}>{t.admin.colAction}</th>
              <th className={th}>{t.admin.colTarget}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {view.map(({ a, action, actor, href, target, when }) => (
              <tr key={a.id} className="hover:bg-muted/40">
                <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                  <span dir="ltr">{when}</span>
                </td>
                <td className="px-3 py-2">{actor}</td>
                <td className="px-3 py-2">
                  <span className="font-mono text-xs" dir="ltr">
                    {action}
                  </span>
                </td>
                <td className="px-3 py-2">
                  {href ? (
                    <Link href={href} className="text-accent underline">
                      {target}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y rounded-xl border bg-card text-sm lg:hidden">
        {view.map(({ a, action, actor, href, target, when }) => (
          <li key={a.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-2">
            <span className="font-mono text-xs" dir="ltr">
              {action}
            </span>
            {href ? (
              <Link href={href} className="text-accent underline">
                {target}
              </Link>
            ) : null}
            <span className="ms-auto text-xs text-muted-foreground">
              {actor} · <span dir="ltr">{when}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
