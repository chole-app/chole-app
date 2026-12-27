import { getMe } from "@/server/auth";
import { ActiveNow } from "./active-now";

/** Who is at the club is only for logged-in players. Needs a <Suspense> around it. */
export async function ActiveNowGate() {
  const me = await getMe();
  return <ActiveNow viewer={me?.status === "active" ? me.id : null} />;
}
