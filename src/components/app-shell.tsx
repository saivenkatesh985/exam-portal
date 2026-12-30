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
    <div className="flex h-full flex-col border-r border-slate-200/80 bg-white">
      <div className="flex h-16 items-center gap-3 border-b border-slate-200/80 px-5">
        <UniversityLogo size="sm" className="rounded-xl" />
        <div className="min-w-0">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-emerald-600">MRDU</span>
          <span className="block text-sm font-extrabold leading-tight tracking-tight text-slate-900">Academic Portal</span>
        </div>
        {isCoAdmin && (
          <span className="ml-auto rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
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
                "group flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors",
                active
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 shadow-xs"
                  : "border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              )}
            >
              <Icon className={cn("h-4 w-4 shrink-0 transition-transform group-hover:scale-105", active ? "text-emerald-600" : "text-slate-400")} />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-slate-200/80 p-4">
        <div className="mb-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700">
              {initials(user.name)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-slate-900">{user.name}</p>
              <p className="truncate text-[10px] font-bold uppercase tracking-wider text-emerald-600">
                {isCoAdmin ? "CO-ADMIN" : user.role === "ADMIN" ? "PRIMARY ADMIN" : user.role}
              </p>
              {(profile?.rollNo || profile?.studentClass || profile?.section) && (
                <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                  {profile?.rollNo && (
                    <span className="font-code text-[10px] font-semibold text-slate-600">
                      {user.role === "FACULTY" ? "ID" : "Roll"}: {profile.rollNo}
                    </span>
                  )}
                  {profile?.studentClass && <span>{profile.studentClass}</span>}
                  {profile?.section && <span>{profile.section}</span>}
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="mb-3 flex justify-center">
          <ThemeSwitcher compact />
        </div>
        <div className="space-y-1.5">
          {(user.role === "STUDENT" || user.role === "FACULTY") && (
            <Link href="/profile" onClick={() => setOpen(false)} className="block">
              <Button variant="ghost" size="sm" className="w-full justify-start rounded-xl text-slate-600 hover:bg-emerald-50 hover:text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" /> Profile &amp; Security
              </Button>
            </Link>
          )}
          <Link href="/change-password" onClick={() => setOpen(false)} className="block">
            <Button variant="ghost" size="sm" className="w-full justify-start rounded-xl text-slate-600 hover:bg-emerald-50 hover:text-emerald-700">
              <KeyRound className="h-3.5 w-3.5" /> Change Password
            </Button>
          </Link>
          <Button
            variant="outline"
            size="sm"
            className="w-full rounded-xl border-slate-200 text-slate-700 hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700"
            onClick={logout}
            disabled={loggingOut}
          >
            <LogOut className="h-3.5 w-3.5" /> {loggingOut ? "Signing out…" : "Sign out"}
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="mrdu-app flex min-h-screen bg-slate-50">
      {!examLockActive && <aside className="hidden w-64 shrink-0 lg:block print:hidden">{sidebar}</aside>}
      {!examLockActive && open && (
        <div className="fixed inset-0 z-50 animate-fade-in lg:hidden print:hidden">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs" onClick={() => setOpen(false)} />
          <div className="relative h-full w-64 animate-zoom-in-95">
            <button className="absolute right-2 top-3 z-10 rounded-lg bg-slate-100 p-1.5 text-slate-600 hover:bg-slate-200" onClick={() => setOpen(false)} aria-label="Close menu">
              <X className="h-4 w-4" />
            </button>
            {sidebar}
          </div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur-md print:hidden">
          <div className="flex min-w-0 items-center gap-2.5 font-semibold lg:hidden">
            <UniversityLogo size="sm" className="rounded-xl" />
            <div className="min-w-0">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-emerald-600">MRDU</span>
              <span className="block truncate text-sm font-extrabold tracking-tight text-slate-900">Academic Portal</span>
            </div>
            {isCoAdmin && (
              <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                CO-ADMIN
              </span>
            )}
          </div>
          <div className="ml-auto flex items-center gap-2.5">
            <span className="hidden truncate text-xs font-semibold text-slate-600 sm:inline">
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
                  className="rounded-xl border-slate-200 text-slate-700 hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700"
                >
                  <LogOut className="h-4 w-4" />
                  <span className="hidden sm:inline">{loggingOut ? "Signing out…" : "Sign out"}</span>
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="rounded-xl text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 lg:hidden"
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
