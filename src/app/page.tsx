import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { HOME_BY_ROLE } from "@/lib/rbac";
import { LandingPage } from "@/components/landing/landing-page";

export default async function Home() {
  const user = await getSessionUser();
  // Keep existing signed-in redirect; show the animated landing page only to guests.
  if (user) redirect(HOME_BY_ROLE[user.role]);
  return <LandingPage />;
}
