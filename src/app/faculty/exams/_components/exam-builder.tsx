"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileSpreadsheet,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch, downloadFile } from "@/lib/api";
import { cn, formatDate, round2 } from "@/lib/utils";
import {
  ATTEMPT_SCORE_POLICIES,
  DIFFICULTIES,
  QUESTION_TYPES,
  RESULT_RELEASE_MODES,
  TIMING_MODES,
  examSchema,
  questionSchema,
  type AttemptScorePolicy,
  type Difficulty,
  type QuestionType,
  type TimingMode,
} from "@/lib/validation";
import { PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { EmptyState, Skeleton, Toggle } from "@/components/ui/misc";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PromptWithBlanks } from "../../_components/prompt-with-blanks";
import { timingModeDescription } from "../../_components/exam-policy-badges";
import { BulkImportDialog } from "../../_components/bulk-import-dialog";
import {
  asMatchingOptions,
  asNumberArray,
  asStringArray,
  asStringMatrix,
  generateAccessKey,
  questionTypeLabel,
  type FacultyClass,
  type FacultyExam,
  type FacultyQuestion,
  type QuestionBankItem,
  type QuestionBankListResponse,
} from "../../_components/types";

const formSchema = z
  .object({
    title: z.string().trim().min(3, "Title must be at least 3 characters").max(200),
    subject: z.string().trim().min(1, "Subject is required").max(100),
    classId: z.string(),
    description: z.string(),
    instructions: z.string(),
    durationMinutes: z.coerce.number().int().min(1).max(600),
    passMarks: z.coerce.number().min(0).max(10000),
    negativeMarkingEnabled: z.boolean(),
    shuffleQuestions: z.boolean(),
    shuffleOptions: z.boolean(),
    startTime: z.string().min(1, "Start time is required"),
    endTime: z.string().min(1, "End time is required"),
    isEnabled: z.boolean().default(true),
    isPublished: z.boolean(),
    resultsPublished: z.boolean(),
    resultReleaseMode: z.enum(RESULT_RELEASE_MODES),
    timingMode: z.enum(TIMING_MODES),
    maxAttempts: z.union([
      z.null(),
      z.coerce.number().int("Whole number required").min(1, "Minimum 1 attempt").max(50, "Maximum 50 attempts"),
    ]),
    attemptScorePolicy: z.enum(ATTEMPT_SCORE_POLICIES),
    accessKey: z.string().max(64),
    autoSubmitOnViolation: z.boolean(),
    maxViolations: z.coerce.number().int().min(1, "Minimum 1 violation").max(20, "Maximum 20 violations"),
    enableViolationScoring: z.boolean().default(false),
    violationPenaltyPoints: z.coerce.number().min(0).max(10000).default(0),
    restrictToGrantedStudents: z.boolean(),
    isLocked: z.boolean(),
  })
  .refine((v) => !Number.isNaN(new Date(v.startTime).getTime()), {
    message: "Enter a valid start date/time",
    path: ["startTime"],
  })
  .refine((v) => !Number.isNaN(new Date(v.endTime).getTime()), {
    message: "Enter a valid end date/time",
    path: ["endTime"],
  })
  .refine((v) => new Date(v.endTime) > new Date(v.startTime), {
    message: "End time must be after start time",
    path: ["endTime"],
  });

type ExamFormValues = z.infer<typeof formSchema>;

type QuestionPayload = z.infer<typeof questionSchema>;

const ATTEMPT_PRESETS = [1, 2, 3, 5, null] as const;
const DURATION_PRESETS = [10, 20, 30, 50] as const;

function toTimingMode(value: string | null | undefined): TimingMode {
  return TIMING_MODES.includes(value as TimingMode) ? (value as TimingMode) : "BOTH";
}

function toScorePolicy(value: string | null | undefined): AttemptScorePolicy {
  return ATTEMPT_SCORE_POLICIES.includes(value as AttemptScorePolicy)
    ? (value as AttemptScorePolicy)
    : "LATEST";
}

