"use client";

import Link from "next/link";
import { ArrowRight, HelpCircle, KeyRound, ShieldCheck, Smartphone } from "lucide-react";
import { UniversityLogo } from "@/components/university-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function HelpPage() {
  return (
    <div className="mrdu-app grid min-h-screen grid-cols-1 overflow-x-hidden bg-slate-50 lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-[#13294B] via-[#13294B] to-[#0B1B34] px-12 py-14 text-white lg:flex lg:flex-col lg:items-start lg:justify-center">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white p-1.5 shadow-md">
            <UniversityLogo size="sm" className="rounded-xl" />
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-300">MRDU</p>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">Academic Portal</h1>
            <p className="text-xs text-white/60">Exam Portal Help &amp; Support</p>
          </div>
        </div>
        <p className="mt-8 text-xs font-semibold uppercase tracking-[0.2em] text-[#F05336]">
          Malla Reddy (MR) Deemed to be University
        </p>
        <h2 className="mt-2 text-3xl font-extrabold leading-tight tracking-tight text-white">
          Exam Portal Help &amp; Support
        </h2>
        <div className="mt-5 h-1 w-20 rounded-full bg-emerald-400" />
        <p className="absolute bottom-10 left-12 text-xs text-white/50">© MRDU · Institutional Examination Platform</p>
      </aside>

      <main className="flex flex-col justify-center bg-slate-50 px-4 py-8 sm:px-8 lg:px-10">
        <div className="mx-auto w-full max-w-md space-y-6">
          <div className="flex items-center gap-3 lg:hidden">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white p-1.5 shadow-md">
              <UniversityLogo size="sm" className="rounded-xl" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">MRDU</p>
              <h1 className="text-base font-extrabold tracking-tight text-slate-900">Academic Portal</h1>
              <p className="text-xs text-slate-500">Help &amp; Support</p>
            </div>
          </div>

          <Card className="rounded-3xl border border-slate-200/80 px-6 py-8 shadow-sm sm:px-8">
            <CardHeader className="p-0">
              <CardTitle className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-slate-900">
                <HelpCircle className="h-5 w-5 text-emerald-600" /> How can we help?
              </CardTitle>
              <CardDescription className="text-sm text-slate-500">Common account, exam, and password reset guidance.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="rounded-lg border p-4">
                <p className="flex items-center gap-2 font-semibold text-mrdu-navy">
                  <Smartphone className="h-4 w-4 text-[#4E8A44]" /> Forgot your password?
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Students and Faculty with a linked Authenticator App can reset their password on the sign-in screen using a current 6-digit code or one-time recovery code — no email required. Link your app anytime from Profile &amp; Security.
                </p>
              </div>
              <div className="rounded-lg border p-4">
                <p className="flex items-center gap-2 font-semibold text-mrdu-navy">
                  <KeyRound className="h-4 w-4 text-mrdu-coral" /> Lost your phone or haven&apos;t linked an app?
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Contact your Admin or Co-Admin for a temporary password reset. Co-Admin resets require a single-use 6-digit code valid for 15 minutes, issued by the Primary Administrator. Administrator password changes require server-side Admin Access Code verification.
                </p>
              </div>
              <div className="rounded-lg border p-4">
                <p className="flex items-center gap-2 font-semibold text-mrdu-navy">
                  <ShieldCheck className="h-4 w-4 text-[#13294B]" /> Exam integrity
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Exams open in full screen automatically. Tab switches, fullscreen exits, focus loss, and copy/paste attempts are logged in IST (Asia/Kolkata). Report scores and violation marks are visible only to Faculty and Administrators.
                </p>
              </div>
              <Link href="/login">
                <Button className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 active:bg-emerald-800 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-emerald-500 active:scale-[0.98]">
                  Back to Sign In <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
