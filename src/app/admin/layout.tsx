import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { AppShell, type NavItem } from "@/components/app-shell";

const nav: NavItem[] = [
  { href: "/admin/dashboard", label: "Dashboard", icon: "LayoutDashboard" },
  { href: "/admin/users", label: "Users", icon: "Users" },
  { href: "/admin/classes", label: "Classes", icon: "School" },
  { href: "/admin/exams", label: "Exams", icon: "ClipboardList" },
  { href: "/faculty/exams/new", label: "Create Exam", icon: "ClipboardList", adminOnly: true },
  { href: "/admin/marks", label: "Marks", icon: "Award" },
  { href: "/admin/exports", label: "Download Center", icon: "Download" },
  { href: "/admin/analytics", label: "Analytics", icon: "BarChart3" },
  { href: "/admin/audit", label: "Audit Log", icon: "ShieldCheck", adminOnly: true },
  { href: "/admin/system", label: "System Controls", icon: "ShieldCheck", adminOnly: true },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login?stale=1");
  if (user.role !== "ADMIN") redirect("/faculty/dashboard");
  return <AppShell user={user} nav={nav}>{children}</AppShell>;
}
