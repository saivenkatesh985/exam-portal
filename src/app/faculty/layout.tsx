import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { AppShell, type NavItem } from "@/components/app-shell";
import { requiresTotpSetup } from "@/lib/rbac";

const nav: NavItem[] = [
  { href: "/faculty/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
  { href: "/faculty/exams", label: "My Exams", icon: "ClipboardList" },
  { href: "/faculty/question-bank", label: "Question Bank", icon: "Award" },
  { href: "/faculty/exports", label: "Marksheets", icon: "Download" },
];

export default async function FacultyLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login?stale=1");
  if (user.mustChangePassword) redirect("/change-password");
  if (user.role === "STUDENT") redirect("/student/dashboard");
  if (requiresTotpSetup(user)) redirect("/profile?setup=totp");
  return <AppShell user={user} nav={nav}>{children}</AppShell>;
}
