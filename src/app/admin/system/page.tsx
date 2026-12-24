"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, Server, KeyRound, Database, ScrollText } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { PageHeader } from "@/components/shared";
import { KpiCard } from "@/components/shared";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/misc";

interface SystemInfo {
  database: string;
  sessionPolicy: { cookie: string; jwtExpiry: string; adminAccessCodeConfigured: boolean };
  counts: {
    users: number; primaryAdmins: number; coAdmins: number;
    exams: number; auditLogs: number; activePasswordCodes: number;
  };
}

export default function SystemControlsPage() {
  const router = useRouter();
  const [info, setInfo] = React.useState<SystemInfo | null>(null);

  React.useEffect(() => {
    void (async () => {
      const me = await apiFetch<{ user: { adminLevel?: string | null } }>("/api/auth/me", { silent: true }).catch(() => null);
      if (me?.user?.adminLevel === "CO_ADMIN") {
        router.replace("/admin/dashboard");
        return;
      }
      try {
        setInfo(await apiFetch<SystemInfo>("/api/system/info"));
      } catch {
        router.replace("/admin/dashboard");
      }
    })();
  }, [router]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Controls"
        description="Institution-wide security posture and session policy — Primary Administrator only."
      />
      {!info ? (
        <Skeleton className="h-64" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard label="Primary Admins" value={info.counts.primaryAdmins} icon={<ShieldCheck className="h-4 w-4" />} />
            <KpiCard label="Co-Admins" value={info.counts.coAdmins} icon={<KeyRound className="h-4 w-4" />} tone="warning" />
            <KpiCard label="Active Password Codes" value={info.counts.activePasswordCodes} icon={<KeyRound className="h-4 w-4" />} />
            <KpiCard label="Audit Records" value={info.counts.auditLogs} icon={<ScrollText className="h-4 w-4" />} tone="success" />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base"><Server className="h-4 w-4" /> Runtime</CardTitle>
                <CardDescription>Server configuration summary (no secrets displayed)</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p><span className="font-medium">Database:</span> {info.database}</p>
                <p><span className="font-medium">Total Users:</span> {info.counts.users}</p>
                <p><span className="font-medium">Total Exams:</span> {info.counts.exams}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base"><Database className="h-4 w-4" /> Session & Access Security</CardTitle>
                <CardDescription>Policies enforced server-side</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p><span className="font-medium">Session Cookie:</span> {info.sessionPolicy.cookie}</p>
                <p><span className="font-medium">JWT Expiry:</span> {info.sessionPolicy.jwtExpiry}</p>
                <p><span className="font-medium">Admin Access Code:</span> {info.sessionPolicy.adminAccessCodeConfigured ? "Server-side configured" : "Using default"}</p>
                <p className="text-xs text-muted-foreground">Co-Admins can only manage Faculty & Students with a one-time 6-digit code issued here by a Primary Admin.</p>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
