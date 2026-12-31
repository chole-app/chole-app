import { getT } from "@/server/i18n";
import { PrizesNav } from "./prizes-nav";

export default async function AdminPrizesLayout({ children }: LayoutProps<"/[lang]/admin/prizes">) {
  const { t } = await getT();
  const { nav } = t.competition.admin;
  return (
    <div className="space-y-5">
      <PrizesNav
        items={[
          { href: "/admin/prizes", label: nav.manage },
          { href: "/admin/prizes/points", label: nav.points },
          { href: "/admin/prizes/settings", label: nav.settings },
          { href: "/admin/prizes/forecast", label: nav.forecast },
        ]}
      />
      {children}
    </div>
  );
}
