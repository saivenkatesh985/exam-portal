"use client";

import Link from "next/link";
import { HelpCircle, KeyRound, ShieldCheck, Smartphone } from "lucide-react";
import { UniversityLogo } from "@/components/university-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function HelpPage() {
  return (
    <div className="grid min-h-screen grid-cols-1 overflow-x-hidden lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-[#13294B] via-[#13294B] to-[#0B1B34] px-12 py-14 text-white lg:flex lg:flex-col lg:items-start lg:justify-center">
        <div className="flex h-24 w-24 items-center justify-center rounded-2xl bg-white p-2 shadow-lg ring-4 ring-[#F05336]/30">
          <UniversityLogo size="lg" className="rounded-xl" />
        </div>
        <p className="mt-8 text-xs font-semibold uppercase tracking-[0.2em] text-[#F05336]">
          Malla Reddy (MR) Deemed to be University
        </p>
        <h1 className="mt-2 text-3xl font-bold leading-tight tracking-tight">
          Exam Portal Help &amp; Support
        </h1>
        <div className="mt-5 h-1 w-20 rounded-full bg-[#4E8A44]" />
        <p className="absolute bottom-10 left-12 text-xs text-white/50">© MRDU · Institutional Examination Platform</p>
      </aside>

      <main className="flex flex-col justify-center bg-background px-4 py-8 sm:px-8 lg:px-10">
        <div className="mx-auto w-full max-w-xl space-y-6">
          <div className="flex items-center gap-3 lg:hidden">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-white p-1.5 shadow ring-1 ring-[#13294B]/15">
              <UniversityLogo size="md" className="rounded-lg" />
            </div>
            <div>
              <h1 className="text-base font-bold text-mrdu-navy">MRDU Exam Portal</h1>
              <p className="text-xs text-muted-foreground">Help &amp; Support</p>
            </div>
          </div>

          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-mrdu-navy">
                <HelpCircle className="h-5 w-5 text-mrdu-coral" /> How can we help?
              </CardTitle>
              <CardDescription>Common account, exam, and password reset guidance.</CardDescription>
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
                <Button className="w-full bg-mrdu-coral text-white hover:bg-[#D8462C]">Back to Sign In</Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
