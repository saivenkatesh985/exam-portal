"use client";

import Link from "next/link";
import { KeyRound, ShieldAlert, User2 } from "lucide-react";
import type { AuthUser } from "@/lib/auth";
import { PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TotpEnrollmentCard } from "@/components/totp-enrollment-card";

/** Student/Faculty profile & security. Never requests fullscreen. */
export function ProfileSecurity({ user }: { user: AuthUser }) {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile & Security"
        description="Review your account details and link an Authenticator App for self-service password reset."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User2 className="h-5 w-5 text-primary" /> Account Details
          </CardTitle>
          <CardDescription>Your institutional MRDU Exam Portal identity.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Name</p>
            <p className="mt-0.5 text-sm font-medium">{user.name}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Login ID / Email</p>
            <p className="mt-0.5 text-sm font-medium">{user.email}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Role</p>
            <p className="mt-0.5 text-sm font-medium">{user.role}</p>
          </div>
          {user.rollNo && (
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Roll No</p>
              <p className="mt-0.5 text-sm font-medium">{user.rollNo}</p>
            </div>
          )}
          {user.employeeId && (
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Faculty ID</p>
              <p className="mt-0.5 text-sm font-medium">{user.employeeId}</p>
            </div>
          )}
          {user.studentClass && (
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Branch</p>
              <p className="mt-0.5 text-sm font-medium">{user.studentClass}</p>
            </div>
          )}
          {user.section && (
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Section</p>
              <p className="mt-0.5 text-sm font-medium">{user.section}</p>
            </div>
          )}
          {user.year && (
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Year</p>
              <p className="mt-0.5 text-sm font-medium">{user.year}</p>
            </div>
          )}
          {user.semester && (
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Semester</p>
              <p className="mt-0.5 text-sm font-medium">{user.semester}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {!user.totpEnabled && (
        <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-slate-800">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p>
            <strong>Authenticator App setup is required.</strong> Link Google Authenticator, Microsoft Authenticator, or any TOTP app below before you can access your exams, results, or dashboard.
          </p>
        </div>
      )}

      <TotpEnrollmentCard
        required={!user.totpEnabled}
        homeHref={user.role === "STUDENT" ? "/student/dashboard" : "/faculty/dashboard"}
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-primary" /> Password
          </CardTitle>
          <CardDescription>Update your password while signed in.</CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/change-password">
            <Button variant="outline" size="sm">Change Password</Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
