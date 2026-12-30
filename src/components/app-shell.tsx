"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LogOut, Menu, X, LayoutDashboard, Users, School, ClipboardList,
  Award, Download, BarChart3, ShieldCheck, KeyRound, Bell, Search,
  Clock3, AlertTriangle, History, User2,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { cn, initials } from "@/lib/utils";
import type { AuthUser } from "@/lib/auth";
import { UniversityLogo } from "@/components/university-logo";
import { ThemeSwitcher } from "@/components/theme-provider";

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
  year?: string | null;
  semester?: string | null;
}

function navIconColor(label: string, active: boolean): string {
  if (active) return "text-white";
  if (/upcoming|schedule|deadline|clock/i.test(label)) return "text-amber-500";
  if (/alert|audit|violation|danger/i.test(label)) return "text-rose-500";
  if (/result|history|analytics|passed/i.test(label)) return "text-emerald-600";
  return "text-slate-400";
}

function NavIcon({ label, icon, active }: { label: string; icon: string; active: boolean }) {
  if (/upcoming|schedule|deadline/i.test(label)) return <Clock3 className={cn("w-4 h-4 shrink-0", navIconColor(label, active))} />;
  if (/alert|audit|violation/i.test(label)) return <AlertTriangle className={cn("w-4 h-4 shrink-0", navIconColor(label, active))} />;
  if (/result|history/i.test(label)) return <History className={cn("w-4 h-4 shrink-0", navIconColor(label, active))} />;
  const Icon = ICONS[icon] ?? LayoutDashboard;
  return <Icon className={cn("w-4 h-4 shrink-0", navIconColor(label, active))} />;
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
  const [searchQuery, setSearchQuery] = React.useState("");
  const isCoAdmin = user.adminLevel === "CO_ADMIN";
  const visibleNav = isCoAdmin ? nav.filter((item) => !item.adminOnly) : nav;
  // While a Student has an IN_PROGRESS exam, hide the sidebar and Sign out and lock them in the exam.
  const examLockActive = user.role === "STUDENT" && Boolean(activeExamId);
  const roleTitle =
    user.role === "STUDENT"
      ? "Student Academic Portal"
      : user.role === "FACULTY"
        ? "Faculty Academic Portal"
        : "Admin Academic Portal";
  const identityLabel =
    user.role === "STUDENT" ? "Student Identity" : user.role === "FACULTY" ? "Faculty Identity" : "Administrator Identity";
  const displayId = profile?.rollNo || user.rollNo || user.employeeId || user.email || "—";
  const displayClass = [profile?.studentClass || user.studentClass, profile?.section || user.section].filter(Boolean).join(" · ");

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
    <aside className="w-72 bg-white border-r border-slate-200 flex flex-col justify-between shrink-0 overflow-y-auto select-none" data-purpose="primary-navigation-sidebar">
      <div className="p-3.5 sm:p-4 space-y-5">
        <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/90 shadow-2xs space-y-2">
          <div className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">{identityLabel}</div>
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-slate-900 leading-snug break-words">{user.name}</div>
            <div className="text-xs font-semibold text-slate-700 leading-snug">{user.studentClass || user.branch || (isCoAdmin ? "Co-Administrator" : user.role === "ADMIN" ? "Primary Administrator" : "Faculty")}</div>
            {displayClass && <div className="text-xs font-semibold text-slate-600 leading-snug">{displayClass}</div>}
            {user.role === "STUDENT" && (profile?.year || user.year || profile?.semester || user.semester) && (
              <div className="text-xs font-semibold text-slate-500 leading-snug">
                {[profile?.year || user.year, profile?.semester || user.semester].filter(Boolean).join(" · ")}
              </div>
            )}
          </div>
          <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">{user.role === "FACULTY" ? "Faculty ID:" : "Roll Number:"}</span>
            <span className="font-mono text-xs font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200 shadow-2xs">{displayId}</span>
          </div>
        </div>

        <nav className="space-y-1" data-purpose="primary-navigation">
          {visibleNav.map((item) => {
            const active = pathname === item.href || (item.href !== visibleNav[0].href && pathname.startsWith(item.href + "/"));
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className={cn(
                  "w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] font-semibold transition-colors cursor-pointer",
                  active ? "text-white bg-emerald-600 shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <NavIcon label={item.label} icon={item.icon} active={active} />
                  <span className="whitespace-nowrap">{item.label}</span>
                </span>
                {active && <span className="text-[11px] px-2 py-0.5 rounded-full font-bold shrink-0 bg-white/20 text-white">•</span>}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="p-3.5 sm:p-4 border-t border-slate-200 space-y-1.5">
        <div className="flex justify-center pb-2"><ThemeSwitcher compact /></div>
        {(user.role === "STUDENT" || user.role === "FACULTY") && (
          <Link href="/profile" onClick={() => setOpen(false)} className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-[13px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors">
            <User2 className="w-4 h-4 text-slate-400" /> Profile &amp; Security
          </Link>
        )}
        <Link href="/change-password" onClick={() => setOpen(false)} className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-[13px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors">
          <KeyRound className="w-4 h-4 text-slate-400" /> Change Password
        </Link>
        {!examLockActive && (
          <button
            type="button"
            onClick={logout}
            disabled={loggingOut}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-[13px] font-semibold text-red-600 bg-red-50/50 border border-red-200 hover:bg-red-100 hover:text-red-700 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" /> {loggingOut ? "Signing out…" : "Sign Out"}
          </button>
        )}
      </div>
    </aside>
  );

  return (
    <div className="bg-[#F8FAFC] text-slate-800 min-h-screen flex flex-col font-sans selection:bg-emerald-500 selection:text-white">
      {/* Exact reference sticky header */}
      <header className="bg-white/95 border-b border-slate-200 sticky top-0 z-40 px-3 sm:px-6 py-2 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-4 shadow-xs backdrop-blur-md select-none" data-purpose="application-header">
        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
          <UniversityLogo size="header" />
          <div className="min-w-0">
            <h1 className="text-[13px] sm:text-sm lg:text-base font-bold text-slate-900 leading-tight truncate whitespace-nowrap">{roleTitle}</h1>
            <p className="hidden sm:block text-xs text-slate-500 font-medium truncate">
              {displayClass ? `${displayClass} • Exam & Analytics Portal` : "MRDU • Examination & Analytics Portal"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 lg:gap-3 shrink-0">
          <div className="relative hidden md:block md:w-44 lg:w-64">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search exams, results..."
              className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition-colors"
            />
          </div>

          <div className="hidden lg:block"><ThemeSwitcher compact /></div>

          <button
            type="button"
            aria-label="Notifications"
            title={examLockActive ? "Exam in progress" : "Notifications"}
            className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 transition-colors flex items-center justify-center cursor-pointer shrink-0"
          >
            <Bell className="w-4 h-4 text-slate-500" />
            {examLockActive && (
              <>
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold border-2 border-white flex items-center justify-center">1</span>
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              </>
            )}
          </button>

          <div
            className="hidden md:flex items-center space-x-2.5 bg-slate-50 hover:bg-slate-100/80 px-2.5 lg:px-3.5 py-1.5 rounded-full border border-slate-200 transition-colors cursor-default"
            title={`${user.name} • ${displayId}${displayClass ? ` • ${displayClass}` : ""}`}
          >
            <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center border border-emerald-200 shrink-0">
              <User2 className="w-4 h-4" />
            </div>
            <div className="text-left leading-tight">
              <div className="text-xs font-bold text-slate-900 truncate max-w-[150px]">{user.name}</div>
              <div className="text-[11px] font-semibold text-slate-500 font-mono uppercase max-w-[130px] lg:max-w-[160px] truncate">{displayId}</div>
            </div>
          </div>

          {!examLockActive && (
            <button
              type="button"
              onClick={logout}
              disabled={loggingOut}
              aria-label="Sign Out"
              title="Sign Out"
              className="inline-flex items-center justify-center px-2 sm:px-3 py-1.5 border border-red-200 text-xs font-semibold rounded-lg text-red-600 bg-red-50/50 hover:bg-red-100 hover:text-red-700 transition-colors cursor-pointer shrink-0 whitespace-nowrap active:scale-95"
            >
              <LogOut className="w-3.5 h-3.5 sm:mr-1.5 shrink-0" />
              <span className="hidden sm:inline">{loggingOut ? "Signing out…" : "Sign Out"}</span>
            </button>
          )}

          {!examLockActive && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label="Open menu"
              className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 flex items-center justify-center md:hidden"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Exact reference mobile bar */}
      {!examLockActive && (
        <div className="md:hidden bg-white border-b border-slate-200 px-3 sm:px-4 py-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Menu className="w-4 h-4 shrink-0" />
            <span>{user.role === "STUDENT" ? "Student Menu" : "Menu"}</span>
          </button>
          <span className="text-xs font-bold text-slate-800 truncate whitespace-nowrap font-mono uppercase">
            {displayClass ? `${displayClass} • ` : ""}{displayId}
          </span>
        </div>
      )}

      <div className="flex-1 flex min-w-0">
        {!examLockActive && <div className="hidden md:flex">{sidebar}</div>}
        {!examLockActive && open && (
          <div className="fixed inset-0 z-50 md:hidden flex h-dvh animate-fade-in">
            <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs" onClick={() => setOpen(false)} />
            <div className="relative w-72 max-w-[82vw] bg-white h-full shadow-2xl flex flex-col z-10 animate-zoom-in-95">
              <div className="p-3 border-b border-slate-100 flex items-center justify-between shrink-0">
                <span className="text-xs font-bold text-slate-900">Navigation</span>
                <button type="button" onClick={() => setOpen(false)} className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
                <div className="[&>aside]:border-r-0 [&>aside]:w-full">{sidebar}</div>
              </div>
            </div>
          </div>
        )}
        <main className="flex-1 min-w-0 bg-[#F8FAFC] p-4 sm:p-6 print:p-0">{children}</main>
      </div>
    </div>
  );
}
