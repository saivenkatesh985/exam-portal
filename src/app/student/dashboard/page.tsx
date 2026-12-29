"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Award,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock3,
  FileText,
  KeyRound,
  Loader2,
  Maximize2,
  PlayCircle,
  Radio,
  ShieldCheck,
  TrendingUp,
  User2,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { cn, formatDuration, round2 } from "@/lib/utils";
import { DateText, KpiCard, PageHeader, StatusBadge } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Label, Select } from "@/components/ui/input";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Phase = "UPCOMING" | "LIVE" | "COMPLETED";

interface StudentAttempt {
  id: string;
  attemptNumber: number;
  extraMinutes: number;
  status: string;
  totalScore: number;
  isPassed: boolean;
  startedAt: string;
  submittedAt: string | null;
}

interface StudentExam {
  id: string;
  title: string;
  subject: string;
  description: string | null;
  instructions: string | null;
  createdBy: { id: string; name: string };
  classGroup: { id: string; name: string; code: string } | null;
  durationMinutes: number;
  totalMarks: number;
  passMarks: number;
  negativeMarkingEnabled: boolean;
  startTime: string;
  endTime: string;
  isPublished: boolean;
  resultsPublished: boolean;
  requiresAccessKey?: boolean;
  maxAttempts: number | null;
  bonusAttempts: number;
  maxAllowedAttempts: number | null;
  attemptsRemaining: number | null;
  attemptsUsed: number;
  phase: Phase;
  attempts: StudentAttempt[];
}

interface StudentProfile {
  id: string;
  name: string;
  email: string;
  studentClass: string | null;
  year: string | null;
  semester: string | null;
  section: string | null;
  rollNo: string | null;
}

