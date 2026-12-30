"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  Smartphone,
  User2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { loginSchema } from "@/lib/validation";
import { apiFetch, ApiClientError } from "@/lib/api";
import { UniversityLogo } from "@/components/university-logo";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
type LoginForm = { identifier: string; password: string; remember: boolean };

function mapLoginError(err: unknown): { message: string; retryAfter?: number } {
  if (err instanceof ApiClientError) {
    const msg = err.message || "";
    if (err.status === 429 || /too many|rate.limit/i.test(msg)) {
      return { message: "Too many sign-in attempts. Please wait before retrying.", retryAfter: 60 };
    }
    if (err.status === 403 && /deactivat|inactive|suspend/i.test(msg)) {
      return { message: "This account has been deactivated. Please contact your Administrator or Co-Admin." };
    }
    if (err.status === 401 || /invalid|incorrect|password/i.test(msg)) {
      return { message: "Invalid login ID or password. If you recently changed your password or received a temporary one, verify it and try again." };
    }
    return { message: msg || "Unable to sign in right now. Please try again." };
  }
  return { message: err instanceof Error ? err.message : "Unable to reach the server. Check your connection and try again." };
}

export default function LoginPage() {
  const router = useRouter();
  const [query, setQuery] = React.useState<URLSearchParams | null>(null);
  const [loading, setLoading] = React.useState(false);
  const submittingRef = React.useRef(false);
  const [showPassword, setShowPassword] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [retryIn, setRetryIn] = React.useState(0);
  const [recoveryOpen, setRecoveryOpen] = React.useState(false);
  const [resetIdentifier, setResetIdentifier] = React.useState("");
  const [resetCode, setResetCode] = React.useState("");
  const [resetNewPassword, setResetNewPassword] = React.useState("");
  const [resetConfirm, setResetConfirm] = React.useState("");
  const [showResetNew, setShowResetNew] = React.useState(false);
  const [showResetConfirm, setShowResetConfirm] = React.useState(false);
  const [resetSaving, setResetSaving] = React.useState(false);
  const [resetError, setResetError] = React.useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = React.useState(false);
  const resetLockRef = React.useRef(false);

  const form = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: "", password: "", remember: true },
  });

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setQuery(params);
    if (params.get("reason") === "expired") {
      setError("Your session has expired. Please sign in again to continue.");
    }
    if (params.get("stale") === "1") {
      void fetch("/api/auth/logout", { method: "POST" }).finally(() => {
        router.replace("/login");
      });
    }
  }, [router]);

  const openRecovery = () => {
    setResetIdentifier("");
    setResetCode("");
    setResetNewPassword("");
    setResetConfirm("");
    setResetError(null);
    setResetSuccess(false);
    setRecoveryOpen(true);
  };

  async function submitTotpReset(e: React.FormEvent) {
    e.preventDefault();
    if (resetLockRef.current) return;
    if (!resetIdentifier.trim() || !resetCode.trim() || !resetNewPassword || !resetConfirm) {
      setResetError("Please complete all fields.");
      return;
    }
    if (resetNewPassword.length < 6) {
      setResetError("New password must be at least 6 characters.");
      return;
    }
    if (resetNewPassword !== resetConfirm) {
      setResetError("New password and confirmation do not match.");
      return;
    }
    resetLockRef.current = true;
    setResetSaving(true);
    setResetError(null);
    try {
      await apiFetch("/api/auth/forgot-password/totp-reset", {
        method: "POST",
        body: JSON.stringify({
          identifier: resetIdentifier.trim(),
          code: resetCode.trim(),
          newPassword: resetNewPassword,
          confirmPassword: resetConfirm,
        }),
        silent: true,
      });
      setResetSuccess(true);
      form.setValue("identifier", resetIdentifier.trim());
      toast.success("Password reset successfully. Sign in with your new password.");
    } catch (err) {
      setResetError(
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Unable to reset password right now."
      );
    } finally {
      setResetSaving(false);
      resetLockRef.current = false;
    }
  }

  React.useEffect(() => {
    if (retryIn <= 0) return;
    const timer = setTimeout(() => setRetryIn((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [retryIn]);

  async function onSubmit(values: LoginForm) {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setError(null);
    setLoading(true);
    try {
      const identifier = values.identifier.trim();
      const normalized = identifier.includes("@") ? identifier.toLowerCase() : identifier;
      const data = await apiFetch<{ redirectTo: string; mustChangePassword?: boolean; requiresTotpSetup?: boolean }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ identifier: normalized, password: values.password, remember: values.remember }),
        silent: true,
      });
      toast.success(
        data.mustChangePassword
          ? "Please set a new password to continue"
          : data.requiresTotpSetup
            ? "Please set up your Authenticator App to continue"
            : "Signed in successfully"
      );
      const next = query?.get("next") ?? null;
      const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : null;
      if (data.mustChangePassword) {
        router.push(safeNext ? `/change-password?next=${encodeURIComponent(safeNext)}` : "/change-password");
      } else {
        const prefix = "/" + data.redirectTo.split("/")[1];
        router.push(safeNext && safeNext.startsWith(prefix) ? safeNext : data.redirectTo);
      }
      router.refresh();
    } catch (err) {
      const mapped = mapLoginError(err);
      setError(mapped.message);
      if (mapped.retryAfter) setRetryIn(mapped.retryAfter);
    } finally {
      setLoading(false);
      submittingRef.current = false;
    }
  }

  return (
    <div className="grid min-h-screen grid-cols-1 overflow-x-hidden lg:grid-cols-2">
      {/* Institutional brand panel (desktop) / compact header (mobile) */}
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-[#13294B] via-[#13294B] to-[#0B1B34] px-12 py-14 text-white lg:flex lg:flex-col lg:items-start lg:justify-center">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full border border-[#F05336]/20" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -left-24 h-[28rem] w-[28rem] rounded-full border border-[#4E8A44]/20" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-20" style={{ backgroundImage: "linear-gradient(120deg, transparent 49.8%, rgba(255,255,255,0.12) 50%, transparent 50.2%)", backgroundSize: "80px 80px" }} />
        <div className="relative z-10">
          <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-white p-1.5 shadow-lg ring-4 ring-[#F05336]/30">
            <UniversityLogo size="lg" className="rounded-xl" />
          </div>
          <p className="mt-8 text-xs font-semibold uppercase tracking-[0.2em] text-[#F05336]">
            Malla Reddy (MR) Deemed to be University
          </p>
          <h1 className="mt-2 text-3xl font-bold leading-tight tracking-tight">
            Online Examination &amp; Analytics Portal
          </h1>
          <div className="mt-5 h-1 w-20 rounded-full bg-[#4E8A44]" />
        </div>
        <p className="absolute bottom-10 left-12 z-10 text-xs text-white/50">© MRDU · Institutional Examination Platform</p>
      </aside>

      {/* Auth card */}
      <main className="flex flex-col justify-center bg-background px-4 py-6 sm:px-8 lg:px-10">
        <div className="mb-6 flex items-center gap-3 lg:hidden">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white p-1 shadow ring-1 ring-[#13294B]/15">
            <UniversityLogo size="sm" compact className="rounded-lg" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-mrdu-navy">MRDU Exam Portal</h1>
            <p className="text-xs text-muted-foreground">Online Examination &amp; Analytics</p>
          </div>
        </div>

        <div className="mx-auto w-full max-w-md">
          <Card className="shadow-lg">
            <CardHeader>
              <CardTitle className="text-xl">Sign in to your account</CardTitle>
              <CardDescription>
                Use your Roll No, Faculty ID, or institutional email with your password.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div aria-live="polite" role="alert">
                {error && (
                  <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
                    {error}
                    {retryIn > 0 && <span className="ml-1 font-semibold">Retry in {retryIn}s.</span>}
                  </div>
                )}
              </div>

              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <Label htmlFor="identifier">Login ID / Email</Label>
                  <div className="relative">
                    <User2 className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="identifier"
                      autoComplete="username"
                      className="h-11 pl-9"
                      placeholder="e.g. 25EU05R0001, MRDU2408T088 or admin@mrdu.edu.in"
                      aria-invalid={Boolean(form.formState.errors.identifier)}
                      {...form.register("identifier")}
                    />
                  </div>
                  {form.formState.errors.identifier && (
                    <p className="text-xs text-destructive">{form.formState.errors.identifier.message}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="password">Password</Label>
                  <div className="relative">
                    <LockKeyhole className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      className="h-11 pl-9 pr-11"
                      placeholder="Enter your password"
                      aria-invalid={Boolean(form.formState.errors.password)}
                      {...form.register("password")}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-2 top-2 rounded-md p-1.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {form.formState.errors.password && (
                    <p className="text-xs text-destructive">{form.formState.errors.password.message}</p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-input accent-primary"
                      {...form.register("remember")}
                    />
                    Remember session
                  </label>
                  <button
                    type="button"
                    onClick={openRecovery}
                    className="text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Forgot / Reset Password?
                  </button>
                </div>

                <Button
                  type="submit"
                  className="h-11 w-full bg-mrdu-coral text-white hover:bg-[#D8462C]"
                  disabled={loading || retryIn > 0}
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {loading ? "Signing in…" : "Sign in"}
                </Button>
                <p className="text-center text-[11px] text-muted-foreground">
                  Signing in with a temporary password? You will be asked to set a new one immediately.
                </p>
              </form>
            </CardContent>
          </Card>
        </div>
      </main>

      <Dialog open={recoveryOpen} onOpenChange={setRecoveryOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-mrdu-navy">
              <Smartphone className="h-5 w-5 text-mrdu-coral" /> Forgot / Reset Password
            </DialogTitle>
            <DialogDescription>
              Students &amp; Faculty with a linked Authenticator App can reset their password without email.
            </DialogDescription>
          </DialogHeader>

          <div aria-live="polite" role="alert">
            {resetError && (
              <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
                {resetError}
              </div>
            )}
            {resetSuccess && (
              <div className="mb-3 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4E8A44]" />
                <span>Your password has been reset. Sign in with your new password.</span>
              </div>
            )}
          </div>

          {!resetSuccess && (
            <form onSubmit={submitTotpReset} className="space-y-3" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="reset-identifier">Email or Roll No</Label>
                <div className="relative">
                  <User2 className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="reset-identifier"
                    className="h-10 pl-9"
                    autoComplete="username"
                    placeholder="e.g. 25EU05R0001 or your email"
                    value={resetIdentifier}
                    onChange={(e) => setResetIdentifier(e.target.value)}
                    disabled={resetSaving}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reset-code">6-Digit Authenticator Code (or Recovery Code)</Label>
                <Input
                  id="reset-code"
                  className="h-10 font-mono tracking-wider"
                  inputMode="text"
                  autoComplete="one-time-code"
                  placeholder="123456 or XXXX-XXXX"
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  disabled={resetSaving}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reset-new-password">New Password</Label>
                <div className="relative">
                  <LockKeyhole className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="reset-new-password"
                    type={showResetNew ? "text" : "password"}
                    className="h-10 pl-9 pr-11"
                    autoComplete="new-password"
                    placeholder="At least 6 characters"
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    disabled={resetSaving}
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetNew((s) => !s)}
                    className="absolute right-2 top-2 rounded-md p-1.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={showResetNew ? "Hide new password" : "Show new password"}
                  >
                    {showResetNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reset-confirm-password">Confirm Password</Label>
                <div className="relative">
                  <LockKeyhole className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="reset-confirm-password"
                    type={showResetConfirm ? "text" : "password"}
                    className="h-10 pl-9 pr-11"
                    autoComplete="new-password"
                    placeholder="Re-enter your new password"
                    value={resetConfirm}
                    onChange={(e) => setResetConfirm(e.target.value)}
                    disabled={resetSaving}
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetConfirm((s) => !s)}
                    className="absolute right-2 top-2 rounded-md p-1.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={showResetConfirm ? "Hide confirmation" : "Show confirmation"}
                  >
                    {showResetConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                className="h-10 w-full bg-mrdu-coral text-white hover:bg-[#D8462C]"
                disabled={resetSaving}
              >
                {resetSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                {resetSaving ? "Verifying & Resetting…" : "Verify & Reset Password"}
              </Button>

              <div className="rounded-lg border border-[#13294B]/15 bg-[#13294B]/5 p-3 text-[11px] leading-relaxed text-mrdu-navy">
                <p>
                  Haven&apos;t linked an Authenticator App or lost your phone? Contact your Admin or Co-Admin for a temporary reset.
                </p>
                <p className="mt-1 text-muted-foreground">
                  Co-Admin resets require a single-use 6-digit code valid for 15 minutes, issued by the Primary Administrator. Administrator password changes require server-side Admin Access Code verification.
                </p>
              </div>
            </form>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setRecoveryOpen(false)}>
              <X className="h-4 w-4" /> {resetSuccess ? "Sign In" : "Close"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
