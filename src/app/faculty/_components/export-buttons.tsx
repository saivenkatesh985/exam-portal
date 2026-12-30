"use client";

import * as React from "react";
import { Download, FileSpreadsheet, FileText, Table2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadFile } from "@/lib/api";
import { cn } from "@/lib/utils";

type ExportFormat = "csv" | "xlsx" | "pdf";

const FORMATS: Array<{ format: ExportFormat; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { format: "csv", label: "CSV", icon: Table2 },
  { format: "xlsx", label: "Excel", icon: FileSpreadsheet },
  { format: "pdf", label: "PDF", icon: FileText },
];

export function ExportButtons({
  examId,
  className,
  showLabel = true,
  fields,
  scoringMode,
}: {
  examId?: string;
  className?: string;
  showLabel?: boolean;
  fields?: string;
  scoringMode?: string;
}) {
  const [busy, setBusy] = React.useState<ExportFormat | null>(null);

  async function download(format: ExportFormat) {
    setBusy(format);
    try {
      const params = new URLSearchParams({ format });
      if (examId) params.set("examId", examId);
      if (fields) params.set("fields", fields);
      if (scoringMode) params.set("scoringMode", scoringMode);
      await downloadFile(`/api/exports/marks?${params.toString()}`, `marks-${examId || "all"}.${format}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not download marksheet");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {FORMATS.map(({ format, label, icon: Icon }) => (
        <Button
          key={format}
          type="button"
          variant="outline"
          size="sm"
          disabled={busy !== null}
          onClick={() => download(format)}
          title={`Download ${label}`}
        >
          {busy === format ? (
            <Download className="h-3.5 w-3.5 animate-pulse" />
          ) : (
            <Icon className="h-3.5 w-3.5" />
          )}
          {showLabel && <span>{label}</span>}
        </Button>
      ))}
    </div>
  );
}
