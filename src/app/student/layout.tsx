import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { AppShell, type NavItem } from "@/components/app-shell";
import { requiresTotpSetup } from "@/lib/rbac";

const nav: NavItem[] = [
  { href: "/student/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
  { href: "/student/results", label: "My Results", icon: "Award" },
];

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login?stale=1");
  if (user.mustChangePassword) redirect("/change-password");
  if (user.role !== "STUDENT") redirect("/admin/dashboard");
  if (requiresTotpSetup(user)) redirect("/profile?setup=totp");
  return <AppShell user={user} nav={nav}>{children}</AppShell>;
}
