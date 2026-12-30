"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LogOut, Menu, X, LayoutDashboard, Users, School, ClipboardList,
  Award, Download, BarChart3, ShieldCheck, KeyRound,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { cn, initials } from "@/lib/utils";
import type { AuthUser } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { ThemeSwitcher } from "@/components/theme-provider";
import { UniversityLogo } from "@/components/university-logo";

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard, Users, School, ClipboardList, Award, Download, BarChart3, ShieldCheck,
};

export interface NavItem {
  href: string;
  label: string;
  /** Icon name string (never a component function — layouts are Server Components). */
  icon: string;
  /** Only visible to Primary/Superior Admins. */
  adminOnly?: boolean;
}

interface ProfileDetails {
  rollNo?: string | null;
  studentClass?: string | null;
  section?: string | null;
}

export function AppShell({
  user,
  nav,
  children,
}: {
  user: AuthUser;
  nav: NavItem[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [loggingOut, setLoggingOut] = React.useState(false);
  const [profile, setProfile] = React.useState<ProfileDetails | null>(null);
  const [activeExamId, setActiveExamId] = React.useState<string | null>(null);
  const isCoAdmin = user.adminLevel === "CO_ADMIN";
  const visibleNav = isCoAdmin ? nav.filter((item) => !item.adminOnly) : nav;
  // While a Student has an IN_PROGRESS exam, hide the sidebar and Sign out and lock them in the exam.
  const examLockActive = user.role === "STUDENT" && Boolean(activeExamId);

  React.useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<{ user?: ProfileDetails }>("/api/auth/me", { silent: true });
        if (active && res.user) setProfile(res.user);
      } catch {
        // Silent — profile extras are optional.
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(() => {
    if (user.role !== "STUDENT") return;
    let active = true;
    const onExamStarted = (event: Event) => {
      const examId = (event as CustomEvent<{ examId?: string }>).detail?.examId;
      if (active && examId) setActiveExamId(examId);
    };
    window.addEventListener("mrdu:exam-started", onExamStarted);
    void apiFetch<{ activeExamId: string | null }>("/api/student/exam-session", { silent: true })
      .then((res) => {
        if (active) setActiveExamId(res.activeExamId);
      })
      .catch(() => {});
    return () => {
      active = false;
      window.removeEventListener("mrdu:exam-started", onExamStarted);
    };
  }, [user.role, pathname]);

  React.useEffect(() => {
    if (!examLockActive || !activeExamId) return;
    const takePath = `/student/exams/${activeExamId}/take`;
    if (pathname !== takePath) router.replace(takePath);
  }, [examLockActive, activeExamId, pathname, router]);

  async function logout() {
    if (examLockActive) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Could not sign out");
    } finally {
      setLoggingOut(false);
    }
  }

  const sidebar = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-200">
      <div className="flex h-16 items-center gap-2.5 border-b border-slate-800 px-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white p-0.5">
          <UniversityLogo size="sm" compact className="rounded-md" />
        </div>
        <div className="min-w-0">
          <span className="block text-xs font-semibold uppercase tracking-wider text-blue-400">
            MRDU
          </span>
          <span className="block text-base font-bold leading-tight tracking-tight text-white">Exam Portal</span>
        </div>
        {isCoAdmin && (
          <span className="ml-auto rounded-md border border-amber-400/50 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
            CO-ADMIN
          </span>
        )}
      </div>
      <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Main navigation">
        {visibleNav.map((item) => {
          const active = pathname === item.href || (item.href !== visibleNav[0].href && pathname.startsWith(item.href + "/"));
          const Icon = ICONS[item.icon] ?? LayoutDashboard;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
                active ? "bg-blue-600 text-white shadow-sm" : "text-slate-300 hover:bg-slate-800 hover:text-white"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-slate-800 p-4">
        <div className="mb-3 flex justify-center">
          <ThemeSwitcher compact />
        </div>
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-500/20 text-xs font-semibold text-blue-200">
            {initials(user.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{user.name}</p>
            <p className="truncate text-xs text-slate-400">
              {isCoAdmin ? "CO-ADMIN" : user.role === "ADMIN" ? "PRIMARY ADMIN" : user.role}
            </p>
            {(profile?.rollNo || profile?.studentClass || profile?.section) && (
              <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-slate-400">
                {profile?.rollNo && (
                  <span>{user.role === "FACULTY" ? "Faculty ID" : "Roll No"}: {profile.rollNo}</span>
                )}
                {profile?.studentClass && <span>Branch: {profile.studentClass}</span>}
                {profile?.section && <span>Section: {profile.section}</span>}
              </div>
            )}
          </div>
        </div>
        <div className="space-y-2">
          {(user.role === "STUDENT" || user.role === "FACULTY") && (
            <Link href="/profile" onClick={() => setOpen(false)} className="block">
              <Button variant="ghost" size="sm" className="w-full justify-start text-slate-300 hover:bg-slate-800 hover:text-white">
                <ShieldCheck className="h-3.5 w-3.5" /> Profile &amp; Security
              </Button>
            </Link>
          )}
          <Link href="/change-password" onClick={() => setOpen(false)} className="block">
            <Button variant="ghost" size="sm" className="w-full justify-start text-slate-300 hover:bg-slate-800 hover:text-white">
              <KeyRound className="h-3.5 w-3.5" /> Change Password
            </Button>
          </Link>
          <Button variant="secondary" size="sm" className="w-full bg-slate-800 text-slate-100 hover:bg-slate-700" onClick={logout} disabled={loggingOut}>
            <LogOut className="h-3.5 w-3.5" /> {loggingOut ? "Signing out…" : "Sign out"}
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      {!examLockActive && <aside className="hidden w-60 shrink-0 lg:block print:hidden">{sidebar}</aside>}
      {!examLockActive && open && (
        <div className="fixed inset-0 z-50 lg:hidden print:hidden">
          <div className="absolute inset-0 bg-slate-950/60" onClick={() => setOpen(false)} />
          <div className="relative h-full w-64">
            <button className="absolute right-2 top-3 z-10 text-white" onClick={() => setOpen(false)} aria-label="Close menu">
              <X className="h-5 w-5" />
            </button>
            {sidebar}
          </div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between gap-3 border-b bg-white px-4 print:hidden">
          <div className="flex min-w-0 items-center gap-2 font-semibold lg:hidden">
            <UniversityLogo size="sm" compact className="rounded-md" />
            <span className="truncate text-sm">MRDU Exam Portal</span>
            {isCoAdmin && (
              <span className="shrink-0 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                CO-ADMIN
              </span>
            )}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden truncate text-xs text-muted-foreground sm:inline">
              {user.name}
            </span>
            <ThemeSwitcher compact />
            {!examLockActive && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={logout}
                  disabled={loggingOut}
                  aria-label="Sign out"
                  title="Sign out"
                >
                  <LogOut className="h-4 w-4" />
                  <span className="hidden sm:inline">{loggingOut ? "Signing out…" : "Sign out"}</span>
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="lg:hidden"
                  onClick={() => setOpen(true)}
                  aria-label="Open menu"
                >
                  <Menu className="h-5 w-5" />
                </Button>
              </>
            )}
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 sm:p-6 lg:p-8 print:max-w-none print:p-0">{children}</main>
      </div>
    </div>
  );
}
