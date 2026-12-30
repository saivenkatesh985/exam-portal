"use client";

import Link from "next/link";
import {
  ArrowRight,
  Award,
  BarChart3,
  ClipboardCheck,
  KeyRound,
  LogIn,
  ShieldCheck,
  Smartphone,
  Users,
} from "lucide-react";
import { UniversityLogo } from "@/components/university-logo";
import { ParticleHero } from "./particle-hero";

const FEATURES = [
  {
    icon: Users,
    tag: "ROLE-BASED ACCESS",
    title: "Primary Admin, Co-Admin, Faculty & Students",
    description:
      "Hierarchical access with Primary Admin Master Key, 15-minute single-use 6-digit Co-Admin codes, and strict permission boundaries across every exam and report.",
    tint: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  {
    icon: Smartphone,
    tag: "TOTP SELF-SERVICE",
    title: "Authenticator App Password Reset",
    description:
      "Students and Faculty link Google or Microsoft Authenticator for zero-email password reset with 6-digit codes and one-time recovery codes.",
    tint: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  {
    icon: ShieldCheck,
    tag: "EXAM INTEGRITY",
    title: "Automatic Fullscreen & Violation Logging",
    description:
      "Exams open in fullscreen automatically. Tab switches, fullscreen exits, focus loss, and copy/paste attempts are recorded with IST timestamps.",
    tint: "bg-amber-50 text-amber-700 border-amber-200",
  },
  {
    icon: ClipboardCheck,
    tag: "GRADING & MARKS",
    title: "MCQ, Partial Credit & Report-Only Overrides",
    description:
      "Auto-grading with FULL_MARKS_SCHEMA partial/negative marking, faculty score overrides with audit reasons, and student scorecards showing original marks only.",
    tint: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  {
    icon: BarChart3,
    tag: "ANALYTICS & EXPORTS",
    title: "Order-Wise CSV, Excel & PDF Reports",
    description:
      "Choose report columns, reorder them, and export matching CSV, protected XLSX, and watermarked PDF reports with integrity hashes.",
    tint: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  {
    icon: Award,
    tag: "MRDU INSTITUTIONAL",
    title: "Built for Malla Reddy (MR) Deemed to be University",
    description:
      "Roll-number identity, IST (Asia/Kolkata) timestamps, question bank, bulk CSV/XLSX import with near-duplicate detection, and clean institutional branding.",
    tint: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
];

export function LandingPage() {
  return (
    <div className="min-h-screen bg-white text-slate-800 font-sans selection:bg-emerald-500 selection:text-white">
      {/* Exact reference sticky header */}
      <header className="sticky top-0 z-30 h-16 bg-white/90 backdrop-blur-md border-b border-slate-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-full flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <UniversityLogo size="header" />
            <div className="min-w-0 leading-tight">
              <span className="block font-bold text-base tracking-tight text-slate-900">MRDU Exam Portal</span>
              <span className="hidden sm:block text-xs text-slate-500">Malla Reddy (MR) Deemed to be University</span>
            </div>
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-semibold text-xs shadow-sm transition-all active:scale-[0.98] shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" strokeWidth={2} />
            <span>Sign In</span>
          </Link>
        </div>
      </header>

      <ParticleHero />

      <section className="bg-slate-50 py-16 sm:py-20 border-t border-slate-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="text-center space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
              <KeyRound className="w-3 h-3" /> Institutional Examination &amp; Analytics
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              One secure portal for every examination
            </h2>
            <p className="text-sm text-slate-500 max-w-2xl mx-auto">
              Sign in with your Roll No, Faculty ID, or institutional email to take exams, grade submissions, and generate audit-ready marksheets.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, tag, title, description, tint }) => (
              <div key={tag} className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs hover:shadow-sm transition-all">
                <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${tint}`}>
                  <Icon className="w-5 h-5" strokeWidth={2} />
                </div>
                <p className="mt-4 text-[10px] font-bold uppercase tracking-wider text-slate-400">{tag}</p>
                <h3 className="mt-1 text-base font-extrabold tracking-tight text-slate-900">{title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-500">{description}</p>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-3xl border border-slate-200/80 p-8 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-6">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">Get Started</p>
              <h3 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900">Ready to sign in?</h3>
              <p className="mt-1 text-xs text-slate-500">
                Students, Faculty, Co-Admins, and Primary Administrators use the same access gate.
              </p>
            </div>
            <Link
              href="/login"
              className="group inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-semibold text-sm shadow-sm transition-all active:scale-[0.98]"
            >
              <span>Open Exam Portal</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="bg-white border-t border-slate-100 py-6">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <span>© MRDU · Malla Reddy (MR) Deemed to be University</span>
          <div className="flex items-center gap-4">
            <Link href="/login" className="hover:text-emerald-600 transition-colors">Sign In</Link>
            <Link href="/help" className="hover:text-emerald-600 transition-colors">Help</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
