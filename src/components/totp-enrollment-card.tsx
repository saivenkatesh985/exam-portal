"use client";

import * as React from "react";
import Link from "next/link";
import { Check, CheckCircle2, Copy, KeyRound, Loader2, ShieldAlert, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { apiFetch, ApiClientError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

interface SetupResponse {
  secret: string;
  otpauthUri: string;
  qrDataUrl: string;
}

interface StatusResponse {
  enabled: boolean;
  recoveryCodesRemaining: number;
}

async function copyText(value: string, label: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(`${label} copied`);
  } catch {
    toast.error("Could not copy to clipboard. Select and copy manually.");
  }
}

/** Student/Faculty self-service Authenticator App (TOTP) enrollment. Never requests fullscreen. */
export function TotpEnrollmentCard({ required = false, homeHref = "/" }: { required?: boolean; homeHref?: string }) {
  const [status, setStatus] = React.useState<StatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = React.useState(true);
  const [setup, setSetup] = React.useState<SetupResponse | null>(null);
  const [starting, setStarting] = React.useState(false);
  const [code, setCode] = React.useState("");
  const [verifying, setVerifying] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = React.useState<string[] | null>(null);
  const [copiedKey, setCopiedKey] = React.useState(false);
  const lockRef = React.useRef(false);

  const loadStatus = React.useCallback(async () => {
    setLoadingStatus(true);
    try {
      setStatus(await apiFetch<StatusResponse>("/api/auth/totp/status", { silent: true }));
    } catch {
      setStatus({ enabled: false, recoveryCodesRemaining: 0 });
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  React.useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const startSetup = async () => {
    if (lockRef.current) return;
    lockRef.current = true;
    setStarting(true);
    setError(null);
    setRecoveryCodes(null);
    try {
      const data = await apiFetch<SetupResponse>("/api/auth/totp/setup", { method: "POST" });
      setSetup(data);
      setCode("");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not start Authenticator setup");
    } finally {
      setStarting(false);
      lockRef.current = false;
    }
  };

  const verifySetup = async () => {
    if (lockRef.current || !setup) return;
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the 6-digit code shown in your Authenticator App.");
      return;
    }
    lockRef.current = true;
    setVerifying(true);
    setError(null);
    try {
      const res = await apiFetch<{ enabled: boolean; recoveryCodes: string[] }>("/api/auth/totp/verify-setup", {
        method: "POST",
        body: JSON.stringify({ secret: setup.secret, code: code.trim() }),
        silent: true,
      });
      setRecoveryCodes(res.recoveryCodes);
      setSetup(null);
      setCode("");
      await loadStatus();
      toast.success("Authenticator App enabled");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Verification failed. Try the current 6-digit code.");
    } finally {
      setVerifying(false);
      lockRef.current = false;
    }
  };

  return (
    <Card id="authenticator">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-primary" /> Authenticator App
          </CardTitle>
          {loadingStatus ? null : status?.enabled ? (
            <Badge variant="success">Enabled</Badge>
          ) : (
            <Badge variant="warning">{required ? "Setup Required" : "Not linked"}</Badge>
          )}
        </div>
        <CardDescription>
          Link Google Authenticator, Microsoft Authenticator, or any TOTP app to reset your password yourself — no email required.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div aria-live="polite" role="alert">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
              {error}
            </div>
          )}
        </div>

        {recoveryCodes && recoveryCodes.length > 0 && (
          <div className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4" /> Save your one-time recovery codes
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void copyText(recoveryCodes.join("\n"), "Recovery codes")}
              >
                <Copy className="h-3.5 w-3.5" /> Copy All
              </Button>
            </div>
            <p className="text-xs text-emerald-900">
              These codes are shown <strong>only once</strong>. Each can be used once if you lose your phone. Store them somewhere safe.
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {recoveryCodes.map((rc) => (
                <code key={rc} className="rounded-md border bg-white px-2 py-1.5 text-center font-mono text-sm font-semibold text-slate-900">
                  {rc}
                </code>
              ))}
            </div>
            {required && (
              <Link href={homeHref}>
                <Button type="button" className="bg-emerald-600 text-white hover:bg-emerald-700">
                  <CheckCircle2 className="h-4 w-4" /> Continue to Dashboard
                </Button>
              </Link>
            )}
          </div>
        )}

        {setup ? (
          <div className="space-y-4">
            <div className="flex flex-col items-start gap-4 rounded-lg border bg-slate-50 p-4 sm:flex-row sm:items-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={setup.qrDataUrl}
                alt="Scan this QR code with your Authenticator App"
                className="h-[220px] w-[220px] rounded-lg border bg-white p-2"
              />
              <div className="min-w-0 flex-1 space-y-2 text-xs text-slate-700">
                <p className="text-sm font-semibold text-slate-900">1. Scan with your Authenticator App</p>
                <p>Open Google Authenticator, Microsoft Authenticator, or another TOTP app and scan this QR code.</p>
                <p className="text-sm font-semibold text-slate-900">2. Or enter this setup key manually</p>
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 break-all rounded-md border bg-white px-2 py-1.5 font-mono text-[11px] font-semibold">
                    {setup.secret}
                  </code>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      await copyText(setup.secret, "Setup key");
                      setCopiedKey(true);
                      setTimeout(() => setCopiedKey(false), 2000);
                    }}
                  >
                    {copiedKey ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedKey ? "Copied" : "Copy"}
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Issuer: <strong>MRDU Exam Portal</strong> · 6-digit codes · 30-second refresh
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="totp-setup-code">3. Enter the 6-digit code to verify &amp; enable</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="totp-setup-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="123456"
                  className="sm:max-w-[180px] font-mono tracking-[0.3em]"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  disabled={verifying}
                />
                <Button type="button" disabled={verifying || !/^\d{6}$/.test(code)} onClick={() => void verifySetup()}>
                  {verifying ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                  {verifying ? "Verifying…" : "Verify & Enable"}
                </Button>
                <Button type="button" variant="ghost" disabled={verifying} onClick={() => { setSetup(null); setCode(""); setError(null); }}>
                  Cancel
                </Button>
              </div>
            </div>
          </div>
        ) : status?.enabled ? (
          <div className="space-y-3 rounded-lg border p-4">
            <div className="flex items-start gap-2.5 text-xs text-slate-700">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <p>
                Your account is protected with an Authenticator App. Use a current 6-digit code or an unused recovery code on the sign-in screen&apos;s <strong>Forgot / Reset Password</strong> dialog if you forget your password.
              </p>
            </div>
            <p className="text-xs text-muted-foreground">
              Unused recovery codes: <strong>{status.recoveryCodesRemaining}</strong> of 6
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={starting}
              onClick={() => void startSetup()}
            >
              {starting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Smartphone className="h-3.5 w-3.5" />}
              Replace Authenticator App
            </Button>
            {starting && <p className="flex items-center gap-1.5 text-[11px] text-amber-700"><ShieldAlert className="h-3.5 w-3.5" /> Replacing generates a new secret and invalidates your previous recovery codes.</p>}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              No Authenticator App is linked yet. Set it up now to enable self-service password reset without email.
            </p>
            <Button type="button" disabled={starting} onClick={() => void startSetup()}>
              {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Smartphone className="h-4 w-4" />}
              {starting ? "Generating setup code…" : "Set up Authenticator App"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
