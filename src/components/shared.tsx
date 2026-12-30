import * as React from "react";
import { formatDate } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[28px]">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function KpiCard({
  label,
  value,
  icon,
  hint,
  tone = "default",
}: {
  label: string;
  value: string | number;
  icon?: React.ReactNode;
  hint?: string;
  tone?: "default" | "success" | "warning" | "danger";
}) {
  const tones = {
    default: "text-emerald-600 bg-emerald-50",
    success: "text-emerald-700 bg-emerald-100",
    warning: "text-amber-600 bg-amber-50",
    danger: "text-rose-600 bg-rose-50",
  };
  return (
    <Card className="rounded-2xl border-slate-200/80 p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">{value}</p>
          {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
        </div>
        {icon && <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}>{icon}</div>}
      </div>
    </Card>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; variant: "success" | "warning" | "danger" | "info" | "secondary" }> = {
    LIVE: { label: "Live", variant: "success" },
    UPCOMING: { label: "Upcoming", variant: "info" },
    COMPLETED: { label: "Completed", variant: "secondary" },
    IN_PROGRESS: { label: "In Progress", variant: "warning" },
    SUBMITTED: { label: "Pending Review", variant: "warning" },
    GRADED: { label: "Graded", variant: "success" },
    PUBLISHED: { label: "Published", variant: "success" },
    DRAFT: { label: "Draft", variant: "secondary" },
    LOCKED: { label: "Locked", variant: "danger" },
  };
  const cfg = map[status] ?? { label: status, variant: "secondary" as const };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function ExamStatusBadge({
  exam,
}: {
  exam: { startTime: string | Date; endTime: string | Date; isPublished: boolean; isLocked?: boolean };
}) {
  if (exam.isLocked) return <StatusBadge status="LOCKED" />;
  const now = Date.now();
  if (now < new Date(exam.startTime).getTime()) return <StatusBadge status="UPCOMING" />;
  if (now > new Date(exam.endTime).getTime()) return <StatusBadge status="COMPLETED" />;
  return exam.isPublished ? <StatusBadge status="LIVE" /> : <StatusBadge status="DRAFT" />;
}

export function DateText({ value, withTime }: { value: string | Date | null | undefined; withTime?: boolean }) {
  return <span>{formatDate(value, withTime)}</span>;
}
