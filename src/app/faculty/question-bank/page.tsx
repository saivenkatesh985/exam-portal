"use client";

import * as React from "react";
import {
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { apiFetch } from "@/lib/api";
import { buildTemplateCsv, buildTemplateXlsx } from "@/lib/bulk-questions";
import { cn, downloadBlob, formatDate } from "@/lib/utils";
import {
  DIFFICULTIES,
  QUESTION_TYPES,
  questionBankItemSchema,
  type Difficulty,
  type QuestionType,
} from "@/lib/validation";
import { PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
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
import { PromptWithBlanks } from "../_components/prompt-with-blanks";
import { BulkImportDialog } from "../_components/bulk-import-dialog";
import {
  asMatchingOptions,
  asNumberArray,
  asStringArray,
  asStringMatrix,
  questionTypeLabel,
  type QuestionBankItem,
  type QuestionBankListResponse,
} from "../_components/types";

type BankItemPayload = z.infer<typeof questionBankItemSchema>;

function blankCount(prompt: string): number {
  return Math.max(1, (prompt.match(/\{\{\s*blank\s*\}\}/gi) ?? []).length);
}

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

export default function QuestionBankPage() {
  const [subject, setSubject] = React.useState("");
  const [topic, setTopic] = React.useState("");
  const [difficulty, setDifficulty] = React.useState("");
  const [type, setType] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [items, setItems] = React.useState<QuestionBankItem[]>([]);
  const [facets, setFacets] = React.useState<{ subjects: string[]; topics: string[] }>({ subjects: [], topics: [] });
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<QuestionBankItem | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<QuestionBankItem | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [bulkOpen, setBulkOpen] = React.useState(false);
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
    } catch (err) {
      if (mySeq !== seq.current) return;
      setError(err instanceof Error ? err.message : "Failed to load Question Bank");
    } finally {
      if (mySeq === seq.current) setLoading(false);
    }
  }, [subject, topic, difficulty, type, search]);

  React.useEffect(() => {
    const timer = window.setTimeout(() => void load(), 200);
    return () => window.clearTimeout(timer);
  }, [load]);

  function clearFilters() {
    setSubject("");
    setTopic("");
    setDifficulty("");
    setType("");
    setSearch("");
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/question-bank/${deleteTarget.id}`, { method: "DELETE", silent: true });
      toast.success("Question deleted from bank");
      setDeleteTarget(null);
      void load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete question");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Question Bank"
        description="Reusable questions you can edit, import in bulk, or add to any exam."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => downloadTemplate("csv")}>
              <Download className="h-4 w-4" /> CSV Template
            </Button>
            <Button variant="outline" onClick={() => downloadTemplate("xlsx")}>
              <Download className="h-4 w-4" /> Excel Template
            </Button>
            <Button variant="outline" onClick={() => setBulkOpen(true)}>
              <FileSpreadsheet className="h-4 w-4" /> Bulk Import
            </Button>
            <Button onClick={() => { setEditing(null); setEditorOpen(true); }}>
              <Plus className="h-4 w-4" /> New Question
            </Button>
          </div>
        }
      />

      <div className="mb-5 grid gap-3 rounded-lg border bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <div className="space-y-1.5">
          <Label htmlFor="qb-subject">Subject</Label>
          <Input
            id="qb-subject"
            list="qb-subject-options"
            placeholder="Any subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
          <datalist id="qb-subject-options">
            {facets.subjects.map((s) => <option key={s} value={s} />)}
          </datalist>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="qb-topic">Topic</Label>
          <Input
            id="qb-topic"
            list="qb-topic-options"
            placeholder="Any topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />
          <datalist id="qb-topic-options">
            {facets.topics.map((t) => <option key={t} value={t} />)}
          </datalist>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="qb-difficulty">Difficulty</Label>
          <Select id="qb-difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
            <option value="">All difficulties</option>
            {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="qb-type">Question Type</Label>
          <Select id="qb-type" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All types</option>
            {QUESTION_TYPES.map((t) => <option key={t} value={t}>{questionTypeLabel(t)}</option>)}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="qb-search">Keyword Search</Label>
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              id="qb-search"
              className="pl-9"
              placeholder="Search prompt, subject, topic…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="info">{items.length} question{items.length === 1 ? "" : "s"}</Badge>
        <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>Clear Filters</Button>
      </div>

      {error && (
        <Card className="mb-5 border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <div className="flex items-center justify-between gap-3">
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={() => void load()}>Retry</Button>
          </div>
        </Card>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-48" />)}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title={search || subject || topic || difficulty || type ? "No matching questions" : "Your Question Bank is empty"}
          description={
            search || subject || topic || difficulty || type
              ? "Try adjusting or clearing your filters."
              : "Create a question manually, save questions from an exam, or bulk import a CSV/Excel file."
          }
          icon={<BookOpen className="h-8 w-8" />}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <Card key={item.id} className="flex flex-col">
              <CardContent className="flex flex-1 flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="info">{questionTypeLabel(item.type)}</Badge>
                  <Badge variant="outline">{item.marks} mark{item.marks === 1 ? "" : "s"}</Badge>
                  <Badge variant={item.difficulty === "HARD" ? "danger" : item.difficulty === "EASY" ? "success" : "warning"}>
                    {item.difficulty}
                  </Badge>
                  {item.negativeMarks > 0 && <Badge variant="warning">-{item.negativeMarks} neg</Badge>}
                </div>
                <p className="line-clamp-4 flex-1 text-sm text-slate-800">
                  <PromptWithBlanks prompt={item.prompt} />
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="secondary">{item.subject}</Badge>
                  <span>{item.topic}</span>
                  {item.imageUrl && (
                    <span className="inline-flex items-center gap-1"><ImageIcon className="h-3 w-3" /> Image</span>
                  )}
                </div>
                {item.explanation && (
                  <p className="line-clamp-2 rounded-md border bg-slate-50 p-2 text-[11px] text-slate-600">
                    <span className="font-semibold">Explanation:</span> {item.explanation}
                  </p>
                )}
                <div className="flex items-center justify-between gap-2 border-t pt-3">
                  <span className="text-[11px] text-muted-foreground">Updated {formatDate(item.updatedAt)}</span>
                  <div className="flex gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => { setEditing(item); setEditorOpen(true); }}
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-rose-600 hover:bg-rose-50"
                      aria-label={`Delete question: ${item.prompt.slice(0, 40)}`}
                      onClick={() => setDeleteTarget(item)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Question Bank Item" : "New Question Bank Item"}</DialogTitle>
            <DialogDescription>
              All 7 question types with type-specific answer keys.
            </DialogDescription>
          </DialogHeader>
          {editorOpen && (
            <BankItemEditor
              key={editing?.id ?? "new"}
              initial={editing}
              onCancel={() => setEditorOpen(false)}
              onSaved={() => {
                setEditorOpen(false);
                void load();
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete bank question?</DialogTitle>
            <DialogDescription>
              This removes the item from your Question Bank. Questions already copied into exams are unaffected.
            </DialogDescription>
          </DialogHeader>
          <p className="line-clamp-3 rounded-md bg-slate-50 p-3 text-sm text-slate-700">{deleteTarget?.prompt}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="destructive" disabled={deleting} onClick={() => void confirmDelete()}>
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BulkImportDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        onDone={() => void load()}
      />
    </div>
  );
}

function BankItemEditor({
  initial,
  onSaved,
  onCancel,
}: {
  initial: QuestionBankItem | null;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [type, setType] = React.useState<QuestionType>(
    (QUESTION_TYPES.includes(initial?.type as QuestionType) ? initial?.type : "MCQ_SINGLE") as QuestionType
  );
  const [subject, setSubject] = React.useState(initial?.subject ?? "");
  const [topic, setTopic] = React.useState(initial?.topic ?? "General");
  const [difficulty, setDifficulty] = React.useState<Difficulty>(
    (DIFFICULTIES.includes(initial?.difficulty as Difficulty) ? initial?.difficulty : "MEDIUM") as Difficulty
  );
  const [prompt, setPrompt] = React.useState(initial?.prompt ?? "");
  const [imageUrl, setImageUrl] = React.useState(initial?.imageUrl ?? "");
  const [marks, setMarks] = React.useState(String(initial?.marks ?? 1));
  const [negativeMarks, setNegativeMarks] = React.useState(String(initial?.negativeMarks ?? 0));
  const [explanation, setExplanation] = React.useState(initial?.explanation ?? "");
  const [partialCredit, setPartialCredit] = React.useState(initial?.partialCredit ?? false);

  const [mcqOptions, setMcqOptions] = React.useState<string[]>(
    initial && (initial.type === "MCQ_SINGLE" || initial.type === "MCQ_MULTI") && asStringArray(initial.options).length
      ? asStringArray(initial.options)
      : ["", "", "", ""]
  );
  const [singleCorrect, setSingleCorrect] = React.useState<number>(
    initial?.type === "MCQ_SINGLE" ? Number(initial.correctAnswer ?? -1) : -1
  );
  const [multiCorrect, setMultiCorrect] = React.useState<number[]>(
    initial?.type === "MCQ_MULTI" ? asNumberArray(initial.correctAnswer) : []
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
  const [saving, setSaving] = React.useState(false);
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
    if (next === "MCQ_SINGLE" || next === "MCQ_MULTI") {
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
    if (!subject.trim()) return setError("Subject is required");
    if (!prompt.trim()) return setError("Question prompt is required");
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
        if (!/\{\{\s*blank\s*\}\}/i.test(prompt)) return setError('Use the exact placeholder {{blank}} in the prompt');
        const blanksMatrix: string[][] = blankSynonyms.slice(0, blanks).map((row) =>
          row.split(",").map((s) => s.trim()).filter(Boolean)
        );
        if (blanksMatrix.some((row) => row.length === 0)) return setError("Provide at least one accepted answer per blank");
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
      const payload = questionBankItemSchema.parse({
        subject: subject.trim(),
        topic: topic.trim() || "General",
        difficulty,
        type,
        prompt: prompt.trim(),
        imageUrl: imageUrl.trim() || null,
        options,
        correctAnswer,
        acceptedBlanks,
        partialCredit: type === "MCQ_MULTI" ? partialCredit : false,
        marks: Number(marks),
        negativeMarks: Math.max(0, Number(negativeMarks) || 0),
        explanation: explanation.trim() || null,
      }) as BankItemPayload;
      setSaving(true);
      if (initial) {
        await apiFetch(`/api/question-bank/${initial.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
          silent: true,
        });
        toast.success("Question bank item updated");
      } else {
        await apiFetch("/api/question-bank", {
          method: "POST",
          body: JSON.stringify(payload),
          silent: true,
        });
        toast.success("Question added to bank");
      }
      onSaved();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not save question";
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="bi-subject">Subject</Label>
          <Input id="bi-subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Computer Science" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bi-topic">Topic</Label>
          <Input id="bi-topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Algorithms" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bi-type">Question Type</Label>
          <Select id="bi-type" value={type} onChange={(e) => switchType(e.target.value as QuestionType)}>
            {QUESTION_TYPES.map((t) => <option key={t} value={t}>{questionTypeLabel(t)}</option>)}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bi-difficulty">Difficulty</Label>
          <Select id="bi-difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
            {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bi-marks">Marks</Label>
          <Input id="bi-marks" type="number" min={0.5} step={0.5} value={marks} onChange={(e) => setMarks(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="bi-neg">Negative Marks</Label>
          <Input id="bi-neg" type="number" min={0} step={0.25} value={negativeMarks} onChange={(e) => setNegativeMarks(e.target.value)} />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="bi-prompt">Question Prompt</Label>
        <Textarea
          id="bi-prompt"
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={type === "FILL_BLANK" ? "e.g. The capital of France is {{blank}}." : "Enter the question text…"}
        />
        {type === "FILL_BLANK" && (
          <p className="text-xs text-muted-foreground">
            Detected {blanks} blank{blanks === 1 ? "" : "s"}. Use <code>{"{{blank}}"}</code> for each blank.
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="bi-image">Image URL (optional)</Label>
        <Input id="bi-image" type="url" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…" />
      </div>

      {(type === "MCQ_SINGLE" || type === "MCQ_MULTI") && (
        <div className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center justify-between">
            <Label>{type === "MCQ_SINGLE" ? "Options (select correct)" : "Options (check all correct)"}</Label>
            <Button type="button" variant="outline" size="sm" onClick={() => setMcqOptions((prev) => [...prev, ""])}>
              <Plus className="h-3.5 w-3.5" /> Add Option
            </Button>
          </div>
          {mcqOptions.map((opt, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                type={type === "MCQ_SINGLE" ? "radio" : "checkbox"}
                name="bank-correct-option"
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
                    if (type === "MCQ_SINGLE") setSingleCorrect((prev) => (prev === i ? -1 : prev > i ? prev - 1 : prev));
                    else setMultiCorrect((prev) => prev.filter((x) => x !== i).map((x) => (x > i ? x - 1 : x)));
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          ))}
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
        <div className="space-y-2 rounded-lg border p-3">
          <Label>Accepted Answers per Blank (comma-separated synonyms)</Label>
          {Array.from({ length: blanks }).map((_, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[100px_1fr] sm:items-center">
              <span className="text-xs font-medium text-muted-foreground">Blank {i + 1}</span>
              <Input
                value={blankSynonyms[i] ?? ""}
                onChange={(e) => setBlankSynonyms((prev) => prev.map((v, idx) => idx === i ? e.target.value : v))}
                placeholder="e.g. Paris, PARIS"
              />
            </div>
          ))}
        </div>
      )}

      {type === "TRUE_FALSE" && (
        <div className="space-y-2 rounded-lg border p-3">
          <Label>Correct Answer</Label>
          <div className="flex gap-3">
            {[true, false].map((val) => (
              <label key={String(val)} className="flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-sm">
                <input
                  type="radio"
                  name="bank-tf-correct"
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
        <div className="space-y-2 rounded-lg border p-3">
          <Label htmlFor="bi-keywords">Auto-grade Keywords (comma-separated)</Label>
          <Input
            id="bi-keywords"
            value={keywords}
            onChange={(e) => setKeywords(e.target.value)}
            placeholder="e.g. photosynthesis, chlorophyll"
          />
        </div>
      )}

      {type === "DESCRIPTIVE" && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          Descriptive answers are graded manually by faculty.
        </div>
      )}

      {type === "MATCHING" && (
        <div className="space-y-3 rounded-lg border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label>Matching Pairs</Label>
            <div className="flex gap-1.5">
              <Button type="button" variant="outline" size="sm" onClick={() => setMatchingLeft((prev) => [...prev, ""])}>
                <Plus className="h-3.5 w-3.5" /> Left
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setMatchingRight((prev) => [...prev, ""])}>
                <Plus className="h-3.5 w-3.5" /> Right
              </Button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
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

      <div className="space-y-1.5">
        <Label htmlFor="bi-explanation">Explanation (optional)</Label>
        <Textarea
          id="bi-explanation"
          rows={2}
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          placeholder="Explain the correct answer…"
        />
      </div>

      {error && <p className={cn("rounded-md bg-rose-50 p-2 text-xs text-rose-700")}>{error}</p>}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
          {initial ? "Save Changes" : "Add to Bank"}
        </Button>
      </DialogFooter>
    </form>
  );
}
