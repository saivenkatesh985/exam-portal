import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { HOME_BY_ROLE } from "@/lib/rbac";
import { AppShell, type NavItem } from "@/components/app-shell";
import { ProfileSecurity } from "./profile-security";

const studentNav: NavItem[] = [
  { href: "/student/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
  { href: "/student/results", label: "My Results", icon: "Award" },
  { href: "/profile", label: "Profile & Security", icon: "ShieldCheck" },
];

const facultyNav: NavItem[] = [
  { href: "/faculty/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
  { href: "/faculty/exams", label: "My Exams", icon: "ClipboardList" },
  { href: "/faculty/question-bank", label: "Question Bank", icon: "Award" },
  { href: "/faculty/exports", label: "Marksheets", icon: "Download" },
  { href: "/profile", label: "Profile & Security", icon: "ShieldCheck" },
];

export default async function ProfilePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?stale=1");
  if (user.role !== "STUDENT" && user.role !== "FACULTY") redirect(HOME_BY_ROLE[user.role]);
  if (user.mustChangePassword) redirect("/change-password");
  return (
    <AppShell user={user} nav={user.role === "STUDENT" ? studentNav : facultyNav}>
      <ProfileSecurity user={user} />
    </AppShell>
  );
}
