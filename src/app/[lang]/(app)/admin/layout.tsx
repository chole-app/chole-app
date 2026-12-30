import { Suspense } from "react";
import { PageLoader } from "@/components/ping-pong-loader";
import { adminCounts } from "@/server/admin-queries";
import { getMe, requireAdminPage } from "@/server/auth";
import { getT } from "@/server/i18n";
import { RefreshRatingsButton } from "./admin-client";
import { type AdminTab, AdminTabs } from "./admin-tabs";

export default async function AdminLayout({ children }: LayoutProps<"/[lang]/admin">) {
  const { t } = await getT();
  const tabs: AdminTab[] = [
    { href: "/admin", label: t.admin.matches },
    { href: "/admin/players", label: t.admin.players },
    { href: "/admin/prizes", label: t.competition.admin.tab },
    { href: "/admin/night", label: t.admin.clubNight.title },
    { href: "/admin/log", label: t.admin.log },
    { href: "/admin/settings", label: t.admin.settings },
  ];
  return (
    // On desktop the admin pages break out of the app's phone-width column (max-w-lg) to a wide one.
    <div className="space-y-4 lg:mx-[calc((100%_-_min(72rem,100vw_-_3rem))/2)]">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">{t.admin.title}</h1>
        <RefreshRatingsButton />
      </div>
      <Suspense fallback={<AdminTabs tabs={tabs} />}>
        <TabsWithCounts tabs={tabs} />
      </Suspense>
      <Suspense fallback={<PageLoader className="h-96" />}>
        <Gate>{children}</Gate>
      </Suspense>
    </div>
  );
}

/** Every admin page sits behind this (and every admin action re-checks with requireAdmin). */
async function Gate({ children }: { children: React.ReactNode }) {
  await requireAdminPage("/admin");
  return <>{children}</>;
}

/** The tabs again, with counts: players, and matches waiting on someone (red when any are disputed). */
async function TabsWithCounts({ tabs }: { tabs: AdminTab[] }) {
  const me = await getMe();
  if (me?.role !== "admin" || me.status !== "active") return <AdminTabs tabs={tabs} />;
  const c = await adminCounts();
  const counted = tabs.map((tab) =>
    tab.href === "/admin"
      ? { ...tab, count: c.disputed + c.pending, alert: c.disputed > 0 }
      : tab.href === "/admin/players"
        ? { ...tab, count: c.players }
        : tab,
  );
  return <AdminTabs tabs={counted} />;
}
