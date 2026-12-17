import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requirePlayerPage } from "@/server/auth";

// Bottom-nav "Profile": your own profile, or log in first.
export default function MePage() {
  return (
    <Suspense>
      <Go />
    </Suspense>
  );
}

async function Go(): Promise<null> {
  const me = await requirePlayerPage("/me");
  redirect(`/players/${me.id}`);
}