function toLocalInput(value: string | Date | null | undefined): string {
  if (!value) return "";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultStart(): string {
  return toLocalInput(new Date(Date.now() + 60 * 60 * 1000));
}

function defaultEnd(): string {
  return toLocalInput(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
}

function blankCount(prompt: string): number {
  return Math.max(1, (prompt.match(/\{\{\s*blank\s*\}\}/gi) ?? []).length);
}

export function ExamBuilder({ examId }: { examId?: string }) {
  const router = useRouter();
  const isEdit = Boolean(examId);
  const [loading, setLoading] = React.useState(true);
  const [classes, setClasses] = React.useState<FacultyClass[]>([]);
  const [exam, setExam] = React.useState<FacultyExam | null>(null);
  const [questions, setQuestions] = React.useState<FacultyQuestion[]>([]);
  const [savingMeta, setSavingMeta] = React.useState(false);
  const [busyQuestion, setBusyQuestion] = React.useState(false);
  const [reordering, setReordering] = React.useState(false);
  const [duplicating, setDuplicating] = React.useState(false);
  const [editingQuestion, setEditingQuestion] = React.useState<FacultyQuestion | null>(null);
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [bankImportOpen, setBankImportOpen] = React.useState(false);
  const [bulkImportOpen, setBulkImportOpen] = React.useState(false);

  const form = useForm<ExamFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: "",
      subject: "",
      classId: "",
      description: "",
      instructions: "",
      durationMinutes: 60,
      passMarks: 0,
      negativeMarkingEnabled: false,
      shuffleQuestions: false,
      shuffleOptions: false,
      startTime: defaultStart(),
      endTime: defaultEnd(),
      isEnabled: true,
      isPublished: false,
      resultsPublished: false,
      resultReleaseMode: "MANUAL_PUBLISH",
      timingMode: "BOTH",
      maxAttempts: 1,
      attemptScorePolicy: "LATEST",
      accessKey: generateAccessKey(8),
      autoSubmitOnViolation: true,
      maxViolations: 3,
      enableViolationScoring: false,
      violationPenaltyPoints: 0,
      restrictToGrantedStudents: false,
      isLocked: false,
    },
  });

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [classData, examData] = await Promise.all([
        apiFetch<FacultyClass[]>("/api/classes"),
        examId ? apiFetch<FacultyExam>(`/api/exams/${examId}`) : Promise.resolve(null),
      ]);
      setClasses(classData);
      if (examData) {
        setExam(examData);
        const qs = [...(examData.questions ?? [])].sort((a, b) => a.orderIndex - b.orderIndex);
        setQuestions(qs);
        form.reset({
          title: examData.title,
          subject: examData.subject,
          classId: examData.classId ?? "",
          description: examData.description ?? "",
          instructions: examData.instructions ?? "",
          durationMinutes: examData.durationMinutes,
          passMarks: examData.passMarks,
          negativeMarkingEnabled: examData.negativeMarkingEnabled,
          shuffleQuestions: examData.shuffleQuestions,
          shuffleOptions: examData.shuffleOptions,
          startTime: toLocalInput(examData.startTime),
          endTime: toLocalInput(examData.endTime),
          isEnabled: examData.isEnabled ?? true,
          isPublished: examData.isPublished,
          resultsPublished: examData.resultsPublished,
          resultReleaseMode: examData.resultReleaseMode === "INSTANT" ? "INSTANT" : "MANUAL_PUBLISH",
          timingMode: toTimingMode(examData.timingMode),
          maxAttempts: examData.maxAttempts === null ? null : (examData.maxAttempts ?? 1),
          attemptScorePolicy: toScorePolicy(examData.attemptScorePolicy),
          accessKey: examData.accessKey ?? "",
          autoSubmitOnViolation: examData.autoSubmitOnViolation ?? true,
          maxViolations: examData.maxViolations ?? 3,
          enableViolationScoring: examData.enableViolationScoring ?? false,
          violationPenaltyPoints: examData.violationPenaltyPoints ?? 0,
          restrictToGrantedStudents: examData.restrictToGrantedStudents ?? false,
          isLocked: examData.isLocked,
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load exam builder");
    } finally {
      setLoading(false);
    }
  }, [examId, form]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const watchedTimingMode = form.watch("timingMode");
  const watchedMaxAttempts = form.watch("maxAttempts");
  const watchedAutoSubmitOnViolation = form.watch("autoSubmitOnViolation");
  const watchedSubject = form.watch("subject");
  const allowsMultipleAttempts = watchedMaxAttempts === null || (Number(watchedMaxAttempts) || 1) > 1;
  const effectiveAttemptLimit = watchedMaxAttempts === null ? null : (Number(watchedMaxAttempts) || 1);

  const totalMarks = round2(questions.reduce((sum, q) => sum + Number(q.marks || 0), 0));

  /** Reloads exam + questions without resetting unsaved metadata in the form. */
  const reloadExamQuestions = React.useCallback(async () => {
    if (!examId) return;
    const refreshed = await apiFetch<FacultyExam>(`/api/exams/${examId}`);
    setExam(refreshed);
    setQuestions([...(refreshed.questions ?? [])].sort((a, b) => a.orderIndex - b.orderIndex));
  }, [examId]);

  async function submitMetadata(values: ExamFormValues): Promise<FacultyExam | null> {
    setSavingMeta(true);
    try {
      const payload = examSchema.parse({
        title: values.title,
        subject: values.subject,
        description: values.description || null,
        instructions: values.instructions || null,
        classId: values.classId || null,
        durationMinutes: values.durationMinutes,
        passMarks: values.passMarks,
        negativeMarkingEnabled: values.negativeMarkingEnabled,
        shuffleQuestions: values.shuffleQuestions,
        shuffleOptions: values.shuffleOptions,
        startTime: new Date(values.startTime).toISOString(),
        endTime: values.timingMode === "DURATION"
          ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
          : new Date(values.endTime).toISOString(),
        isEnabled: values.isEnabled,
        isPublished: values.isPublished,
        resultsPublished: values.resultsPublished,
        resultReleaseMode: values.resultReleaseMode,
        timingMode: values.timingMode,
        maxAttempts: values.maxAttempts,
        attemptScorePolicy: values.attemptScorePolicy,
        accessKey: values.accessKey.trim().toUpperCase() || null,
        autoSubmitOnViolation: values.autoSubmitOnViolation,
        maxViolations: values.maxViolations,
        enableViolationScoring: values.enableViolationScoring,
        violationPenaltyPoints: values.violationPenaltyPoints,
        restrictToGrantedStudents: values.restrictToGrantedStudents,
        isLocked: exam?.isLocked ?? false,
      });
      if (examId) {
        const updated = await apiFetch<FacultyExam>(`/api/exams/${examId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        setExam((prev) => (prev ? { ...prev, ...updated } : updated));
        toast.success("Exam settings saved");
        return updated;
      }
      const created = await apiFetch<FacultyExam>("/api/exams", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setExam(created);
      toast.success("Exam created");
      return created;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save exam");
      return null;
    } finally {
      setSavingMeta(false);
    }
  }

  async function onMetadataSubmit(values: ExamFormValues) {
    const saved = await submitMetadata(values);
    if (!saved) return;
    if (!examId) {
      router.replace(`/faculty/exams/${saved.id}/edit`);
    }
  }

  async function saveQuestion(payload: QuestionPayload, existingId?: string) {
    if (!examId) {
      toast.error("Save the exam details first before adding questions");
      return;
    }
    setBusyQuestion(true);
    try {
      const { saveToBank, bankSubject, bankTopic, ...corePayload } = payload;
      if (existingId) {
        const updated = await apiFetch<FacultyQuestion>(`/api/questions/${existingId}`, {
          method: "PATCH",
          body: JSON.stringify(corePayload),
        });
        setQuestions((prev) => prev.map((q) => (q.id === existingId ? updated : q)));
        toast.success("Question updated");
      } else {
        const created = await apiFetch<FacultyQuestion>(`/api/exams/${examId}/questions`, {
          method: "POST",
          body: JSON.stringify({
            ...corePayload,
            orderIndex: questions.length,
            ...(saveToBank ? { saveToBank: true, bankSubject, bankTopic } : {}),
          }),
        });
        setQuestions((prev) => [...prev, created]);
        toast.success(saveToBank ? "Question added & saved to Question Bank" : "Question added");
      }
      setEditingQuestion(null);
      await reloadExamQuestions();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save question");
    } finally {
      setBusyQuestion(false);
    }
  }

  async function deleteQuestion(question: FacultyQuestion) {
    if (!examId) return;
    if (!window.confirm(`Delete question ${question.orderIndex + 1}? This also removes its student answers.`)) return;
    setBusyQuestion(true);
    try {
      await apiFetch(`/api/questions/${question.id}`, { method: "DELETE" });
      const remaining = questions.filter((q) => q.id !== question.id);
      setQuestions(remaining);
      if (editingQuestion?.id === question.id) setEditingQuestion(null);
      const refreshed = await apiFetch<FacultyExam>(`/api/exams/${examId}`);
      setExam(refreshed);
      toast.success("Question deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete question");
    } finally {
      setBusyQuestion(false);
    }
  }

  async function moveQuestion(index: number, direction: -1 | 1) {
    if (!examId) return;
    const target = index + direction;
    if (target < 0 || target >= questions.length) return;
    const next = [...questions];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setReordering(true);
    try {
      await apiFetch(`/api/exams/${examId}/questions/reorder`, {
        method: "POST",
        body: JSON.stringify({ orderedIds: next.map((q) => q.id) }),
      });
      setQuestions(next.map((q, i) => ({ ...q, orderIndex: i })));
      toast.success("Question order updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not reorder questions");
    } finally {
      setReordering(false);
    }
  }

  async function duplicateExam() {
    if (!examId) return;
    setDuplicating(true);
    try {
      const copy = await apiFetch<FacultyExam>(`/api/exams/${examId}/duplicate`, { method: "POST" });
      toast.success(`Duplicated as "${copy.title}"`);
      router.push(`/faculty/exams/${copy.id}/edit`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not duplicate exam");
    } finally {
      setDuplicating(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-96" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={isEdit ? "Edit Exam" : "Create Exam"}
        description={isEdit ? "Update exam settings and manage its question bank." : "Set up exam metadata, then add questions to build your paper."}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setPreviewOpen(true)} disabled={questions.length === 0}>
              <Eye className="h-4 w-4" /> Student Preview
            </Button>
            {isEdit && (
              <Button variant="outline" disabled={duplicating} onClick={() => void duplicateExam()}>
                {duplicating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
                Duplicate Exam
              </Button>
            )}
            {isEdit && (
              <Button
                variant="outline"
                onClick={() => void downloadFile(`/api/exams/${examId}/question-paper?format=pdf`, `question-paper-${examId}.pdf`)}
              >
                <Download className="h-4 w-4" /> Download Question Paper
              </Button>
            )}
            {isEdit && (
              <LinkButton href={`/faculty/exams/${examId}`}>Student Access</LinkButton>
            )}
            {isEdit && (
              <LinkButton href={`/faculty/exams/${examId}/grading`}>Grading Queue</LinkButton>
            )}
          </div>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Exam Details</CardTitle>
              <CardDescription>Configure schedule, eligibility, and publishing options</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={form.handleSubmit(onMetadataSubmit)} className="space-y-5" noValidate>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="title">Exam Title</Label>
                    <Input id="title" placeholder="e.g. Midterm Examination – Data Structures" {...form.register("title")} />
                    {form.formState.errors.title && (
                      <p className="text-xs text-destructive">{form.formState.errors.title.message}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="subject">Subject</Label>
                    <Input id="subject" placeholder="e.g. Computer Science" {...form.register("subject")} />
                    {form.formState.errors.subject && (
                      <p className="text-xs text-destructive">{form.formState.errors.subject.message}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="classId">Assign Branch &amp; Section</Label>
                    <Select id="classId" {...form.register("classId")}>
                      <option value="">All students (no branch/section)</option>
                      {classes.map((cls) => (
                        <option key={cls.id} value={cls.id}>
                          {cls.name} ({cls.code}) · {cls.enrollments.filter((e) => e.user.role === "STUDENT").length} students
                        </option>
                      ))}
                    </Select>
                    <p className="text-[11px] text-muted-foreground">
                      {classes.length === 0
                        ? "No branch sections assigned to your account yet."
                        : `Showing ${classes.length} branch section${classes.length === 1 ? "" : "s"} assigned to you.`}
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="durationMinutes">Duration (minutes)</Label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {DURATION_PRESETS.map((preset) => {
                        const active = Number(form.watch("durationMinutes")) === preset;
                        return (
                          <Button
                            key={preset}
                            type="button"
                            size="sm"
                            variant={active ? "default" : "outline"}
                            aria-pressed={active}
                            onClick={() => form.setValue("durationMinutes", preset, { shouldDirty: true })}
                          >
                            {preset} min
                          </Button>
                        );
                      })}
                      <Input
                        id="durationMinutes"
                        type="number"
                        min={1}
                        max={600}
                        className="h-9 w-24"
                        placeholder="Custom"
                        {...form.register("durationMinutes")}
                      />
                    </div>
                    {form.formState.errors.durationMinutes && (
                      <p className="text-xs text-destructive">{form.formState.errors.durationMinutes.message}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="passMarks">Pass Marks</Label>
                    <Input id="passMarks" type="number" step="0.5" min={0} {...form.register("passMarks")} />
                    {form.formState.errors.passMarks && (
                      <p className="text-xs text-destructive">{form.formState.errors.passMarks.message}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="startTime">Start Date & Time</Label>
                    <Input id="startTime" type="datetime-local" {...form.register("startTime")} />
                    {form.formState.errors.startTime && (
                      <p className="text-xs text-destructive">{form.formState.errors.startTime.message}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="endTime">End Date & Time</Label>
                    <Input id="endTime" type="datetime-local" {...form.register("endTime")} />
                    {form.formState.errors.endTime && (
                      <p className="text-xs text-destructive">{form.formState.errors.endTime.message}</p>
                    )}
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="description">Description</Label>
                    <Textarea id="description" rows={2} placeholder="Brief overview shown to students" {...form.register("description")} />
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="instructions">Instructions</Label>
                    <Textarea id="instructions" rows={3} placeholder="Guidelines for students taking this exam" {...form.register("instructions")} />
                  </div>
                </div>

                <div className="rounded-lg border bg-slate-50/70 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-sm font-semibold">Exam Behavior</p>
                    <Badge variant="info">Total Marks: {totalMarks} (auto from questions)</Badge>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Toggle
                      label="Negative Marking"
                      description="Apply penalties for wrong answers"
                      checked={form.watch("negativeMarkingEnabled")}
                      onCheckedChange={(v) => form.setValue("negativeMarkingEnabled", v)}
                    />
                    <Toggle
                      label="Shuffle Questions"
                      description="Randomize question order per student"
                      checked={form.watch("shuffleQuestions")}
                      onCheckedChange={(v) => form.setValue("shuffleQuestions", v)}
                    />
                    <Toggle
                      label="Shuffle Options"
                      description="Randomize MCQ/Matching options"
                      checked={form.watch("shuffleOptions")}
                      onCheckedChange={(v) => form.setValue("shuffleOptions", v)}
                    />
                    <Toggle
                      label="Publish Exam"
                      description="Allow eligible students to start"
                      checked={form.watch("isPublished")}
                      onCheckedChange={(v) => form.setValue("isPublished", v)}
                    />
                  </div>
                </div>

                <div className="rounded-lg border bg-slate-50/70 p-4">
                  <p className="mb-3 text-sm font-semibold">Timing &amp; Attempt Rules</p>
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="timingMode">Timing Mode</Label>
                      <Select id="timingMode" {...form.register("timingMode")}>
                        <option value="BOTH">Window + Duration (From–To &amp; time limit)</option>
                        <option value="DURATION">Duration Only (No window expiry)</option>
                        <option value="WINDOW">Window Only (From–To date &amp; time)</option>
                      </Select>
                      <p className="text-[11px] text-muted-foreground">
                        {watchedTimingMode === "DURATION"
                          ? "No exam window expiry — controlled by Enable/Disable and per-student access grants. Access code has no expiry."
                          : timingModeDescription(watchedTimingMode)}
                      </p>
                    </div>

                    <div className="space-y-2">
                      <Label>Allowed Attempts</Label>
                      <div className="flex flex-wrap items-center gap-2">
                        {ATTEMPT_PRESETS.map((preset) => {
                          const active = watchedMaxAttempts === preset;
                          return (
                            <Button
                              key={String(preset)}
                              type="button"
                              size="sm"
                              variant={active ? "default" : "outline"}
                              aria-pressed={active}
                              aria-label={preset === null ? "Unlimited attempts" : `Allow ${preset} ${preset === 1 ? "attempt" : "attempts"}`}
                              onClick={() => {
                                form.setValue("maxAttempts", preset, { shouldDirty: true, shouldValidate: true });
                                if (preset === 1) {
                                  form.setValue("attemptScorePolicy", "LATEST", { shouldDirty: true });
                                }
                              }}
                            >
                              {preset === null ? "Unlimited" : preset}
                            </Button>
                          );
                        })}
                        <div className="flex items-center gap-2">
                          <Label htmlFor="customMaxAttempts" className="text-xs text-muted-foreground">
                            Custom
                          </Label>
                          <Input
                            id="customMaxAttempts"
                            type="number"
                            min={1}
                            max={50}
                            className="h-9 w-24 bg-white"
                            placeholder="1–50"
                            aria-label="Custom allowed attempts (1 to 50)"
                            value={watchedMaxAttempts === null ? "" : String(watchedMaxAttempts)}
                            onChange={(e) => {
                              const raw = e.target.value;
                              form.setValue("maxAttempts", raw === "" ? null : Number(raw), {
                                shouldDirty: true,
                                shouldValidate: true,
                              });
                            }}
                          />
                        </div>
                      </div>
                      {form.formState.errors.maxAttempts && (
                        <p className="text-xs text-destructive">{form.formState.errors.maxAttempts.message}</p>
                      )}
                      <p className="text-[11px] text-muted-foreground">
                        {effectiveAttemptLimit === null
                          ? "Students may retake this exam an unlimited number of times."
                          : `Students may take this exam up to ${effectiveAttemptLimit} ${effectiveAttemptLimit === 1 ? "time" : "times"}.`}
                      </p>
                    </div>

                    {allowsMultipleAttempts ? (
                      <div className="space-y-2">
                        <Label htmlFor="attemptScorePolicy">Final Score Rule</Label>
                        <Select id="attemptScorePolicy" {...form.register("attemptScorePolicy")}>
                          <option value="LATEST">Latest Attempt</option>
                          <option value="HIGHEST">Highest Score</option>
                          <option value="FIRST">First Attempt</option>
                        </Select>
                        <p className="text-[11px] text-muted-foreground">
                          Determines which attempt sets the student&apos;s headline score and pass/fail result.
                        </p>
                      </div>
                    ) : (
                      <p className="text-[11px] text-muted-foreground">
                        Only one attempt is allowed, so the final score is always that attempt. Allow more attempts to choose a final score rule.
                      </p>
                    )}

                    <div className="rounded-md border border-emerald-200 bg-emerald-50/50 p-3">
                      <Toggle
                        label="Exam Enabled"
                        description="Turn off to disable student access to this exam without deleting it. You can re-enable anytime."
                        checked={form.watch("isEnabled")}
                        onCheckedChange={(v) => form.setValue("isEnabled", v, { shouldDirty: true })}
                      />
                    </div>

                    <div className="rounded-md border border-blue-200 bg-blue-50/50 p-3">
                      <Toggle
                        label="Restrict to granted students"
                        description="Only students explicitly granted access in Attempt Access may start this exam"
                        checked={form.watch("restrictToGrantedStudents")}
                        onCheckedChange={(v) => form.setValue("restrictToGrantedStudents", v, { shouldDirty: true })}
                      />
                    </div>

                    <div className="rounded-md border border-amber-200 bg-amber-50/50 p-3">
                      <Toggle
                        label="Auto-submit on violation limit"
                        description="Automatically submit an attempt when the student reaches the tab-switch / fullscreen violation limit"
                        checked={watchedAutoSubmitOnViolation}
                        onCheckedChange={(v) => form.setValue("autoSubmitOnViolation", v, { shouldDirty: true })}
                      />
                      {watchedAutoSubmitOnViolation && (
                        <div className="mt-3 max-w-[220px] space-y-1.5">
                          <Label htmlFor="maxViolations" className="flex items-center gap-1.5">
                            <ShieldAlert className="h-3.5 w-3.5 text-amber-700" /> Max Violations (1–20)
                          </Label>
                          <Input
                            id="maxViolations"
                            type="number"
                            min={1}
                            max={20}
                            className="h-9 bg-white"
                            {...form.register("maxViolations")}
                          />
                          {form.formState.errors.maxViolations && (
                            <p className="text-xs text-destructive">{form.formState.errors.maxViolations.message}</p>
                          )}
                          <p className="text-[11px] text-muted-foreground">
                            Attempt is auto-submitted on the {form.watch("maxViolations") || 3}th violation.
                          </p>
                        </div>
                      )}
                      <div className="mt-3 border-t border-amber-200 pt-3">
                        <Toggle
                          label="Opt-in violation scoring (report only)"
                          description="OFF by default. When enabled, automatically computes a report-only deduction; students still see only their original score."
                          checked={Boolean(form.watch("enableViolationScoring"))}
                          onCheckedChange={(v) => form.setValue("enableViolationScoring", v, { shouldDirty: true })}
                        />
                        {Boolean(form.watch("enableViolationScoring")) && (
                          <div className="mt-2 max-w-[220px] space-y-1.5">
                            <Label htmlFor="violationPenaltyPoints">Penalty points per violation</Label>
                            <Input
                              id="violationPenaltyPoints"
                              type="number"
                              min={0}
                              step="0.5"
                              className="h-9 bg-white"
                              {...form.register("violationPenaltyPoints")}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <KeyRound className="h-4 w-4 text-blue-600" />
                      <p className="text-sm font-semibold text-slate-900">Student Access Key</p>
                    </div>
                    <Badge variant={form.watch("accessKey").trim() ? "info" : "secondary"}>
                      {form.watch("accessKey").trim() ? "Key Protected" : "Open Access"}
                    </Badge>
                  </div>
                  <p className="mb-3 text-xs text-muted-foreground">
                    Share this key with your students so only authorized students can start the exam. The access code has no expiry; leave blank for open access.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      id="accessKey"
                      className="max-w-[220px] bg-white font-mono text-sm font-semibold uppercase tracking-widest"
                      placeholder="e.g. EXM7K9P2"
                      {...form.register("accessKey")}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => form.setValue("accessKey", generateAccessKey(8), { shouldDirty: true })}
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Generate
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!form.watch("accessKey").trim()}
                      onClick={() => {
                        const key = form.getValues("accessKey").trim().toUpperCase();
                        void navigator.clipboard.writeText(key);
                        toast.success(`Copied access key: ${key}`);
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </Button>
                    {form.watch("accessKey").trim() && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => form.setValue("accessKey", "", { shouldDirty: true })}
                      >
                        Clear
                      </Button>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border bg-slate-50/70 p-4">
                  <p className="mb-3 text-sm font-semibold">Result Release</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="resultReleaseMode">Release Mode</Label>
                      <Select id="resultReleaseMode" {...form.register("resultReleaseMode")}>
                        <option value="MANUAL_PUBLISH">Manual Publish</option>
                        <option value="INSTANT">Instant (on submission)</option>
                      </Select>
                    </div>
                    <div className="flex items-end pb-1">
                      <Toggle
                        label="Results Published"
                        description="Let students view their scores & feedback"
                        checked={form.watch("resultsPublished")}
                        onCheckedChange={(v) => form.setValue("resultsPublished", v)}
                      />
                    </div>
                  </div>
                </div>

                {exam?.isLocked && (
                  <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                    This exam is locked by an administrator. Unlock it from the Admin Panel to make changes.
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 border-t pt-4">
                  <Button type="submit" disabled={savingMeta || (exam?.isLocked ?? false)}>
                    {savingMeta ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    {isEdit ? "Save Changes" : "Create Exam"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {exam && (
            <Card className="bg-slate-50/50">
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs text-muted-foreground">
                <span>Created by <strong className="text-slate-700">{exam.createdBy?.name ?? "Faculty"}</strong> · Updated {formatDate(exam.updatedAt, true)}</span>
                <span>ID: {exam.id}</span>
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Question Bank</CardTitle>
                <CardDescription>
                  {questions.length} question{questions.length === 1 ? "" : "s"} · {totalMarks} total marks
                  {!examId && " · save the exam first to persist questions"}
                </CardDescription>
              </div>
              {examId && questions.length > 1 && (
                <span className="text-xs text-muted-foreground">Use ↑ ↓ to reorder</span>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 border-b pb-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!examId}
                  onClick={() => setBankImportOpen(true)}
                >
                  <BookOpen className="h-3.5 w-3.5" /> Import from Question Bank
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!examId}
                  onClick={() => setBulkImportOpen(true)}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" /> Bulk Import (CSV/Excel)
                </Button>
                {!examId && (
                  <span className="text-[11px] text-muted-foreground">Save exam details first to enable imports</span>
                )}
              </div>
              {questions.length === 0 ? (
                <EmptyState
                  title="No questions yet"
                  description="Add one with the editor below, import from your Question Bank, or bulk upload a CSV/Excel file."
                  icon={<Plus className="h-8 w-8" />}
                />
              ) : (
                questions.map((q, index) => (
                  <div
                    key={q.id}
                    className={cn(
                      "rounded-lg border p-4 transition",
                      editingQuestion?.id === q.id ? "border-blue-400 bg-blue-50/40" : "hover:border-slate-300"
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white">Q{index + 1}</span>
                          <Badge variant="info">{questionTypeLabel(q.type)}</Badge>
                          <Badge variant="outline">{q.marks} mark{q.marks === 1 ? "" : "s"}</Badge>
                          <Badge
                            variant={q.difficulty === "HARD" ? "danger" : q.difficulty === "EASY" ? "success" : "warning"}
                          >
                            {q.difficulty}
                          </Badge>
                          {q.negativeMarks > 0 && <Badge variant="warning">-{q.negativeMarks} neg</Badge>}
                        </div>
                        <p className="mt-2 line-clamp-2 text-sm text-slate-800">
                          <PromptWithBlanks prompt={q.prompt} />
                        </p>
                        {q.imageUrl && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                            <ImageIcon className="h-3 w-3" /> Image attached
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-1">
                        {examId && (
                          <>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              title="Move up"
                              disabled={reordering || index === 0}
                              onClick={() => void moveQuestion(index, -1)}
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              title="Move down"
                              disabled={reordering || index === questions.length - 1}
                              onClick={() => void moveQuestion(index, 1)}
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="outline"
                              size="icon"
                              className="h-8 w-8"
                              title="Edit question"
                              onClick={() => setEditingQuestion(q)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-rose-600 hover:bg-rose-50"
                              title="Delete question"
                              disabled={busyQuestion}
                              onClick={() => void deleteQuestion(q)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <QuestionEditor
            key={editingQuestion?.id ?? "new"}
            initial={editingQuestion}
            saving={busyQuestion}
            canSave={Boolean(examId)}
            defaultSubject={watchedSubject}
            onCancel={() => setEditingQuestion(null)}
            onSave={saveQuestion}
          />
        </div>
      </div>

      {examId && (
        <BankImportDialog
          open={bankImportOpen}
          onOpenChange={setBankImportOpen}
          examId={examId}
          defaultSubject={watchedSubject}
          onDone={() => void reloadExamQuestions()}
        />
      )}

      {examId && (
        <BulkImportDialog
          open={bulkImportOpen}
          onOpenChange={setBulkImportOpen}
          examId={examId}
          onDone={() => void reloadExamQuestions()}
        />
      )}

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Live Student Preview</DialogTitle>
            <DialogDescription>
              Exactly what students see while taking this exam — correct answers and explanations are hidden.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-lg border bg-slate-50 p-4">
              <p className="text-lg font-bold">{form.watch("title") || "Untitled Exam"}</p>
              <p className="text-sm text-muted-foreground">
                {form.watch("subject") || "Subject"} · {form.watch("durationMinutes")} minutes · {totalMarks} marks · Pass: {form.watch("passMarks")}
              </p>
              {form.watch("instructions") && (
                <p className="mt-2 whitespace-pre-wrap text-xs text-slate-600">{form.watch("instructions")}</p>
              )}
            </div>
            <StudentPreviewQuestions questions={questions} />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function LinkButton({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex h-9 items-center justify-center rounded-md border border-input bg-card px-4 text-sm font-medium shadow-sm transition hover:bg-secondary"
    >
      {children}
    </Link>
  );
}

function StudentPreviewQuestions({ questions }: { questions: FacultyQuestion[] }) {
  return (
    <div className="space-y-4">
      {questions.map((q, index) => (
        <div key={q.id} className="rounded-lg border p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-slate-900">Question {index + 1}</span>
            <span className="text-xs text-muted-foreground">{q.marks} mark{q.marks === 1 ? "" : "s"}</span>
          </div>
          <p className="text-sm text-slate-800"><PromptWithBlanks prompt={q.prompt} /></p>
          {q.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={q.imageUrl} alt={`Question ${index + 1}`} className="mt-3 max-h-56 rounded-md border object-contain" />
          )}
          <div className="mt-3 space-y-2">
            {q.type === "MCQ_SINGLE" &&
              asStringArray(q.options).map((opt, i) => (
                <label key={i} className="flex cursor-not-allowed items-center gap-2 rounded-md border p-2.5 text-sm">
                  <input type="radio" disabled name={`preview-${q.id}`} /> {opt}
                </label>
              ))}
            {(q.type === "MCQ_MULTI" || q.type === "MCQ_MULTIPLE") &&
              asStringArray(q.options).map((opt, i) => (
                <label key={i} className="flex cursor-not-allowed items-center gap-2 rounded-md border p-2.5 text-sm">
                  <input type="checkbox" disabled /> {opt}
                </label>
              ))}
            {q.type === "TRUE_FALSE" && (
              <div className="flex gap-3">
                {["True", "False"].map((v) => (
                  <label key={v} className="flex cursor-not-allowed items-center gap-2 rounded-md border px-4 py-2 text-sm">
                    <input type="radio" disabled name={`tf-${q.id}`} /> {v}
                  </label>
                ))}
              </div>
            )}
            {q.type === "FILL_BLANK" &&
              Array.from({ length: blankCount(q.prompt) }).map((_, i) => (
                <Input key={i} disabled placeholder={`Blank ${i + 1}`} />
              ))}
            {q.type === "SHORT_ANSWER" && <Textarea disabled rows={2} placeholder="Type your short answer…" />}
            {q.type === "DESCRIPTIVE" && <Textarea disabled rows={4} placeholder="Write your detailed response…" />}
            {q.type === "MATCHING" && (() => {
              const { left, right } = asMatchingOptions(q.options);
              return (
                <div className="space-y-2">
                  {left.map((item, i) => (
                    <div key={i} className="flex items-center gap-3">
                      <span className="w-1/2 text-sm">{item}</span>
                      <Select disabled aria-label={`Match for ${item}`}>
                        <option value="">Select…</option>
                        {right.map((r, ri) => <option key={ri} value={ri}>{r}</option>)}
                      </Select>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      ))}
    </div>
  );
}

function BankImportDialog({
  open,
  onOpenChange,
  examId,
  defaultSubject,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  examId: string;
  defaultSubject: string;
  onDone: () => void;
}) {
  const [subject, setSubject] = React.useState("");
  const [topic, setTopic] = React.useState("");
  const [difficulty, setDifficulty] = React.useState("");
  const [type, setType] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [items, setItems] = React.useState<QuestionBankItem[]>([]);
  const [facets, setFacets] = React.useState<{ subjects: string[]; topics: string[] }>({ subjects: [], topics: [] });
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const seq = React.useRef(0);

  const load = React.useCallback(async () => {
    const mySeq = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (subject.trim()) params.set("subject", subject.trim());
      if (topic.trim()) params.set("topic", topic.trim());
      if (difficulty) params.set("difficulty", difficulty);
      if (type) params.set("type", type);
      if (search.trim()) params.set("search", search.trim());
      const data = await apiFetch<QuestionBankListResponse>(`/api/question-bank?${params.toString()}`, { silent: true });
      if (mySeq !== seq.current) return;
      setItems(data.items);
      setFacets(data.facets);
      const available = new Set(data.items.map((i) => i.id));
      setSelectedIds((prev) => prev.filter((id) => available.has(id)));
    } catch (err) {
      if (mySeq !== seq.current) return;
      setError(err instanceof Error ? err.message : "Failed to load Question Bank");
    } finally {
      if (mySeq === seq.current) setLoading(false);
    }
  }, [subject, topic, difficulty, type, search]);

  React.useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => void load(), 200);
    return () => window.clearTimeout(timer);
  }, [open, load]);

  function clearFilters() {
    setSubject("");
    setTopic("");
    setDifficulty("");
    setType("");
    setSearch("");
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleImport() {
    if (selectedIds.length === 0) return;
    setImporting(true);
    try {
      const res = await apiFetch<{ imported: number; questions: FacultyQuestion[] }>(
        `/api/exams/${examId}/questions/from-bank`,
        { method: "POST", body: JSON.stringify({ itemIds: selectedIds }), silent: true }
      );
      toast.success(`Imported ${res.imported} question${res.imported === 1 ? "" : "s"} from Question Bank`);
      setSelectedIds([]);
      onOpenChange(false);
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not import questions");
    } finally {
      setImporting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-blue-600" /> Import from Question Bank
          </DialogTitle>
          <DialogDescription>
            Select reusable questions to deep-copy into this exam. Existing exam questions are not modified.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid gap-3 rounded-lg border bg-slate-50/70 p-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="bank-subject">Subject</Label>
              <Input
                id="bank-subject"
                list="bank-subject-options"
                placeholder={defaultSubject ? `e.g. ${defaultSubject}` : "Any subject"}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
              <datalist id="bank-subject-options">
                {facets.subjects.map((s) => <option key={s} value={s} />)}
              </datalist>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bank-topic">Topic</Label>
              <Input
                id="bank-topic"
                list="bank-topic-options"
                placeholder="Any topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              />
              <datalist id="bank-topic-options">
                {facets.topics.map((t) => <option key={t} value={t} />)}
              </datalist>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bank-difficulty">Difficulty</Label>
              <Select id="bank-difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
                <option value="">All difficulties</option>
                {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bank-type">Question Type</Label>
              <Select id="bank-type" value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">All types</option>
                {QUESTION_TYPES.map((t) => <option key={t} value={t}>{questionTypeLabel(t)}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="bank-search">Keyword Search</Label>
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  id="bank-search"
                  className="pl-9"
                  placeholder="Search prompt, subject, or topic…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>Clear Filters</Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={items.length === 0}
              onClick={() => setSelectedIds(items.map((i) => i.id))}
            >
              Select All ({items.length})
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={selectedIds.length === 0} onClick={() => setSelectedIds([])}>
              Clear Selection
            </Button>
            <Badge variant="info" className="ml-auto">{selectedIds.length} selected</Badge>
          </div>

          {error && (
            <p className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</p>
          )}

          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20" />)}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              title="No matching bank questions"
              description="Adjust your filters or add questions to the Question Bank first."
              icon={<BookOpen className="h-8 w-8" />}
            />
          ) : (
            <div className="max-h-[380px] space-y-2 overflow-y-auto pr-1">
              {items.map((item) => {
                const checked = selectedIds.includes(item.id);
                return (
                  <label
                    key={item.id}
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition",
                      checked ? "border-blue-400 bg-blue-50/50" : "hover:border-slate-300"
                    )}
                  >
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 shrink-0 accent-blue-600"
                      checked={checked}
                      onChange={() => toggleSelect(item.id)}
                      aria-label={`Select question: ${item.prompt.slice(0, 60)}`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-slate-800">{item.prompt}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <Badge variant="info">{questionTypeLabel(item.type)}</Badge>
                        <Badge variant="outline">{item.marks} mark{item.marks === 1 ? "" : "s"}</Badge>
                        <Badge variant={item.difficulty === "HARD" ? "danger" : item.difficulty === "EASY" ? "success" : "warning"}>
                          {item.difficulty}
                        </Badge>
                        <Badge variant="secondary">{item.subject}{item.topic ? ` · ${item.topic}` : ""}</Badge>
                        {item.imageUrl && <Badge variant="outline">Image</Badge>}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="button" disabled={selectedIds.length === 0 || importing} onClick={() => void handleImport()}>
            {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            Import {selectedIds.length || ""} Selected
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function QuestionEditor({
  initial,
  saving,
  canSave,
  defaultSubject,
  onSave,
  onCancel,
}: {
  initial: FacultyQuestion | null;
  saving: boolean;
  canSave: boolean;
  defaultSubject: string;
  onSave: (payload: QuestionPayload, existingId?: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [type, setType] = React.useState<QuestionType>(
    (QUESTION_TYPES.includes(initial?.type as QuestionType) ? initial?.type : "MCQ_SINGLE") as QuestionType
  );
  const [prompt, setPrompt] = React.useState(initial?.prompt ?? "");
  const [imageUrl, setImageUrl] = React.useState(initial?.imageUrl ?? "");
  const [marks, setMarks] = React.useState(String(initial?.marks ?? 2));
  const [negativeMarks, setNegativeMarks] = React.useState(String(initial?.negativeMarks ?? 0));
  const [difficulty, setDifficulty] = React.useState<Difficulty>(
    (DIFFICULTIES.includes(initial?.difficulty as Difficulty) ? initial?.difficulty : "MEDIUM") as Difficulty
  );
  const [explanation, setExplanation] = React.useState(initial?.explanation ?? "");
  const [partialCredit, setPartialCredit] = React.useState(initial?.partialCredit ?? false);
  const [saveToBank, setSaveToBank] = React.useState(false);
  const [bankSubject, setBankSubject] = React.useState("");
  const [bankTopic, setBankTopic] = React.useState("");

  // Type-specific state
  const [mcqOptions, setMcqOptions] = React.useState<string[]>(
    initial && (initial.type === "MCQ_SINGLE" || initial.type === "MCQ_MULTI" || initial.type === "MCQ_MULTIPLE") && asStringArray(initial.options).length
      ? asStringArray(initial.options)
      : ["", "", "", ""]
  );
  const [singleCorrect, setSingleCorrect] = React.useState<number>(
    initial?.type === "MCQ_SINGLE" ? Number(initial.correctAnswer ?? -1) : -1
  );
  const [multiCorrect, setMultiCorrect] = React.useState<number[]>(
    initial?.type === "MCQ_MULTI" || initial?.type === "MCQ_MULTIPLE" ? asNumberArray(initial.correctAnswer) : []
  );
  const [blankSynonyms, setBlankSynonyms] = React.useState<string[]>(
    initial?.type === "FILL_BLANK" ? asStringMatrix(initial.acceptedBlanks).map((s) => s.join(", ")) : []
  );
  const [tfCorrect, setTfCorrect] = React.useState<boolean>(initial?.correctAnswer === true);
  const [keywords, setKeywords] = React.useState<string>(
    initial?.type === "SHORT_ANSWER" ? asStringArray(initial.correctAnswer).join(", ") : ""
  );
  const [matchingLeft, setMatchingLeft] = React.useState<string[]>(
    initial?.type === "MATCHING" ? asMatchingOptions(initial.options).left : ["", ""]
  );
  const [matchingRight, setMatchingRight] = React.useState<string[]>(
    initial?.type === "MATCHING" ? asMatchingOptions(initial.options).right : ["", ""]
  );
  const [matchingMap, setMatchingMap] = React.useState<number[]>(
    initial?.type === "MATCHING" ? asNumberArray(initial.correctAnswer) : []
  );
  const [error, setError] = React.useState<string | null>(null);

  const blanks = blankCount(prompt);

  React.useEffect(() => {
    if (type === "FILL_BLANK") {
      setBlankSynonyms((prev) => Array.from({ length: blanks }, (_, i) => prev[i] ?? ""));
    }
    if (type === "MATCHING") {
      setMatchingMap((prev) => Array.from({ length: matchingLeft.length }, (_, i) => prev[i] ?? 0));
    }
  }, [type, blanks, matchingLeft.length]);

  function switchType(next: QuestionType) {
    setType(next);
    setError(null);
    if (next === "MCQ_SINGLE" || next === "MCQ_MULTI" || next === "MCQ_MULTIPLE") {
      if (mcqOptions.length < 2) setMcqOptions(["", "", "", ""]);
    }
    if (next === "MATCHING") {
      if (matchingLeft.length < 2) setMatchingLeft(["", ""]);
      if (matchingRight.length < 2) setMatchingRight(["", ""]);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!prompt.trim()) {
      setError("Question prompt is required");
      return;
    }
    if (!Number.isFinite(Number(marks)) || Number(marks) <= 0) {
      setError("Marks must be greater than 0");
      return;
    }
    let options: unknown = null;
    let correctAnswer: unknown = null;
    let acceptedBlanks: unknown = null;

    switch (type) {
      case "MCQ_SINGLE":
      case "MCQ_MULTI": {
        const entries = mcqOptions.map((o, i) => ({ text: o.trim(), i })).filter((o) => o.text);
        if (entries.length < 2) return setError("Provide at least 2 non-empty options");
        const indexMap = new Map<number, number>();
        entries.forEach((entry, cleanIdx) => indexMap.set(entry.i, cleanIdx));
        options = entries.map((o) => o.text);
        if (type === "MCQ_SINGLE") {
          const correct = indexMap.get(singleCorrect);
          if (correct === undefined) return setError("Select the correct option");
          correctAnswer = correct;
        } else {
          const selected = multiCorrect.map((i) => indexMap.get(i)).filter((v): v is number => v !== undefined);
          if (selected.length === 0) return setError("Select at least one correct option");
          correctAnswer = selected;
        }
        break;
      }
      case "FILL_BLANK": {
        if (!/\{\{\s*blank\s*\}\}/i.test(prompt)) {
          return setError('Use the exact placeholder {{blank}} in the prompt');
        }
        const blanksMatrix: string[][] = blankSynonyms.slice(0, blanks).map((row) =>
          row.split(",").map((s) => s.trim()).filter(Boolean)
        );
        if (blanksMatrix.some((row) => row.length === 0)) {
          return setError("Provide at least one accepted answer per blank");
        }
        acceptedBlanks = blanksMatrix;
        break;
      }
      case "TRUE_FALSE":
        correctAnswer = tfCorrect;
        break;
      case "SHORT_ANSWER":
        correctAnswer = keywords.split(",").map((s) => s.trim()).filter(Boolean);
        break;
      case "DESCRIPTIVE":
        correctAnswer = null;
        break;
      case "MATCHING": {
        const left = matchingLeft.map((s) => s.trim());
        const right = matchingRight.map((s) => s.trim());
        if (left.some((s) => !s) || right.some((s) => !s)) return setError("All left and right pairs must be filled");
        if (left.length < 2 || right.length < 2) return setError("Provide at least 2 items on each side");
        options = { left, right };
        correctAnswer = Array.from({ length: left.length }, (_, i) => matchingMap[i] ?? 0);
        break;
      }
    }

    try {
      const payload = questionSchema.parse({
        type,
        prompt: prompt.trim(),
        imageUrl: imageUrl.trim() || null,
        options,
        correctAnswer,
        acceptedBlanks,
        partialCredit: type === "MCQ_MULTI" ? partialCredit : false,
        marks: Number(marks),
        negativeMarks: Math.max(0, Number(negativeMarks) || 0),
        difficulty,
        explanation: explanation.trim() || null,
        ...(saveToBank && !initial
          ? {
              saveToBank: true,
              bankSubject: bankSubject.trim() || defaultSubject.trim() || undefined,
              bankTopic: bankTopic.trim() || undefined,
            }
          : {}),
      }) as QuestionPayload;
      await onSave(payload, initial?.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid question");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {initial ? <Pencil className="h-4 w-4 text-blue-600" /> : <Plus className="h-4 w-4 text-blue-600" />}
          {initial ? `Edit Question ${initial.orderIndex + 1}` : "Add Question"}
        </CardTitle>
        <CardDescription>All 7 question types with type-specific answer keys</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_140px_120px]">
            <div className="space-y-2">
              <Label htmlFor="q-type">Question Type</Label>
              <Select id="q-type" value={type} onChange={(e) => switchType(e.target.value as QuestionType)}>
                {QUESTION_TYPES.map((t) => (
                  <option key={t} value={t}>{questionTypeLabel(t)}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="q-marks">Marks</Label>
              <Input id="q-marks" type="number" min={0.5} step={0.5} value={marks} onChange={(e) => setMarks(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="q-neg">Negative</Label>
              <Input id="q-neg" type="number" min={0} step={0.25} value={negativeMarks} onChange={(e) => setNegativeMarks(e.target.value)} />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="q-prompt">Question Prompt</Label>
            <Textarea
              id="q-prompt"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={type === "FILL_BLANK" ? "e.g. The capital of France is {{blank}} and its currency is {{blank}}." : "Enter the question text…"}
            />
            {type === "FILL_BLANK" && (
              <p className="text-xs text-muted-foreground">
                Detected {blanks} blank{blanks === 1 ? "" : "s"}. Use <code>{"{{blank}}"}</code> for each blank.
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="q-image">Image URL (optional)</Label>
              <Input id="q-image" type="url" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="q-difficulty">Difficulty</Label>
              <Select id="q-difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
                {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
              </Select>
            </div>
          </div>

          {/* Type-specific answer editors */}
          {(type === "MCQ_SINGLE" || type === "MCQ_MULTI") && (
            <div className="space-y-2 rounded-lg border p-4">
              <div className="flex items-center justify-between">
                <Label>{type === "MCQ_SINGLE" ? "Options (select correct radio)" : "Options (check all correct)"}</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setMcqOptions((prev) => [...prev, ""])}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Option
                </Button>
              </div>
              <div className="space-y-2">
                {mcqOptions.map((opt, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      type={type === "MCQ_SINGLE" ? "radio" : "checkbox"}
                      name="correct-option"
                      aria-label={`Mark option ${i + 1} correct`}
                      className="h-4 w-4 shrink-0 accent-blue-600"
                      checked={type === "MCQ_SINGLE" ? singleCorrect === i : multiCorrect.includes(i)}
                      onChange={() => {
                        if (type === "MCQ_SINGLE") setSingleCorrect(i);
                        else setMultiCorrect((prev) => prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]);
                      }}
                    />
                    <span className="w-5 text-xs font-medium text-muted-foreground">{String.fromCharCode(65 + i)}</span>
                    <Input
                      value={opt}
                      onChange={(e) => setMcqOptions((prev) => prev.map((v, idx) => idx === i ? e.target.value : v))}
                      placeholder={`Option ${i + 1}`}
                    />
                    {mcqOptions.length > 2 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-rose-600"
                        onClick={() => {
                          setMcqOptions((prev) => prev.filter((_, idx) => idx !== i));
                          if (type === "MCQ_SINGLE") {
                            setSingleCorrect((prev) => (prev === i ? -1 : prev > i ? prev - 1 : prev));
                          } else {
                            setMultiCorrect((prev) => prev.filter((x) => x !== i).map((x) => (x > i ? x - 1 : x)));
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
              {type === "MCQ_MULTI" && (
                <Toggle
                  label="Partial Credit"
                  description="Award proportional marks for partially correct selections"
                  checked={partialCredit}
                  onCheckedChange={setPartialCredit}
                />
              )}
            </div>
          )}

          {type === "FILL_BLANK" && (
            <div className="space-y-3 rounded-lg border p-4">
              <Label>Accepted Answers per Blank (comma-separated synonyms)</Label>
              {Array.from({ length: blanks }).map((_, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[100px_1fr] sm:items-center">
                  <span className="text-xs font-medium text-muted-foreground">Blank {i + 1}</span>
                  <Input
                    value={blankSynonyms[i] ?? ""}
                    onChange={(e) => setBlankSynonyms((prev) => prev.map((v, idx) => idx === i ? e.target.value : v))}
                    placeholder="e.g. Paris, PARIS, city of light"
                  />
                </div>
              ))}
            </div>
          )}

          {type === "TRUE_FALSE" && (
            <div className="space-y-2 rounded-lg border p-4">
              <Label>Correct Answer</Label>
              <div className="flex gap-3">
                {[true, false].map((val) => (
                  <label key={String(val)} className="flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm">
                    <input
                      type="radio"
                      name="tf-correct"
                      checked={tfCorrect === val}
                      onChange={() => setTfCorrect(val)}
                      className="accent-blue-600"
                    />
                    {val ? "True" : "False"}
                  </label>
                ))}
              </div>
            </div>
          )}

          {type === "SHORT_ANSWER" && (
            <div className="space-y-2 rounded-lg border p-4">
              <Label htmlFor="q-keywords">Auto-grade Keywords (comma-separated)</Label>
              <Input
                id="q-keywords"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                placeholder="e.g. photosynthesis, chlorophyll, sunlight"
              />
              <p className="text-xs text-muted-foreground">
                Leave empty to require manual teacher grading for this question.
              </p>
            </div>
          )}

          {type === "DESCRIPTIVE" && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              Descriptive answers are always graded manually by faculty in the Grading Queue.
            </div>
          )}

          {type === "MATCHING" && (
            <div className="space-y-3 rounded-lg border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label>Matching Pairs (map each left item to a right option)</Label>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setMatchingLeft((prev) => [...prev, ""])}
                  >
                    <Plus className="h-3.5 w-3.5" /> Left
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setMatchingRight((prev) => [...prev, ""])}
                  >
                    <Plus className="h-3.5 w-3.5" /> Right
                  </Button>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground">Left Column</p>
                  {matchingLeft.map((item, i) => (
                    <div key={i} className="flex items-center gap-1.5">
                      <Input
                        value={item}
                        onChange={(e) => setMatchingLeft((prev) => prev.map((v, idx) => idx === i ? e.target.value : v))}
                        placeholder={`Left ${i + 1}`}
                      />
                      {matchingLeft.length > 2 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-rose-600"
                          onClick={() => {
                            setMatchingLeft((prev) => prev.filter((_, idx) => idx !== i));
                            setMatchingMap((prev) => prev.filter((_, idx) => idx !== i));
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground">Right Column</p>
                  {matchingRight.map((item, i) => (
                    <div key={i} className="flex items-center gap-1.5">
                      <span className="w-5 text-xs text-muted-foreground">{String.fromCharCode(65 + i)}</span>
                      <Input
                        value={item}
                        onChange={(e) => setMatchingRight((prev) => prev.map((v, idx) => idx === i ? e.target.value : v))}
                        placeholder={`Right ${i + 1}`}
                      />
                      {matchingRight.length > 2 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-rose-600"
                          onClick={() => {
                            setMatchingRight((prev) => prev.filter((_, idx) => idx !== i));
                            setMatchingMap((prev) => prev.map((v) => (v >= i ? Math.max(0, v - 1) : v)));
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-2 border-t pt-3">
                <p className="text-xs font-semibold text-muted-foreground">Correct Mapping</p>
                {matchingLeft.map((left, i) => (
                  <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr] sm:items-center">
                    <span className="truncate text-sm">{left || `Left ${i + 1}`}</span>
                    <Select
                      value={String(matchingMap[i] ?? 0)}
                      onChange={(e) => setMatchingMap((prev) => prev.map((v, idx) => idx === i ? Number(e.target.value) : v))}
                    >
                      {matchingRight.map((right, ri) => (
                        <option key={ri} value={ri}>{String.fromCharCode(65 + ri)}. {right || `Right ${ri + 1}`}</option>
                      ))}
                    </Select>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="q-explanation">Explanation (optional, shown after results release)</Label>
            <Textarea
              id="q-explanation"
              rows={2}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Explain the correct answer…"
            />
          </div>

          {!initial && (
            <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/40 p-4">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-blue-600"
                  checked={saveToBank}
                  onChange={(e) => setSaveToBank(e.target.checked)}
                />
                <BookOpen className="h-4 w-4 text-blue-600" /> Save to Question Bank
              </label>
              {saveToBank && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="q-bank-subject">Bank Subject</Label>
                    <Input
                      id="q-bank-subject"
                      value={bankSubject}
                      onChange={(e) => setBankSubject(e.target.value)}
                      placeholder={defaultSubject || "Defaults to exam subject"}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="q-bank-topic">Bank Topic (optional)</Label>
                    <Input
                      id="q-bank-topic"
                      value={bankTopic}
                      onChange={(e) => setBankTopic(e.target.value)}
                      placeholder="e.g. Data Structures"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {error && <p className="rounded-md bg-rose-50 p-2 text-xs text-rose-700">{error}</p>}
          {!canSave && (
            <p className="rounded-md bg-blue-50 p-2 text-xs text-blue-700">
              Save the exam details first, then add questions. You can also create the exam and add questions right after.
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t pt-4">
            {initial && <Button type="button" variant="outline" onClick={onCancel}>Cancel Edit</Button>}
            <Button type="submit" disabled={saving || !canSave}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : initial ? <CheckCircle2 className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {initial ? "Update Question" : "Add Question"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
