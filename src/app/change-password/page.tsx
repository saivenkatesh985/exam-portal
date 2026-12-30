"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LockKeyhole,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch, ApiClientError } from "@/lib/api";
import { changePasswordSchema } from "@/lib/validation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { UniversityLogo } from "@/components/university-logo";

type ChangePasswordForm = {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
};

interface MeResponse {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    mustChangePassword: boolean;
  };
  redirectTo: string;
}

function passwordStrength(pw: string): { score: number; label: string; color: string } {
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (pw.length >= 10) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { score, label: "Weak", color: "bg-rose-500" };
  if (score <= 3) return { score, label: "Fair", color: "bg-amber-500" };
  return { score, label: "Strong", color: "bg-emerald-500" };
}

export default function ChangePasswordPage() {
  const router = useRouter();
  const [nextParam, setNextParam] = React.useState<string | null>(null);
  const [me, setMe] = React.useState<MeResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [showCurrent, setShowCurrent] = React.useState(false);
  const [showNew, setShowNew] = React.useState(false);
  const [showConfirm, setShowConfirm] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const submittingRef = React.useRef(false);

  React.useEffect(() => {
    setNextParam(new URLSearchParams(window.location.search).get("next"));
    apiFetch<MeResponse>("/api/auth/me", { silent: true })
      .then(setMe)
      .catch(() => router.replace("/login?reason=expired"))
      .finally(() => setLoading(false));
  }, [router]);

  const form = useForm<ChangePasswordForm>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });

  const currentPw = form.watch("currentPassword");
  const newPw = form.watch("newPassword");
  const confirmPw = form.watch("confirmPassword");
  const strength = passwordStrength(newPw || "");
  const reusesTemp = Boolean(currentPw && newPw && currentPw === newPw);
  const tooShort = Boolean(newPw && newPw.length < 6);

  async function onSubmit(values: ChangePasswordForm) {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError(null);
    if (values.currentPassword === values.newPassword) {
      setError("Your new password must be different from the current / temporary password.");
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<{ ok: boolean; redirectTo: string }>("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify(values),
        silent: true,
      });
      toast.success("Password updated successfully!");
      const next = nextParam;
      const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : null;
      const prefix = "/" + res.redirectTo.split("/")[1];
      router.replace(safeNext && safeNext.startsWith(prefix) ? safeNext : res.redirectTo);
      router.refresh();
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Could not update password";
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
      submittingRef.current = false;
    }
  }

  return (
    <div className="mrdu-app grid min-h-screen grid-cols-1 overflow-x-hidden bg-slate-50 lg:grid-cols-[minmax(0,1fr)_minmax(420px,520px)]">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-[#13294B] via-[#13294B] to-[#0B1B34] px-12 py-14 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full border border-[#F05336]/20" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -left-24 h-[28rem] w-[28rem] rounded-full border border-[#4E8A44]/20" />
        <div className="relative z-10">
          <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-2xl bg-white p-1.5 shadow-lg ring-4 ring-[#F05336]/30">
            <UniversityLogo size="lg" className="rounded-xl" />
          </div>
          <p className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-[#F05336]">
            Malla Reddy (MR) Deemed to be University
          </p>
          <h1 className="mt-2 text-3xl font-bold leading-tight tracking-tight">
            Account Security &amp; Password Management
          </h1>
          <div className="mt-4 h-1 w-20 rounded-full bg-[#4E8A44]" />
        </div>
        <div className="relative z-10 flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-4">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#F05336]" />
          <p className="text-xs leading-relaxed text-white/80">
            Your session is protected with signed HTTP-only cookies. Always choose a unique password you have not used before.
          </p>
        </div>
        <p className="relative z-10 text-xs text-white/50">© MRDU · Institutional Examination Platform</p>
      </aside>

      <main className="flex flex-col justify-center bg-background px-4 py-6 sm:px-8 lg:px-10">
        <div className="mb-6 flex items-center gap-3 lg:hidden">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white p-1 shadow ring-1 ring-[#13294B]/15">
            <UniversityLogo size="sm" compact className="rounded-lg" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-mrdu-navy">MRDU Exam Portal</h1>
            <p className="text-xs text-muted-foreground">Account Security</p>
          </div>
        </div>

        <div className="mx-auto w-full max-w-md">
          <Card className="rounded-3xl border border-slate-200/80 px-6 py-8 shadow-sm sm:px-8">
            <CardHeader className="p-0">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div>
                  <CardTitle>Create New Password</CardTitle>
                  <CardDescription>
                    {me ? `Signed in as ${me.user.name} (${me.user.email})` : "Loading account details…"}
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {me?.user.mustChangePassword && (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <p>
                    <strong>Temporary password detected.</strong> Enter the temporary password provided to you and create a new personal password to continue.
                  </p>
                </div>
              )}

              <div aria-live="polite" role="alert">
                {error && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
                    {error}
                  </div>
                )}
              </div>

              {loading ? (
                <div className="flex justify-center py-8 text-muted-foreground">
                  <Loader2 className="h-6 w-6 animate-spin" />
                </div>
              ) : (
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
                  <div className="space-y-1.5">
                    <Label htmlFor="currentPassword">Current / Temporary Password</Label>
                    <div className="relative">
                      <LockKeyhole className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="currentPassword"
                        type={showCurrent ? "text" : "password"}
                        className="h-11 pl-9 pr-11"
                        placeholder="Enter your temporary or current password"
                        autoComplete="current-password"
                        {...form.register("currentPassword")}
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrent((s) => !s)}
                        className="absolute right-2 top-2 rounded-md p-1.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={showCurrent ? "Hide current password" : "Show current password"}
                      >
                        {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    {form.formState.errors.currentPassword && (
                      <p className="text-xs text-destructive">{form.formState.errors.currentPassword.message}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="newPassword">New Password</Label>
                    <div className="relative">
                      <LockKeyhole className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="newPassword"
                        type={showNew ? "text" : "password"}
                        className="h-11 pl-9 pr-11"
                        placeholder="At least 6 characters"
                        autoComplete="new-password"
                        {...form.register("newPassword")}
                      />
                      <button
                        type="button"
                        onClick={() => setShowNew((s) => !s)}
                        className="absolute right-2 top-2 rounded-md p-1.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={showNew ? "Hide new password" : "Show new password"}
                      >
                        {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    {newPw && (
                      <div className="space-y-1 pt-1">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full transition-all ${strength.color}`}
                            style={{ width: `${Math.min(100, (strength.score / 5) * 100)}%` }}
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                          <span>
                            Strength: <span className="font-semibold text-foreground">{strength.label}</span> · {newPw.length} chars
                          </span>
                          {tooShort && <span className="font-medium text-rose-600">Minimum 6 characters required</span>}
                          {reusesTemp && <span className="font-medium text-rose-600">Cannot reuse your current password</span>}
                        </div>
                      </div>
                    )}
                    {form.formState.errors.newPassword && (
                      <p className="text-xs text-destructive">{form.formState.errors.newPassword.message}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="confirmPassword">Confirm New Password</Label>
                    <div className="relative">
                      <LockKeyhole className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="confirmPassword"
                        type={showConfirm ? "text" : "password"}
                        className="h-11 pl-9 pr-11"
                        placeholder="Re-enter your new password"
                        autoComplete="new-password"
                        {...form.register("confirmPassword")}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirm((s) => !s)}
                        className="absolute right-2 top-2 rounded-md p-1.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={showConfirm ? "Hide confirmation" : "Show confirmation"}
                      >
                        {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    {confirmPw && newPw && confirmPw !== newPw && (
                      <p className="text-xs text-rose-600">Passwords do not match.</p>
                    )}
                    {form.formState.errors.confirmPassword && (
                      <p className="text-xs text-destructive">{form.formState.errors.confirmPassword.message}</p>
                    )}
                  </div>

                  <Button
                    type="submit"
                    className="group w-full rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 active:bg-emerald-800 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-emerald-500 active:scale-[0.98]"
                    disabled={saving || tooShort || reusesTemp || Boolean(confirmPw && confirmPw !== newPw)}
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin text-white" /> : <CheckCircle2 className="h-4 w-4" />}
                    {saving ? "Updating password…" : "Save New Password"}
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </Button>

                  {me && !me.user.mustChangePassword && (
                    <Link href={me.redirectTo} className="block text-center">
                      <Button type="button" variant="ghost" size="sm" className="w-full">
                        <ArrowLeft className="h-3.5 w-3.5" /> Back to Dashboard
                      </Button>
                    </Link>
                  )}
                </form>
              )}

              {me && (me.user.role === "STUDENT" || me.user.role === "FACULTY") && (
                <div className="rounded-lg border border-[#13294B]/15 bg-[#13294B]/5 p-3 text-xs text-mrdu-navy">
                  <p className="font-semibold">Self-service password reset without email</p>
                  <p className="mt-1 text-muted-foreground">
                    Link an Authenticator App in your profile to reset your password with a 6-digit code or recovery code.
                  </p>
                  <Link href="/profile#authenticator" className="mt-2 inline-block font-semibold text-mrdu-coral hover:underline">
                    Set up Authenticator App →
                  </Link>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