export default function StudentDashboardPage() {
  const router = useRouter();
  const [exams, setExams] = React.useState<StudentExam[]>([]);
  const [profile, setProfile] = React.useState<StudentProfile | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [startTarget, setStartTarget] = React.useState<StudentExam | null>(null);
  const [detailsName, setDetailsName] = React.useState("");
  const [detailsClass, setDetailsClass] = React.useState("");
  const [detailsYear, setDetailsYear] = React.useState("");
  const [detailsSemester, setDetailsSemester] = React.useState("");
  const [detailsSection, setDetailsSection] = React.useState("");
  const [detailsRollNo, setDetailsRollNo] = React.useState("");
  const [accessKey, setAccessKey] = React.useState("");
  const [starting, setStarting] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<StudentExam[]>("/api/exams"),
      apiFetch<{ user: StudentProfile }>("/api/auth/me", { silent: true }),
    ])
      .then(([examData, meData]) => {
        if (!active) return;
        setExams(Array.isArray(examData) ? examData : []);
        setProfile(meData.user);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load your exams");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function openStartPrompt(exam: StudentExam) {
    setStartTarget(exam);
    setDetailsName(profile?.name ?? "");
    setDetailsClass(profile?.studentClass ?? "");
    setDetailsYear(profile?.year ?? "");
    setDetailsSemester(profile?.semester ?? "");
    setDetailsSection(profile?.section ?? "");
    setDetailsRollNo(profile?.rollNo ?? "");
    setAccessKey("");
  }

  async function confirmStartExam(e: React.FormEvent) {
    e.preventDefault();
    if (!startTarget) return;
    if (detailsName.trim().length < 2) {
      toast.error("Please enter your full name");
      return;
    }
    if (!detailsClass.trim()) {
      toast.error("Please enter your class / branch");
      return;
    }
    if (!detailsYear.trim()) {
      toast.error("Please select your year");
      return;
    }
    if (!detailsSemester.trim()) {
      toast.error("Please select your semester");
      return;
    }
    if (!detailsSection.trim()) {
      toast.error("Please enter your section");
      return;
    }
    if (!detailsRollNo.trim()) {
      toast.error("Please enter your roll number");
      return;
    }
    const isResuming = startTarget.attempts.some((a) => a.status === "IN_PROGRESS");
    if (!isResuming && startTarget.attemptsRemaining === 0) {
      toast.error("Maximum attempts reached for this exam");
      return;
    }
    if (startTarget.requiresAccessKey && !isResuming && !accessKey.trim()) {
      toast.error("Please enter the exam access key provided by your faculty");
      return;
    }

    // Request fullscreen within this click's user activation so the exam take page opens fullscreen automatically.
    let fullscreenReady: Promise<void> | null = null;
    if (typeof document !== "undefined" && !document.fullscreenElement && document.documentElement?.requestFullscreen) {
      fullscreenReady = document.documentElement.requestFullscreen().catch(() => {});
    }

    setStarting(true);
    try {
      const updated = await apiFetch<{ user: StudentProfile }>("/api/auth/me", {
        method: "PATCH",
        body: JSON.stringify({
          name: detailsName.trim(),
          studentClass: detailsClass.trim(),
          year: detailsYear.trim(),
          semester: detailsSemester.trim(),
          section: detailsSection.trim().toUpperCase(),
          rollNo: detailsRollNo.trim().toUpperCase(),
        }),
      });
      setProfile(updated.user);

      await apiFetch(`/api/exams/${startTarget.id}/attempts`, {
        method: "POST",
        body: JSON.stringify({ accessKey: accessKey.trim() || null }),
      });

      if (fullscreenReady) {
        await Promise.race([fullscreenReady, new Promise((resolve) => setTimeout(resolve, 500))]);
      }
      const targetId = startTarget.id;
      window.dispatchEvent(new CustomEvent("mrdu:exam-started", { detail: { examId: targetId } }));
      setStartTarget(null);
      router.push(`/student/exams/${targetId}/take`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start exam");
    } finally {
      setStarting(false);
    }
  }

  const upcoming = exams.filter((e) => e.phase === "UPCOMING");
  const live = exams.filter((e) => e.phase === "LIVE");
  const completed = exams.filter((e) => e.phase === "COMPLETED");

  const publishedAttempts = exams
    .filter((e) => e.resultsPublished)
    .flatMap((e) => e.attempts.filter((a) => a.status !== "IN_PROGRESS"));
  const averageScore = publishedAttempts.length
    ? round2(
        publishedAttempts.reduce((sum, a) => {
          const pct = eTotalMarks(exams, a) > 0 ? (a.totalScore / eTotalMarks(exams, a)) * 100 : 0;
          return sum + pct;
        }, 0) / publishedAttempts.length
      )
    : null;

  const defaultTab = live.length > 0 ? "live" : upcoming.length > 0 ? "upcoming" : "completed";

  return (
    <div>
      <PageHeader
        title="My Dashboard"
        description="Browse your assigned exams, join live assessments, and review published results."
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {loading ? (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28 w-full rounded-lg" />)
        ) : (
          <>
            <KpiCard
              label="Assigned Exams"
              value={exams.length}
              icon={<BookOpen className="h-5 w-5" />}
              hint="Published for you"
            />
            <KpiCard
              label="Live Now"
              value={live.length}
              icon={<Radio className="h-5 w-5" />}
              tone="success"
              hint="Available to start or resume"
            />
            <KpiCard
              label="Completed"
              value={completed.length}
              icon={<CheckCircle2 className="h-5 w-5" />}
              hint="Exam windows ended"
            />
            <KpiCard
              label="Average Score"
              value={averageScore === null ? "—" : `${averageScore}%`}
              icon={<TrendingUp className="h-5 w-5" />}
              tone="warning"
              hint={publishedAttempts.length ? `Across ${publishedAttempts.length} published attempt(s)` : "No published results yet"}
            />
          </>
        )}
      </div>

      {error ? (
        <EmptyState title="Could not load exams" description={error} icon={<FileText className="h-8 w-8" />} />
      ) : loading ? (
        <div className="space-y-4">
          <Skeleton className="h-10 w-80 rounded-lg" />
          <div className="grid gap-4 lg:grid-cols-2">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-52 w-full rounded-lg" />
            ))}
          </div>
        </div>
      ) : (
        <Tabs defaultValue={defaultTab}>
          <TabsList aria-label="Exam categories">
            <TabsTrigger value="upcoming">
              Upcoming <span className="ml-1.5 text-xs opacity-70">{upcoming.length}</span>
            </TabsTrigger>
            <TabsTrigger value="live">
              Live <span className="ml-1.5 text-xs opacity-70">{live.length}</span>
            </TabsTrigger>
            <TabsTrigger value="completed">
              Completed <span className="ml-1.5 text-xs opacity-70">{completed.length}</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="upcoming">
            <ExamGrid exams={upcoming} onStart={openStartPrompt} emptyTitle="No upcoming exams" emptyDescription="New assessments will appear here when published." />
          </TabsContent>
          <TabsContent value="live">
            <ExamGrid exams={live} onStart={openStartPrompt} emptyTitle="No live exams right now" emptyDescription="Check the Upcoming tab for exams scheduled later." />
          </TabsContent>
          <TabsContent value="completed">
            <ExamGrid exams={completed} onStart={openStartPrompt} emptyTitle="No completed exams yet" emptyDescription="Exams whose window has ended will appear here." />
          </TabsContent>
        </Tabs>
      )}

      {/* Pre-Exam Student Details & Access Key Dialog */}
      <Dialog open={Boolean(startTarget)} onOpenChange={(open) => !open && !starting && setStartTarget(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-blue-600" />
              Confirm Student Details &amp; Start Exam
            </DialogTitle>
            <DialogDescription>
              {startTarget?.title} · {startTarget?.subject} — verify your details before starting the exam.
              {startTarget &&
                (!startTarget.attempts.some((a) => a.status === "IN_PROGRESS") &&
                startTarget.maxAllowedAttempts !== null
                  ? ` Starting Attempt ${startTarget.attemptsUsed + 1} of ${startTarget.maxAllowedAttempts}.`
                  : "")}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={confirmStartExam} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="detail-name">Full Name</Label>
                <Input
                  id="detail-name"
                  required
                  value={detailsName}
                  onChange={(e) => setDetailsName(e.target.value)}
                  placeholder="Enter your full name"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="detail-class">Branch</Label>
                <Input
                  id="detail-class"
                  required
                  value={detailsClass}
                  onChange={(e) => setDetailsClass(e.target.value)}
                  placeholder="e.g. CSE"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="detail-rollNo">Roll No</Label>
                <Input
                  id="detail-rollNo"
                  required
                  value={detailsRollNo}
                  onChange={(e) => setDetailsRollNo(e.target.value)}
                  placeholder="e.g. 23CS001"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="detail-year">Year</Label>
                <Select
                  id="detail-year"
                  required
                  value={detailsYear}
                  onChange={(e) => setDetailsYear(e.target.value)}
                >
                  <option value="">Select year</option>
                  <option value="I Year">I Year</option>
                  <option value="II Year">II Year</option>
                  <option value="III Year">III Year</option>
                  <option value="IV Year">IV Year</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="detail-semester">Semester</Label>
                <Select
                  id="detail-semester"
                  required
                  value={detailsSemester}
                  onChange={(e) => setDetailsSemester(e.target.value)}
                >
                  <option value="">Select semester</option>
                  <option value="Semester 1">Semester 1</option>
                  <option value="Semester 2">Semester 2</option>
                  <option value="Semester 3">Semester 3</option>
                  <option value="Semester 4">Semester 4</option>
                  <option value="Semester 5">Semester 5</option>
                  <option value="Semester 6">Semester 6</option>
                  <option value="Semester 7">Semester 7</option>
                  <option value="Semester 8">Semester 8</option>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="detail-section">Section</Label>
                <Input
                  id="detail-section"
                  required
                  value={detailsSection}
                  onChange={(e) => setDetailsSection(e.target.value)}
                  placeholder="e.g. A, B, C"
                />
              </div>
            </div>

            {startTarget?.requiresAccessKey && !startTarget.attempts.some((a) => a.status === "IN_PROGRESS") && (
              <div className="space-y-1.5 rounded-lg border border-blue-200 bg-blue-50/70 p-3">
                <Label htmlFor="detail-access-key" className="flex items-center gap-1.5 text-blue-900">
                  <KeyRound className="h-3.5 w-3.5 text-blue-600" /> Exam Access Key
                </Label>
                <Input
                  id="detail-access-key"
                  required
                  value={accessKey}
                  onChange={(e) => setAccessKey(e.target.value.toUpperCase())}
                  placeholder="Enter key provided by faculty"
                  className="bg-white font-mono text-sm font-semibold uppercase tracking-widest"
                />
              </div>
            )}

            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <Maximize2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <p>
                This exam runs in <strong>full-screen mode</strong>. Switching tabs or exiting full screen is recorded and reported to your faculty.
              </p>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" disabled={starting} onClick={() => setStartTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={starting}>
                {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlayCircle className="h-4 w-4" />}
                {starting
                  ? "Starting…"
                  : startTarget?.attempts.some((a) => a.status === "IN_PROGRESS")
                    ? "Resume Exam"
                    : "Start Exam"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function eTotalMarks(exams: StudentExam[], attempt: StudentAttempt): number {
  return exams.find((e) => e.attempts.some((a) => a.id === attempt.id))?.totalMarks ?? 0;
}

function ExamGrid({
  exams,
  onStart,
  emptyTitle,
  emptyDescription,
}: {
  exams: StudentExam[];
  onStart: (exam: StudentExam) => void;
  emptyTitle: string;
  emptyDescription: string;
}) {
  if (exams.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} icon={<CalendarClock className="h-8 w-8" />} />;
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {exams.map((exam) => (
        <ExamCard key={exam.id} exam={exam} onStart={onStart} />
      ))}
    </div>
  );
}

function ExamCard({ exam, onStart }: { exam: StudentExam; onStart: (exam: StudentExam) => void }) {
  const router = useRouter();
  const inProgress = exam.attempts.find((a) => a.status === "IN_PROGRESS");
  const finished = exam.attempts
    .filter((a) => a.status !== "IN_PROGRESS")
    .sort((a, b) => b.attemptNumber - a.attemptNumber);
  const latest = finished[0];
  const canStart = exam.attemptsRemaining === null || exam.attemptsRemaining > 0;
  const currentAttemptNumber = inProgress?.attemptNumber ?? exam.attemptsUsed + 1;

  return (
    <Card className="flex flex-col p-5 transition-shadow hover:shadow-md">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{exam.subject}</Badge>
            {exam.classGroup && <Badge variant="secondary">{exam.classGroup.code}</Badge>}
            {exam.requiresAccessKey && (
              <Badge variant="info" className="gap-1">
                <KeyRound className="h-3 w-3" /> Key Required
              </Badge>
            )}
          </div>
          <h2 className="mt-2 text-lg font-semibold leading-snug text-slate-900">{exam.title}</h2>
        </div>
        <StatusBadge status={exam.phase} />
      </div>

      {exam.description && <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{exam.description}</p>}

      <div className="mt-4 grid grid-cols-2 gap-3 rounded-md bg-secondary/50 p-3 text-xs sm:grid-cols-3">
        <Meta icon={<Clock3 className="h-3.5 w-3.5" />} label="Duration" value={formatDuration(exam.durationMinutes)} />
        <Meta icon={<Award className="h-3.5 w-3.5" />} label="Total marks" value={String(exam.totalMarks)} />
        <Meta icon={<CheckCircle2 className="h-3.5 w-3.5" />} label="Pass marks" value={String(exam.passMarks)} />
        <Meta icon={<CalendarClock className="h-3.5 w-3.5" />} label="Starts" value={<DateText value={exam.startTime} withTime />} />
        <Meta icon={<CalendarClock className="h-3.5 w-3.5" />} label="Ends" value={<DateText value={exam.endTime} withTime />} />
        <Meta icon={<User2 className="h-3.5 w-3.5" />} label="Created by" value={exam.createdBy.name} />
      </div>

      {exam.negativeMarkingEnabled && (
        <p className="mt-2 text-xs font-medium text-amber-700">Negative marking enabled for this exam</p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
        {exam.attemptsRemaining === 0 ? (
          <Badge variant="danger">Attempts exhausted</Badge>
        ) : exam.maxAllowedAttempts === null ? (
          <Badge variant="secondary">Unlimited attempts</Badge>
        ) : (
          <Badge variant="info">Attempt {currentAttemptNumber} of {exam.maxAllowedAttempts}</Badge>
        )}
        {exam.bonusAttempts > 0 && <Badge variant="info">Extra attempts granted (+{exam.bonusAttempts})</Badge>}
        {inProgress && <StatusBadge status="IN_PROGRESS" />}
        {!exam.resultsPublished && finished.length > 0 && (
          <Badge variant="warning">Results not published yet</Badge>
        )}
      </div>

      {finished.length > 0 && (
        <div className="mt-3 rounded-md border bg-secondary/30 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Previous attempts</p>
          <ul className="mt-2 space-y-1.5">
            {finished.map((attempt) => {
              const percentage =
                exam.resultsPublished && exam.totalMarks > 0
                  ? round2((attempt.totalScore / exam.totalMarks) * 100)
                  : null;
              return (
                <li key={attempt.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline">Attempt #{attempt.attemptNumber}</Badge>
                    <StatusBadge status={attempt.status} />
                    {exam.resultsPublished && (
                      <>
                        <span className="font-medium text-slate-800">
                          {attempt.totalScore} / {exam.totalMarks}{percentage !== null ? ` (${percentage}%)` : ""}
                        </span>
                        <Badge variant={attempt.isPassed ? "success" : "danger"}>
                          {attempt.isPassed ? "Passed" : "Not passed"}
                        </Badge>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <DateText value={attempt.submittedAt ?? attempt.startedAt} withTime />
                    {exam.resultsPublished && (
                      <Link
                        href={`/student/results/${attempt.id}`}
                        aria-label={`View result for attempt ${attempt.attemptNumber}`}
                        className="rounded font-medium text-blue-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        View
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
        {exam.phase === "LIVE" && (inProgress || canStart) && (
          <Button className="w-full sm:w-auto" onClick={() => onStart(exam)}>
            <PlayCircle className="h-4 w-4" />
            {inProgress ? "Resume Exam" : `Start Attempt ${exam.attemptsUsed + 1}`}
          </Button>
        )}
        {exam.phase === "LIVE" && !inProgress && !canStart && (
          <span className="text-xs font-medium text-rose-700">All attempts used for this exam</span>
        )}
        {exam.resultsPublished && latest && (
          <Button
            variant={exam.phase === "LIVE" && finished.length > 0 ? "default" : "outline"}
            className="w-full sm:w-auto"
            onClick={() => router.push(`/student/results/${latest.id}`)}
          >
            <Award className="h-4 w-4" />
            View Result
          </Button>
        )}
        {exam.phase === "UPCOMING" && (
          <span className="text-xs text-muted-foreground">Opens on <DateText value={exam.startTime} withTime /></span>
        )}
        {exam.phase === "COMPLETED" && finished.length === 0 && (
          <span className="text-xs text-muted-foreground">You did not attempt this exam</span>
        )}
      </div>
    </Card>
  );
}

function Meta({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-1.5">
      <span className={cn("mt-0.5 shrink-0 text-muted-foreground")}>{icon}</span>
      <span className="min-w-0">
        <span className="block text-[11px] uppercase tracking-wide text-muted-foreground">{label}</span>
        <span className="block truncate font-medium text-slate-800">{value}</span>
      </span>
    </div>
  );
}
