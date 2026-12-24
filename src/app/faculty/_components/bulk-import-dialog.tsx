"use client";

import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Pencil,
  RotateCcw,
  SkipForward,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import {
  buildTemplateCsv,
  buildTemplateXlsx,
  parseBulkWorkbook,
  type BulkPreviewRow,
  type ParsedBulkRow,
} from "@/lib/bulk-questions";
import { cn, downloadBlob } from "@/lib/utils";
import { DIFFICULTIES, QUESTION_TYPES } from "@/lib/validation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label, Select, Textarea } from "@/components/ui/input";
import { Skeleton, Toggle } from "@/components/ui/misc";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { questionTypeLabel, type BulkImportCommitResult } from "./types";

type EditableRow = BulkPreviewRow & { promptEdited?: boolean };

interface PreviewResponse {
  previews: BulkPreviewRow[];
  counters: { total: number; valid: number; warnings: number; errors: number; duplicates: number };
}

interface LocalIssues {
  errors: string[];
  warnings: string[];
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 500;

function computeCounters(rows: EditableRow[]): PreviewResponse["counters"] {
  return {
    total: rows.length,
    valid: rows.filter((r) => r.errors.length === 0).length,
    warnings: rows.filter((r) => r.warnings.length > 0).length,
    errors: rows.filter((r) => r.errors.length > 0).length,
    duplicates: rows.filter((r) => r.duplicate !== null).length,
  };
}

/** Ensures client-parsed rows satisfy the preview API's strict schema while preserving local validation errors. */
function sanitizeRow(row: ParsedBulkRow): Record<string, unknown> {
  return {
    rowNumber: row.rowNumber,
    type: QUESTION_TYPES.includes(row.type) ? row.type : "MCQ_SINGLE",
    prompt: row.prompt.trim() || "Invalid empty prompt",
    options: row.options ?? null,
    correctAnswer: row.correctAnswer ?? null,
    acceptedBlanks: row.acceptedBlanks ?? null,
    partialCredit: Boolean(row.partialCredit),
    marks: Number.isFinite(row.marks) && row.marks > 0 ? row.marks : 1,
    negativeMarks: Number.isFinite(row.negativeMarks) && row.negativeMarks >= 0 ? row.negativeMarks : 0,
    difficulty: DIFFICULTIES.includes(row.difficulty) ? row.difficulty : "MEDIUM",
    subject: row.subject,
    topic: row.topic,
    explanation: row.explanation ?? null,
    imageUrl: row.imageUrl ?? null,
    decision: row.decision,
  };
}

function duplicateSourceLabel(source: string): string {
  if (/^row\s+\d+$/i.test(source)) return source;
  if (source === "Current Exam" || source === "Question Bank") return source;
  return source;
}

export function BulkImportDialog({
  open,
  onOpenChange,
  examId,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  examId?: string;
  onDone: () => void;
}) {
  const [fileName, setFileName] = React.useState("");
  const [rows, setRows] = React.useState<EditableRow[]>([]);
  const [counters, setCounters] = React.useState<PreviewResponse["counters"] | null>(null);
  const [previewing, setPreviewing] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [fileError, setFileError] = React.useState<string | null>(null);
  const [previewError, setPreviewError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<BulkImportCommitResult | null>(null);
  const [mode, setMode] = React.useState<"valid_only" | "strict">("valid_only");
  const [duplicatePolicy, setDuplicatePolicy] = React.useState<"allow" | "skip_duplicates" | "reject_duplicates">("skip_duplicates");
  const [saveToBank, setSaveToBank] = React.useState(false);
  const [dragActive, setDragActive] = React.useState(false);
  const [editingRowNumber, setEditingRowNumber] = React.useState<number | null>(null);

  const rowsRef = React.useRef<EditableRow[]>([]);
  const localIssues = React.useRef<Map<number, LocalIssues>>(new Map());
  const previewSeq = React.useRef(0);
  const repreviewTimer = React.useRef<number | null>(null);
  const fileInput = React.useRef<HTMLInputElement | null>(null);

  const updateRows = React.useCallback((next: EditableRow[]) => {
    rowsRef.current = next;
    setRows(next);
  }, []);

  const runPreview = React.useCallback(
    async (currentRows: EditableRow[]) => {
      if (currentRows.length === 0) return;
      const seq = ++previewSeq.current;
      setPreviewing(true);
      setPreviewError(null);
      try {
        const data = await apiFetch<PreviewResponse>("/api/questions/bulk-preview", {
          method: "POST",
          body: JSON.stringify({ examId, rows: currentRows.map(sanitizeRow) }),
          silent: true,
        });
        if (seq !== previewSeq.current) return;
        const merged: EditableRow[] = data.previews.map((p, i) => {
          const base = currentRows[i];
          const local = localIssues.current.get(p.rowNumber ?? i + 2);
          const localErrors = (local?.errors ?? []).filter(
            (e) => !base?.promptEdited || !/prompt|blank placeholder/i.test(e)
          );
          const errors = Array.from(
            new Set([
              ...localErrors,
              ...(p.prompt.trim() ? [] : ["Prompt is required"]),
              ...p.errors,
            ])
          );
          const warnings = Array.from(new Set([...(local?.warnings ?? []), ...p.warnings]));
          return {
            ...p,
            errors,
            warnings,
            duplicate: p.duplicate,
            decision: base?.decision,
            promptEdited: base?.promptEdited,
          };
        });
        updateRows(merged);
        setCounters(computeCounters(merged));
      } catch (err) {
        if (seq !== previewSeq.current) return;
        setPreviewError(err instanceof Error ? err.message : "Could not run duplicate preview");
      } finally {
        if (seq === previewSeq.current) setPreviewing(false);
      }
    },
    [examId, updateRows]
  );

  React.useEffect(() => {
    if (open) return;
    previewSeq.current++;
    if (repreviewTimer.current !== null) window.clearTimeout(repreviewTimer.current);
    localIssues.current = new Map();
    updateRows([]);
    setCounters(null);
    setFileName("");
    setFileError(null);
    setPreviewError(null);
    setResult(null);
    setEditingRowNumber(null);
    setDragActive(false);
  }, [open, updateRows]);

  React.useEffect(() => {
    return () => {
      if (repreviewTimer.current !== null) window.clearTimeout(repreviewTimer.current);
      previewSeq.current++;
    };
  }, []);

  function downloadTemplate(format: "csv" | "xlsx") {
    try {
      if (format === "csv") {
        downloadBlob(
          new Blob([new Uint8Array(buildTemplateCsv())], { type: "text/csv;charset=utf-8" }),
          "question_import_template.csv"
        );
      } else {
        downloadBlob(
          new Blob([new Uint8Array(buildTemplateXlsx())], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          }),
          "question_import_template.xlsx"
        );
      }
      toast.success(`Downloaded ${format.toUpperCase()} template`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not build template");
    }
  }

  async function handleFile(file: File) {
    setFileError(null);
    setResult(null);
    if (!/\.(csv|xlsx|xls)$/i.test(file.name)) {
      setFileError("Only .csv, .xlsx and .xls files are supported.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFileError("File exceeds the 5 MB limit.");
      return;
    }
    try {
      const parsed = parseBulkWorkbook(await file.arrayBuffer(), file.name);
      if (parsed.length > MAX_ROWS) {
        throw new Error(`Row limit exceeded: maximum ${MAX_ROWS} questions per upload`);
      }
      const issues = new Map<number, LocalIssues>();
      const initial: EditableRow[] = parsed.map((r) => {
        issues.set(r.rowNumber ?? 0, { errors: [...r.errors], warnings: [...r.warnings] });
        return { ...r, duplicate: null, warnings: [], errors: [], promptEdited: false };
      });
      localIssues.current = issues;
      updateRows(initial);
      setCounters(computeCounters(initial));
      setFileName(file.name);
      setEditingRowNumber(null);
      await runPreview(initial);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not parse the uploaded file";
      setFileError(msg);
      updateRows([]);
      setCounters(null);
      setFileName("");
    }
  }

  function updatePrompt(index: number, prompt: string) {
    const next = rowsRef.current.map((r, i) =>
      i === index
        ? {
            ...r,
            prompt,
            promptEdited: true,
            duplicate: null,
            errors: prompt.trim() ? r.errors.filter((e) => !/prompt|blank placeholder/i.test(e)) : ["Prompt is required"],
          }
        : r
    );
    updateRows(next);
    setCounters(computeCounters(next));
    if (repreviewTimer.current !== null) window.clearTimeout(repreviewTimer.current);
    repreviewTimer.current = window.setTimeout(() => void runPreview(next), 600);
  }

  function setDecision(index: number, decision: "import" | "skip" | undefined) {
    updateRows(rowsRef.current.map((r, i) => (i === index ? { ...r, decision } : r)));
  }

  function skipAllDuplicates() {
    updateRows(rowsRef.current.map((r) => (r.duplicate ? { ...r, decision: "skip" } : r)));
    toast.success("Marked all duplicates to skip");
  }

  function keepFirstOccurrenceOnly() {
    let count = 0;
    const next = rowsRef.current.map((r) => {
      const match = /^Row\s+(\d+)$/i.exec(r.duplicate?.source ?? "");
      const earlierRow = match ? Number(match[1]) : null;
      if (r.duplicate && earlierRow !== null && earlierRow < (r.rowNumber ?? 0)) {
        count++;
        return { ...r, decision: "skip" as const };
      }
      return r;
    });
    updateRows(next);
    toast.success(count ? `Skipping ${count} in-file duplicate${count === 1 ? "" : "s"}` : "No in-file repeats found");
  }

  function resetDecisions() {
    updateRows(rowsRef.current.map((r) => ({ ...r, decision: undefined })));
    toast.success("Row decisions reset");
  }

  async function handleSubmit() {
    const active = rowsRef.current;
    if (active.length === 0) return;
    const invalidRows = active.filter((r) => r.errors.length > 0);
    if (mode === "strict" && invalidRows.length > 0) {
      const first = invalidRows[0];
      setPreviewError(
        `Strict mode blocked import — Row ${first.rowNumber ?? 0}: ${first.errors.join("; ")}${
          invalidRows.length > 1 ? ` (and ${invalidRows.length - 1} more invalid row${invalidRows.length > 2 ? "s" : ""})` : ""
        }`
      );
      toast.error("Strict validation failed — fix row errors before importing");
      return;
    }
    const rowsToSend = mode === "valid_only" ? active.filter((r) => r.errors.length === 0) : active;
    if (rowsToSend.length === 0) {
      toast.error("No valid rows to import");
      return;
    }
    setSubmitting(true);
    setResult(null);
    try {
      const endpoint = examId
        ? `/api/exams/${examId}/questions/bulk-import`
        : "/api/question-bank/bulk-import";
      const res = await apiFetch<BulkImportCommitResult>(endpoint, {
        method: "POST",
        body: JSON.stringify({
          rows: rowsToSend.map(sanitizeRow),
          mode,
          duplicatePolicy,
          ...(examId ? { saveToBank } : {}),
        }),
        silent: true,
      });
      const localErrors = invalidRows.map((r) => ({ row: r.rowNumber ?? 0, error: r.errors.join("; ") }));
      setResult({ ...res, errors: [...localErrors, ...res.errors] });
      toast.success(`Imported ${res.importedCount} question${res.importedCount === 1 ? "" : "s"}`, {
        description: `Skipped ${res.skippedCount} · ${res.duplicateCount} duplicate${res.duplicateCount === 1 ? "" : "s"} detected`,
      });
      onDone();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Bulk import failed";
      setPreviewError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-blue-600" />
            Bulk Import Questions
          </DialogTitle>
          <DialogDescription>
            {examId
              ? "Upload a CSV or Excel file to add multiple questions to this exam, with duplicate detection and inline fixes."
              : "Upload a CSV or Excel file to add multiple questions to your Question Bank, with duplicate detection and inline fixes."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-slate-50/70 p-3">
            <span className="text-xs font-medium text-muted-foreground">Templates:</span>
            <Button type="button" variant="outline" size="sm" onClick={() => downloadTemplate("csv")}>
              <Download className="h-3.5 w-3.5" /> CSV Template
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => downloadTemplate("xlsx")}>
              <Download className="h-3.5 w-3.5" /> XLSX Template
            </Button>
            <span className="ml-auto text-[11px] text-muted-foreground">Max 5 MB · 500 rows · .csv / .xlsx / .xls</span>
          </div>

          <div
            role="button"
            tabIndex={0}
            aria-label="Upload questions file"
            onClick={() => fileInput.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInput.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const dropped = e.dataTransfer.files[0];
              if (dropped) void handleFile(dropped);
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-center transition",
              dragActive ? "border-blue-500 bg-blue-50" : "hover:border-blue-400 hover:bg-slate-50"
            )}
          >
            <Upload className="h-6 w-6 text-blue-600" />
            <p className="text-sm font-medium">
              {fileName ? `Loaded: ${fileName}` : "Drop a file here or click to choose a CSV / Excel workbook"}
            </p>
            <p className="text-xs text-muted-foreground">
              Supports all 7 question types with per-row validation and duplicate detection
            </p>
            <input
              ref={fileInput}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              aria-label="Choose CSV or Excel file"
              onChange={(e) => {
                const selected = e.target.files?.[0];
                if (selected) void handleFile(selected);
                e.target.value = "";
              }}
            />
          </div>

          {fileError && (
            <p className="flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" /> {fileError}
            </p>
          )}
          {previewError && (
            <p className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0" /> {previewError}
            </p>
          )}

          {previewing && !counters && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16" />)}
            </div>
          )}

          {counters && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {[
                { label: "Total Rows", value: counters.total, tone: "text-slate-900" },
                { label: "Valid", value: counters.valid, tone: "text-emerald-700" },
                { label: "Warnings", value: counters.warnings, tone: "text-amber-700" },
                { label: "Errors", value: counters.errors, tone: "text-rose-700" },
                { label: "Duplicates", value: counters.duplicates, tone: "text-blue-700" },
              ].map((item) => (
                <div key={item.label} className="rounded-lg border bg-card p-3">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{item.label}</p>
                  <p className={cn("mt-1 text-2xl font-bold", item.tone)}>{item.value}</p>
                </div>
              ))}
            </div>
          )}

          {rows.length > 0 && (
            <>
              <div className="grid gap-3 rounded-lg border bg-slate-50/70 p-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="bulk-mode">Validation Mode</Label>
                  <Select id="bulk-mode" value={mode} onChange={(e) => setMode(e.target.value as "valid_only" | "strict")}>
                    <option value="valid_only">Import valid rows only</option>
                    <option value="strict">Strict (stop on any error)</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bulk-duplicate-policy">Duplicate Policy</Label>
                  <Select
                    id="bulk-duplicate-policy"
                    value={duplicatePolicy}
                    onChange={(e) => setDuplicatePolicy(e.target.value as "allow" | "skip_duplicates" | "reject_duplicates")}
                  >
                    <option value="skip_duplicates">Skip duplicates</option>
                    <option value="allow">Allow duplicates</option>
                    <option value="reject_duplicates">Reject duplicates</option>
                  </Select>
                </div>
                {examId ? (
                  <div className="flex items-end pb-1">
                    <Toggle
                      label="Save to Question Bank too"
                      description="Also copy imported questions into your bank"
                      checked={saveToBank}
                      onCheckedChange={setSaveToBank}
                    />
                  </div>
                ) : (
                  <div className="flex items-end pb-1 text-xs text-muted-foreground">
                    Per-row decisions override the bulk duplicate policy.
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">Bulk actions:</span>
                <Button type="button" size="sm" variant="outline" onClick={skipAllDuplicates}>
                  <SkipForward className="h-3.5 w-3.5" /> Skip All Duplicates
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={keepFirstOccurrenceOnly}>
                  Keep First Occurrence Only
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={resetDecisions}>
                  <RotateCcw className="h-3.5 w-3.5" /> Reset Decisions
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={previewing}
                  onClick={() => void runPreview(rowsRef.current)}
                  className="ml-auto"
                >
                  {previewing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                  Re-check Duplicates
                </Button>
              </div>

              <div className="max-h-[420px] overflow-auto rounded-lg border">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 z-10 bg-slate-100 text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <tr>
                      <th className="w-16 px-3 py-2">Row</th>
                      <th className="w-36 px-3 py-2">Type</th>
                      <th className="min-w-[260px] px-3 py-2">Prompt</th>
                      <th className="w-20 px-3 py-2">Marks</th>
                      <th className="min-w-[200px] px-3 py-2">Duplicate</th>
                      <th className="min-w-[180px] px-3 py-2">Warnings / Errors</th>
                      <th className="min-w-[170px] px-3 py-2">Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {rows.map((row, index) => (
                      <tr
                        key={`${row.rowNumber ?? index}-${index}`}
                        className={cn(
                          row.errors.length > 0 ? "bg-rose-50/50" : row.decision === "skip" ? "bg-slate-100/60 opacity-75" : ""
                        )}
                      >
                        <td className="px-3 py-2 align-top font-mono text-xs text-muted-foreground">
                          {row.rowNumber ?? index + 2}
                        </td>
                        <td className="px-3 py-2 align-top">
                          <Badge variant="outline">{questionTypeLabel(row.type)}</Badge>
                          <p className="mt-1 text-[11px] text-muted-foreground">{row.difficulty}</p>
                        </td>
                        <td className="px-3 py-2 align-top">
                          {editingRowNumber === (row.rowNumber ?? index) ? (
                            <div className="space-y-1.5">
                              <Textarea
                                rows={2}
                                aria-label={`Edit prompt for row ${row.rowNumber ?? index + 2}`}
                                value={row.prompt}
                                onChange={(e) => updatePrompt(index, e.target.value)}
                                onBlur={() => void runPreview(rowsRef.current)}
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-6 px-2 text-xs"
                                onClick={() => setEditingRowNumber(null)}
                              >
                                Done editing
                              </Button>
                            </div>
                          ) : (
                            <p className="line-clamp-3 text-xs text-slate-800">{row.prompt || "(empty prompt)"}</p>
                          )}
                          {row.subject && (
                            <p className="mt-1 text-[11px] text-muted-foreground">
                              {row.subject}{row.topic ? ` · ${row.topic}` : ""}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2 align-top text-xs font-semibold">{row.marks}</td>
                        <td className="px-3 py-2 align-top">
                          {row.duplicate ? (
                            <div className="space-y-1">
                              <Badge variant={row.duplicate.exact ? "danger" : "warning"}>
                                {row.duplicate.exact ? "Exact" : "Near"} · {Math.round(row.duplicate.similarity * 100)}%
                              </Badge>
                              <p className="text-[11px] font-medium text-slate-700">
                                {duplicateSourceLabel(row.duplicate.source)}
                              </p>
                              <p className="line-clamp-2 text-[11px] italic text-muted-foreground">
                                “{row.duplicate.snippet}”
                              </p>
                            </div>
                          ) : (
                            <Badge variant="success">Unique</Badge>
                          )}
                        </td>
                        <td className="px-3 py-2 align-top text-[11px]">
                          {row.errors.map((e, ei) => (
                            <p key={`e-${ei}`} className="text-rose-700">• {e}</p>
                          ))}
                          {row.warnings.map((w, wi) => (
                            <p key={`w-${wi}`} className="text-amber-700">• {w}</p>
                          ))}
                          {row.errors.length === 0 && row.warnings.length === 0 && (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2 align-top">
                          <div className="flex flex-col gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-7 justify-start px-2 text-xs"
                              onClick={() => setEditingRowNumber(editingRowNumber === (row.rowNumber ?? index) ? null : (row.rowNumber ?? index))}
                            >
                              <Pencil className="h-3 w-3" /> Edit Prompt Inline
                            </Button>
                            {row.duplicate && (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={row.decision === "import" ? "default" : "outline"}
                                  className="h-7 justify-start px-2 text-xs"
                                  onClick={() => setDecision(index, "import")}
                                >
                                  Import Anyway
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={row.decision === "skip" ? "secondary" : "outline"}
                                  className="h-7 justify-start px-2 text-xs"
                                  onClick={() => setDecision(index, "skip")}
                                >
                                  Skip Duplicate
                                </Button>
                              </>
                            )}
                            {row.decision && (
                              <span className="text-[11px] font-medium text-blue-700">
                                Decision: {row.decision === "import" ? "Import anyway" : "Skip"}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {result && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 text-sm">
              <div className="flex flex-wrap items-center gap-3 font-medium text-emerald-900">
                <CheckCircle2 className="h-4 w-4" />
                <span>Import complete: {result.importedCount} imported</span>
                <Badge variant="outline">{result.skippedCount} skipped</Badge>
                <Badge variant="outline">{result.duplicateCount} duplicates</Badge>
              </div>
              {result.errors.length > 0 && (
                <div className="mt-3 max-h-40 overflow-auto rounded-md border border-rose-200 bg-white p-3 text-xs text-rose-700">
                  <p className="mb-1 font-semibold">Row errors ({result.errors.length}):</p>
                  <ul className="list-disc space-y-0.5 pl-4">
                    {result.errors.map((e, i) => (
                      <li key={i}><strong>Row {e.row}:</strong> {e.error}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          <Button type="button" disabled={rows.length === 0 || submitting || previewing} onClick={() => void handleSubmit()}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {examId ? "Import into Exam" : "Import into Question Bank"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
