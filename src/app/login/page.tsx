"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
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
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8 font-sans selection:bg-emerald-500 selection:text-white">
      {/* Centered institutional brand header — exact reference layout */}
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="inline-flex items-center justify-center gap-3">
          <UniversityLogo size="gate" />
          <div className="text-left">
            <span className="font-extrabold text-xl tracking-tight text-slate-900 block leading-tight">Academic Portal</span>
            <span className="text-xs text-slate-500 block">Shared Form Verification</span>
          </div>
        </div>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4">
        <div className="bg-white py-8 px-6 sm:px-8 rounded-3xl border border-slate-200/80 shadow-sm space-y-6 animate-fade-in">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Exam Portal Access</span>
          </div>

          <div className="text-center space-y-1">
            <h2 className="text-xl font-extrabold text-slate-900">Sign in to your account</h2>
            <p className="text-xs text-slate-500">Use your Roll No, Faculty ID, or institutional email with your password.</p>
          </div>

          <div aria-live="polite" role="alert">
            {error && (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-3 text-xs leading-relaxed">
                <X className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {error}
                  {retryIn > 0 && <span className="ml-1 font-semibold">Retry in {retryIn}s.</span>}
                </span>
              </div>
            )}
          </div>

          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5" autoComplete="off" noValidate>
            <div>
              <label htmlFor="identifier" className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Roll Number / Login ID
              </label>
              <div className="relative rounded-xl shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <User2 className="w-4 h-4" />
                </div>
                <input
                  id="identifier"
                  autoFocus
                  autoComplete="off"
                  placeholder="e.g. 25EU05R0001"
                  aria-invalid={Boolean(form.formState.errors.identifier)}
                  className="block w-full pl-10 pr-3 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent font-mono transition-all uppercase"
                  {...form.register("identifier")}
                />
              </div>
              {form.formState.errors.identifier ? (
                <p className="text-[11px] text-rose-600 mt-1.5">{form.formState.errors.identifier.message}</p>
              ) : (
                <p className="text-[11px] text-slate-400 mt-1.5">Enter your complete assigned roll number or institutional email.</p>
              )}
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative rounded-xl shadow-sm">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <LockKeyhole className="w-4 h-4" />
                </div>
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  aria-invalid={Boolean(form.formState.errors.password)}
                  className="block w-full pl-10 pr-11 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition-all"
                  {...form.register("password")}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 focus:outline-none focus:ring-2 focus:ring-emerald-500 rounded-r-xl"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {form.formState.errors.password ? (
                <p className="text-[11px] text-rose-600 mt-1.5">{form.formState.errors.password.message}</p>
              ) : (
                <p className="text-[11px] text-slate-400 mt-1.5">Temporary password? You will set a new one on first sign-in.</p>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-500">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-200 text-emerald-600 accent-emerald-600 focus:ring-emerald-500"
                  {...form.register("remember")}
                />
                Remember session
              </label>
              <button
                type="button"
                onClick={openRecovery}
                className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 rounded"
              >
                Forgot / Reset Password?
              </button>
            </div>

            <button
              type="submit"
              disabled={loading || retryIn > 0}
              className="w-full flex justify-center items-center gap-2 py-3 px-4 border border-transparent rounded-xl shadow-sm text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 transition-all cursor-pointer disabled:opacity-50 active:scale-[0.98]"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <span>Sign in</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                </>
              )}
            </button>

            <div className="pt-1 text-center">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-600 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to landing page
              </Link>
            </div>
          </form>
        </div>
      </div>

      <Dialog open={recoveryOpen} onOpenChange={setRecoveryOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader className="space-y-1">
            <DialogTitle className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
              <Smartphone className="w-5 h-5 shrink-0 text-emerald-600" /> Forgot / Reset Password
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Students &amp; Faculty with a linked Authenticator App can reset their password without email.
            </DialogDescription>
          </DialogHeader>

          <div aria-live="polite" role="alert">
            {resetError && (
              <div className="mb-4 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-3 text-xs leading-relaxed">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{resetError}</span>
              </div>
            )}
            {resetSuccess && (
              <div className="mb-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-start gap-3 text-xs leading-relaxed">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Your password has been reset. Sign in with your new password.</span>
              </div>
            )}
          </div>

          {!resetSuccess && (
            <form onSubmit={submitTotpReset} className="space-y-5" noValidate>
              <div>
                <label htmlFor="reset-identifier" className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">Email or Roll No</label>
                <div className="relative rounded-xl shadow-sm">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400"><User2 className="w-4 h-4" /></div>
                  <input
                    id="reset-identifier"
                    className="block w-full pl-10 pr-3 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl text-sm placeholder-slate-400 font-mono uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition-all"
                    autoComplete="username"
                    placeholder="e.g. 25EU05R0001 or your email"
                    value={resetIdentifier}
                    onChange={(e) => setResetIdentifier(e.target.value)}
                    disabled={resetSaving}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="reset-code" className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">6-Digit Authenticator Code (or Recovery Code)</label>
                <div className="relative rounded-xl shadow-sm">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400"><Smartphone className="w-4 h-4" /></div>
                  <input
                    id="reset-code"
                    className="block w-full pl-10 pr-3 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl text-sm placeholder-slate-400 font-mono uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition-all"
                    inputMode="text"
                    autoComplete="one-time-code"
                    placeholder="123456 or XXXX-XXXX"
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    disabled={resetSaving}
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1.5">Use the current 6-digit code or an unused one-time recovery code.</p>
              </div>

              <div>
                <label htmlFor="reset-new-password" className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">New Password</label>
                <div className="relative rounded-xl shadow-sm">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400"><LockKeyhole className="w-4 h-4" /></div>
                  <input
                    id="reset-new-password"
                    type={showResetNew ? "text" : "password"}
                    className="block w-full pl-10 pr-11 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition-all"
                    autoComplete="new-password"
                    placeholder="At least 6 characters"
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    disabled={resetSaving}
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetNew((s) => !s)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                    aria-label={showResetNew ? "Hide new password" : "Show new password"}
                  >
                    {showResetNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="reset-confirm-password" className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">Confirm Password</label>
                <div className="relative rounded-xl shadow-sm">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400"><LockKeyhole className="w-4 h-4" /></div>
                  <input
                    id="reset-confirm-password"
                    type={showResetConfirm ? "text" : "password"}
                    className="block w-full pl-10 pr-11 py-2.5 bg-slate-50/50 border border-slate-200 rounded-xl text-sm placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent transition-all"
                    autoComplete="new-password"
                    placeholder="Re-enter your new password"
                    value={resetConfirm}
                    onChange={(e) => setResetConfirm(e.target.value)}
                    disabled={resetSaving}
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetConfirm((s) => !s)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
                    aria-label={showResetConfirm ? "Hide confirmation" : "Show confirmation"}
                  >
                    {showResetConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={resetSaving}
                className="w-full flex justify-center items-center gap-2 py-3 px-4 border border-transparent rounded-xl shadow-sm text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 transition-all cursor-pointer disabled:opacity-50 active:scale-[0.98]"
              >
                {resetSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                <span>{resetSaving ? "Verifying & Resetting..." : "Verify & Reset Password"}</span>
              </button>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600">
                <p>Haven&apos;t linked an Authenticator App or lost your phone? Contact your Admin or Co-Admin for a temporary reset.</p>
                <p className="mt-1 text-slate-400">Co-Admin resets require a single-use 6-digit code valid for 15 minutes, issued by the Primary Administrator. Administrator password changes require server-side Admin Access Code verification.</p>
              </div>
            </form>
          )}

          <DialogFooter className="mt-4">
            <Button variant="outline" onClick={() => setRecoveryOpen(false)} className="rounded-xl border-slate-200 bg-white text-slate-700 hover:bg-slate-50">
              <X className="h-4 w-4" /> {resetSuccess ? "Sign In" : "Close"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
