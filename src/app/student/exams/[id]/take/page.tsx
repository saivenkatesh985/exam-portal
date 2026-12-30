"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  Award,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  Clock3,
  Info,
  Keyboard,
  KeyRound,
  Loader2,
  Maximize2,
  RefreshCw,
  Send,
  ShieldAlert,
  WifiOff,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ThemeSwitcher } from "@/components/theme-provider";
import { ApiClientError, apiFetch } from "@/lib/api";
import { cn, formatDuration } from "@/lib/utils";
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
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/misc";
import {
  asIndex,
  asMatchingOptions,
  asNumberArray,
  asStringArray,
  blankCount,
  isAnswered,
  normalizeMatchingResponse,
  QUESTION_TYPE_LABELS,
  type QuestionType,
  type TakeQuestion,
} from "../../../_lib/question-helpers";

interface TakeResponse {
  attempt: {
    id: string;
    attemptNumber: number;
    maxAttempts: number | null;
    extraMinutes: number;
    extraTimeNote: string | null;
    startedAt: string;
    status: string;
    tabSwitchCount: number;
    fullscreenExitCount: number;
    extensionOrAiAlertCount?: number;
    autoSubmittedForViolation: boolean;
    violationReason: string | null;
  };
  exam: {
    id: string;
    title: string;
    subject: string;
    description: string | null;
    instructions: string | null;
    autoSubmitOnViolation: boolean;
    maxViolations: number;
    durationMinutes: number;
    totalMarks: number;
    passMarks: number;
    negativeMarkingEnabled: boolean;
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    endTime: string;
  };
  deadline: string;
  serverNow: string;
  questions: TakeQuestion[];
}

interface SaveResponse {
  saved: boolean;
  answerId: string;
  deadline: string;
  serverNow: string;
  autoSubmitted?: boolean;
  tabSwitchCount?: number;
  fullscreenExitCount?: number;
  totalViolations?: number;
  maxViolations?: number;
  violationReason?: string | null;
}

interface ViolationEventPayload {
  type: string;
  reason: string;
  timestamp: string;
}

interface ViolationResponse {
  autoSubmitted: boolean;
  tabSwitchCount: number;
  fullscreenExitCount: number;
  extensionOrAiAlertCount?: number;
  totalViolations: number;
  maxViolations: number;
  violationReason?: string | null;
  violationDeduction?: number | null;
  status: string;
}

interface AutoSubmitInfo {
  tabSwitchCount: number;
  fullscreenExitCount: number;
  extensionOrAiAlertCount?: number;
  totalViolations: number;
  maxViolations: number;
  violationReason: string | null;
}

interface DeadlineResponse {
  attemptId: string;
  attemptNumber: number;
  extraMinutes: number;
  extraTimeNote: string | null;
  deadline: string;
  serverNow: string;
}

interface AttemptResponse {
  id: string;
  examId: string;
  studentId: string;
  attemptNumber: number;
  startedAt: string;
  submittedAt: string | null;
  status: string;
  totalScore: number;
  isPassed: boolean;
  tabSwitchCount: number;
}

interface SavePayload {
  questionId: string;
  responseData: unknown;
  markedForReview: boolean;
}

interface QueuedAnswer {
  payload: SavePayload;
  updatedAt: number;
}

interface Draft {
  responses: Record<string, unknown>;
  marked: Record<string, boolean>;
  savedAt: number;
}

type SaveStatus = "saved" | "saving" | "syncing" | "offline" | "back-online";
type FontSize = "sm" | "base" | "lg" | "xl";

const FONT_SIZES: FontSize[] = ["sm", "base", "lg", "xl"];
const FONT_SIZE_CLASSES: Record<FontSize, string> = {
  sm: "text-sm",
  base: "text-base",
  lg: "text-lg",
  xl: "text-xl",
};

const AUTOSAVE_DELAY_MS = 700;
const RESYNC_INTERVAL_MS = 30_000;
const DEADLINE_POLL_INTERVAL_MS = 10_000;
const SWITCH_COOLDOWN_MS = 1_000;
const VIOLATION_FLUSH_DELAY_MS = 400;
const SAVE_TIMEOUT_MS = 8_000;
const MIN_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 15_000;
const FONT_STORAGE_KEY = "mrdu-exam-font-size";

function draftKey(attemptId: string): string {
  return `exam_attempt_draft_${attemptId}`;
}

function queueKey(attemptId: string): string {
  return `exam_attempt_queue_${attemptId}`;
}

function readDraft(attemptId: string): Draft | null {
  try {
    const raw = localStorage.getItem(draftKey(attemptId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const obj = parsed as Record<string, unknown>;
    const responses = obj.responses;
    const marked = obj.marked;
    if (typeof responses !== "object" || responses === null || typeof marked !== "object" || marked === null) return null;
    return {
      responses: responses as Record<string, unknown>,
      marked: marked as Record<string, boolean>,
      savedAt: typeof obj.savedAt === "number" ? obj.savedAt : 0,
    };
  } catch {
    return null;
  }
}

function writeDraft(attemptId: string, responses: Record<string, unknown>, marked: Record<string, boolean>): void {
  try {
    const draft: Draft = { responses, marked, savedAt: Date.now() };
    localStorage.setItem(draftKey(attemptId), JSON.stringify(draft));
  } catch {
    // Storage may be unavailable or full; server saves still work.
  }
}

function readQueue(attemptId: string): Map<string, QueuedAnswer> {
  const map = new Map<string, QueuedAnswer>();
  try {
    const raw = localStorage.getItem(queueKey(attemptId));
    if (!raw) return map;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return map;
    const obj = parsed as Record<string, unknown>;
    for (const [questionId, entry] of Object.entries(obj)) {
      if (typeof entry !== "object" || entry === null) continue;
      const candidate = entry as Record<string, unknown>;
      const payload = candidate.payload;
      if (typeof payload !== "object" || payload === null) continue;
      const p = payload as Record<string, unknown>;
      if (
        p.questionId === questionId &&
        typeof questionId === "string" &&
        typeof p.markedForReview === "boolean"
      ) {
        map.set(questionId, {
          payload: {
            questionId,
            responseData: p.responseData ?? null,
            markedForReview: p.markedForReview,
          },
          updatedAt: typeof candidate.updatedAt === "number" ? candidate.updatedAt : 0,
        });
      }
    }
  } catch {
    // Ignore malformed or unavailable storage.
  }
  return map;
}

function writeQueue(attemptId: string, queue: Map<string, QueuedAnswer>): void {
  try {
    const serialized: Record<string, QueuedAnswer> = {};
    for (const [questionId, entry] of queue.entries()) {
      serialized[questionId] = entry;
    }
    localStorage.setItem(queueKey(attemptId), JSON.stringify(serialized));
  } catch {
    // Storage may be unavailable or full.
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export default function TakeExamPage() {
  const params = useParams<{ id: string }>();
  const examId = params.id;
  const router = useRouter();
  const pathname = usePathname();
  const isTakeRoute = pathname === `/student/exams/${examId}/take`;

  const [data, setData] = React.useState<TakeResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [loadErrorStatus, setLoadErrorStatus] = React.useState<number | null>(null);

  const [currentIndex, setCurrentIndex] = React.useState(0);
  const [responses, setResponses] = React.useState<Record<string, unknown>>({});
  const [marked, setMarked] = React.useState<Record<string, boolean>>({});
  const [saveStatus, setSaveStatus] = React.useState<SaveStatus>("saved");
  const [secondsLeft, setSecondsLeft] = React.useState<number | null>(null);
  const [extraMinutes, setExtraMinutes] = React.useState(0);
  const [extraTimeNote, setExtraTimeNote] = React.useState<string | null>(null);
  const [extraTimeBannerVisible, setExtraTimeBannerVisible] = React.useState(false);
  const [tabSwitchCount, setTabSwitchCount] = React.useState(0);
  const [fullscreenExitCount, setFullscreenExitCount] = React.useState(0);
  const [extensionOrAiAlertCount, setExtensionOrAiAlertCount] = React.useState(0);
  const [violationNotice, setViolationNotice] = React.useState<string | null>(null);
  const [autoSubmittedInfo, setAutoSubmittedInfo] = React.useState<AutoSubmitInfo | null>(null);
  const [resultsPublished, setResultsPublished] = React.useState<boolean | null>(null);
  const [showIntegrityWarning, setShowIntegrityWarning] = React.useState(false);
  const [isFullscreen, setIsFullscreen] = React.useState(false);
  const [exitedFullscreen, setExitedFullscreen] = React.useState(false);
  const [accessKeyInput, setAccessKeyInput] = React.useState("");
  const [unlocking, setUnlocking] = React.useState(false);
  const [submitOpen, setSubmitOpen] = React.useState(false);
  const [instructionsOpen, setInstructionsOpen] = React.useState(false);
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [fontSize, setFontSizeState] = React.useState<FontSize>("base");
  const [isOffline, setIsOffline] = React.useState(false);
  const [queuedCount, setQueuedCount] = React.useState(0);

  const responsesRef = React.useRef<Record<string, unknown>>({});
  const markedRef = React.useRef<Record<string, boolean>>({});
  const deadlineRef = React.useRef<number>(0);
  const clockOffsetRef = React.useRef<number>(0);
  const attemptIdRef = React.useRef<string>("");
  const examIdRef = React.useRef<string>(examId);
  const dataRef = React.useRef<TakeResponse | null>(null);
  const currentIndexRef = React.useRef<number>(0);
  const extraMinutesRef = React.useRef<number>(0);
  const pendingRef = React.useRef<Map<string, QueuedAnswer>>(new Map());
  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const backOnlineTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const backoffMsRef = React.useRef<number>(MIN_BACKOFF_MS);
  const hadOfflineQueueRef = React.useRef<boolean>(false);
  const tabSwitchCountRef = React.useRef<number>(0);
  const fullscreenExitCountRef = React.useRef<number>(0);
  const pendingTabSwitchRef = React.useRef<number>(0);
  const pendingFullscreenExitRef = React.useRef<number>(0);
  const pendingExtensionOrAiAlertRef = React.useRef<number>(0);
  const pendingEventsRef = React.useRef<ViolationEventPayload[]>([]);
  const lastSwitchRef = React.useRef<number>(0);
  const lastFocusAlertRef = React.useRef<number>(0);
  const violationFlushTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const violationInFlightRef = React.useRef<boolean>(false);
  const activeRef = React.useRef<boolean>(false);
  const mountedRef = React.useRef<boolean>(false);
  const wasFullscreenInThisPageRef = React.useRef<boolean>(false);
  const autoFullscreenAttemptedRef = React.useRef<boolean>(false);
  const suppressExitRef = React.useRef<boolean>(false);
  const autoSubmittedRef = React.useRef<boolean>(false);
  const submittingRef = React.useRef<boolean>(false);
  const inFlightRef = React.useRef<boolean>(false);
  const inFlightPromiseRef = React.useRef<Promise<void> | null>(null);
  const submitExamRef = React.useRef<(auto: boolean) => Promise<void>>(async () => {});
  const resyncRef = React.useRef<() => Promise<void>>(async () => {});
  const pollDeadlineRef = React.useRef<() => Promise<void>>(async () => {});
  const flushPendingSavesRef = React.useRef<
    (options?: { silent?: boolean; final?: boolean }) => Promise<void>
  >(async () => {});
  const flushViolationsRef = React.useRef<() => Promise<void>>(async () => {});

  examIdRef.current = examId;
  dataRef.current = data;
  currentIndexRef.current = currentIndex;

  function syncClock(deadlineIso: string, serverNowIso: string): number {
    const deadlineMs = new Date(deadlineIso).getTime();
    const serverNowMs = new Date(serverNowIso).getTime();
    if (Number.isFinite(deadlineMs) && deadlineMs > 0) deadlineRef.current = deadlineMs;
    if (Number.isFinite(serverNowMs)) clockOffsetRef.current = serverNowMs - Date.now();
    const remaining = Math.max(0, Math.ceil((deadlineRef.current - (Date.now() + clockOffsetRef.current)) / 1000));
    setSecondsLeft(remaining);
    return remaining;
  }

  const exitFullscreenSafe = React.useCallback(() => {
    suppressExitRef.current = true;
    wasFullscreenInThisPageRef.current = false;
    setIsFullscreen(false);
    if (typeof document !== "undefined" && document.fullscreenElement && document.exitFullscreen) {
      try {
        void document.exitFullscreen().catch(() => {
          // Browsers may reject exitFullscreen outside a user gesture.
        });
      } catch {
        // Ignore exitFullscreen errors.
      }
    }
  }, []);

  function scheduleViolationFlush(): void {
    if (violationFlushTimerRef.current) clearTimeout(violationFlushTimerRef.current);
    violationFlushTimerRef.current = setTimeout(() => {
      void flushViolations();
    }, VIOLATION_FLUSH_DELAY_MS);
  }

  async function checkResultsPublished(): Promise<void> {
    try {
      const exams = await apiFetch<Array<{ id: string; resultsPublished: boolean }>>("/api/exams", {
        silent: true,
      });
      setResultsPublished(Boolean(exams.find((e) => e.id === examIdRef.current)?.resultsPublished));
    } catch {
      // If the lookup fails, still allow opening the results page (it handles unpublished results).
      setResultsPublished(true);
    }
  }

  function handleViolationAutoSubmit(info: AutoSubmitInfo): void {
    if (autoSubmittedRef.current) return;
    autoSubmittedRef.current = true;
    submittingRef.current = true;
    activeRef.current = false;
    if (violationFlushTimerRef.current) clearTimeout(violationFlushTimerRef.current);
    pendingRef.current.clear();
    setQueuedCount(0);
    const attemptId = attemptIdRef.current;
    if (attemptId) {
      try {
        localStorage.removeItem(draftKey(attemptId));
        localStorage.removeItem(queueKey(attemptId));
      } catch {
        // Ignore storage removal errors.
      }
    }
    exitFullscreenSafe();
    tabSwitchCountRef.current = info.tabSwitchCount;
    fullscreenExitCountRef.current = info.fullscreenExitCount;
    setTabSwitchCount(info.tabSwitchCount);
    setFullscreenExitCount(info.fullscreenExitCount);
    setExtensionOrAiAlertCount(info.extensionOrAiAlertCount ?? 0);
    setAutoSubmittedInfo(info);
    setViolationNotice(null);
    setSubmitOpen(false);
    setShortcutsOpen(false);
    setInstructionsOpen(false);
    void checkResultsPublished();
  }

  function recordViolationNotice(message: string): void {
    const total = tabSwitchCountRef.current + fullscreenExitCountRef.current + pendingExtensionOrAiAlertRef.current;
    setViolationNotice(`${message} (${total} violation${total === 1 ? "" : "s"} recorded so far.)`);
    setShowIntegrityWarning(true);
    scheduleViolationFlush();
  }

  function queueViolationEvent(type: string, reason: string): void {
    pendingEventsRef.current.push({ type, reason, timestamp: new Date().toISOString() });
    if (pendingEventsRef.current.length > 100) pendingEventsRef.current = pendingEventsRef.current.slice(-100);
  }

  function recordTabSwitch(): void {
    if (!activeRef.current || autoSubmittedRef.current || submittingRef.current) return;
    const now = Date.now();
    if (now - lastSwitchRef.current < SWITCH_COOLDOWN_MS) return;
    lastSwitchRef.current = now;
    pendingTabSwitchRef.current += 1;
    tabSwitchCountRef.current += 1;
    setTabSwitchCount(tabSwitchCountRef.current);
    queueViolationEvent("TAB_SWITCH", "Leaving the exam window (visibilitychange) is recorded.");
    recordViolationNotice("Leaving the exam window is recorded.");
    toast.warning("Leaving the exam window is recorded and reported to your instructor.");
  }

  function recordFullscreenExit(): void {
    if (!activeRef.current || autoSubmittedRef.current || submittingRef.current) return;
    //Suppress an immediate blur right after leaving fullscreen from double-counting.
    lastSwitchRef.current = Date.now();
    lastFocusAlertRef.current = Date.now();
    pendingFullscreenExitRef.current += 1;
    fullscreenExitCountRef.current += 1;
    setFullscreenExitCount(fullscreenExitCountRef.current);
    setExitedFullscreen(true);
    queueViolationEvent("FULLSCREEN_EXIT", "Exiting full-screen mode (fullscreenchange) is recorded.");
    recordViolationNotice("Exiting full-screen mode is recorded.");
    toast.warning("Exiting full screen is recorded and reported to your instructor.");
  }

  function recordFocusOrCopyViolation(type: string, reason: string): void {
    if (!activeRef.current || autoSubmittedRef.current || submittingRef.current) return;
    const now = Date.now();
    if (now - lastFocusAlertRef.current < SWITCH_COOLDOWN_MS) return;
    lastFocusAlertRef.current = now;
    pendingExtensionOrAiAlertRef.current += 1;
    queueViolationEvent(type, reason);
    recordViolationNotice(reason);
    toast.warning(`${reason} Reported to your instructor.`);
  }

  async function flushViolations(): Promise<void> {
    const attemptId = attemptIdRef.current;
    if (!attemptId || autoSubmittedRef.current || submittingRef.current) return;
    if (violationInFlightRef.current) {
      scheduleViolationFlush();
      return;
    }
    const tabIncrement = Math.min(50, pendingTabSwitchRef.current);
    const fsIncrement = Math.min(50, pendingFullscreenExitRef.current);
    const alertIncrement = Math.min(50, pendingExtensionOrAiAlertRef.current);
    const events = pendingEventsRef.current.slice(0, 100);
    if (tabIncrement === 0 && fsIncrement === 0 && alertIncrement === 0) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      scheduleViolationFlush();
      return;
    }

    pendingTabSwitchRef.current -= tabIncrement;
    pendingFullscreenExitRef.current -= fsIncrement;
    pendingExtensionOrAiAlertRef.current -= alertIncrement;
    pendingEventsRef.current = pendingEventsRef.current.slice(events.length);
    violationInFlightRef.current = true;
    try {
      const res = await apiFetch<ViolationResponse>(`/api/attempts/${attemptId}/violation`, {
        method: "POST",
        body: JSON.stringify({
          tabSwitchIncrement: tabIncrement,
          fullscreenExitIncrement: fsIncrement,
          extensionOrAiAlertIncrement: alertIncrement,
          events,
        }),
        silent: true,
      });
      tabSwitchCountRef.current = res.tabSwitchCount;
      fullscreenExitCountRef.current = res.fullscreenExitCount;
      setTabSwitchCount(res.tabSwitchCount);
      setFullscreenExitCount(res.fullscreenExitCount);
      setExtensionOrAiAlertCount(res.extensionOrAiAlertCount ?? 0);
      if (res.autoSubmitted) {
        handleViolationAutoSubmit({
          tabSwitchCount: res.tabSwitchCount,
          fullscreenExitCount: res.fullscreenExitCount,
          extensionOrAiAlertCount: res.extensionOrAiAlertCount,
          totalViolations: res.totalViolations,
          maxViolations: res.maxViolations,
          violationReason: res.violationReason ?? null,
        });
      } else {
        const autoSubmitEnabled = dataRef.current?.exam.autoSubmitOnViolation ?? true;
        setViolationNotice(
          autoSubmitEnabled
            ? `Violation recorded: ${res.totalViolations} / ${res.maxViolations} allowed. Exceeding the limit will auto-submit your exam.`
            : `Violation recorded: ${res.totalViolations} (logged for your instructor; auto-submit is disabled for this exam).`
        );
      }
    } catch {
      pendingTabSwitchRef.current += tabIncrement;
      pendingFullscreenExitRef.current += fsIncrement;
      pendingExtensionOrAiAlertRef.current += alertIncrement;
      pendingEventsRef.current = [...events, ...pendingEventsRef.current].slice(-100);
      scheduleViolationFlush();
    } finally {
      violationInFlightRef.current = false;
    }
  }

  flushViolationsRef.current = flushViolations;

  function setFontSize(size: FontSize): void {
    setFontSizeState(size);
    try {
      localStorage.setItem(FONT_STORAGE_KEY, size);
    } catch {
      // Ignore storage failures.
    }
  }

  const persistQueue = React.useCallback(() => {
    const attemptId = attemptIdRef.current;
    if (!attemptId) return;
    writeQueue(attemptId, pendingRef.current);
    setQueuedCount(pendingRef.current.size);
  }, []);

  const queueSave = React.useCallback(
    (questionId: string, responseData: unknown, markedForReview: boolean) => {
      pendingRef.current.set(questionId, {
        payload: { questionId, responseData, markedForReview },
        updatedAt: Date.now(),
      });
      persistQueue();
      const offline = typeof navigator !== "undefined" && !navigator.onLine;
      if (offline) hadOfflineQueueRef.current = true;
      setSaveStatus(offline ? "offline" : "saving");
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        void flushPendingSavesRef.current();
      }, AUTOSAVE_DELAY_MS);
    },
    [persistQueue]
  );

  const updateResponse = React.useCallback(
    (questionId: string, value: unknown) => {
      const next = { ...responsesRef.current, [questionId]: value };
      responsesRef.current = next;
      setResponses(next);
      if (attemptIdRef.current) writeDraft(attemptIdRef.current, next, markedRef.current);
      queueSave(questionId, value, markedRef.current[questionId] ?? false);
    },
    [queueSave]
  );

  const updateMarked = React.useCallback(
    (questionId: string, value: boolean) => {
      const next = { ...markedRef.current, [questionId]: value };
      markedRef.current = next;
      setMarked(next);
      if (attemptIdRef.current) writeDraft(attemptIdRef.current, responsesRef.current, next);
      queueSave(questionId, responsesRef.current[questionId] ?? null, value);
    },
    [queueSave]
  );

  function scheduleRetry(): void {
    if (retryRef.current) clearTimeout(retryRef.current);
    const delay = backoffMsRef.current;
    backoffMsRef.current = Math.min(MAX_BACKOFF_MS, delay * 2);
    retryRef.current = setTimeout(() => {
      void flushPendingSavesRef.current({ silent: true });
    }, delay);
  }

  async function flushPendingSaves(options: { silent?: boolean; final?: boolean } = {}): Promise<void> {
    if (inFlightPromiseRef.current) {
      await inFlightPromiseRef.current;
    }
    if (inFlightRef.current) return;
    const attemptId = attemptIdRef.current;
    if (!attemptId) return;

    // Latest state per question, flushed in ascending update order.
    const batch: QueuedAnswer[] = Array.from(pendingRef.current.values()).sort((a, b) => a.updatedAt - b.updatedAt);
    if (batch.length === 0) return;

    const offline = typeof navigator !== "undefined" && !navigator.onLine;
    if (offline) {
      hadOfflineQueueRef.current = true;
      setSaveStatus("offline");
      return;
    }

    const task = (async () => {
      inFlightRef.current = true;
      setSaveStatus(pendingRef.current.size > 1 || hadOfflineQueueRef.current ? "syncing" : "saving");
      let failingIndex = 0;

      try {
        for (const entry of batch) {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), SAVE_TIMEOUT_MS);
          let res: SaveResponse;
          try {
            res = await apiFetch<SaveResponse>(`/api/attempts/${attemptId}/answer`, {
              method: "PATCH",
              body: JSON.stringify(entry.payload),
              silent: true,
              signal: controller.signal,
            });
          } finally {
            clearTimeout(timeout);
          }
          if (res.autoSubmitted) {
            handleViolationAutoSubmit({
              tabSwitchCount: res.tabSwitchCount ?? tabSwitchCountRef.current,
              fullscreenExitCount: res.fullscreenExitCount ?? fullscreenExitCountRef.current,
              totalViolations: res.totalViolations ?? 0,
              maxViolations: res.maxViolations ?? dataRef.current?.exam.maxViolations ?? 3,
              violationReason: res.violationReason ?? null,
            });
            return;
          }
          const remaining = syncClock(res.deadline, res.serverNow);
          // Only clear the queue entry if no newer edit for this question arrived mid-flight.
          const current = pendingRef.current.get(entry.payload.questionId);
          if (current && current.updatedAt === entry.updatedAt) {
            pendingRef.current.delete(entry.payload.questionId);
          }
          persistQueue();
          failingIndex += 1;
          if (remaining <= 0 && !options.final && !submittingRef.current) {
            void submitExamRef.current(true);
            return;
          }
        }
        backoffMsRef.current = MIN_BACKOFF_MS;
        if (pendingRef.current.size === 0) {
          if (hadOfflineQueueRef.current) {
            hadOfflineQueueRef.current = false;
            setSaveStatus("back-online");
            toast.success("Back online — all answers synced.");
            if (backOnlineTimerRef.current) clearTimeout(backOnlineTimerRef.current);
            backOnlineTimerRef.current = setTimeout(() => {
              setSaveStatus((status) => (status === "back-online" ? "saved" : status));
            }, 2_500);
          } else {
            setSaveStatus("saved");
          }
        } else {
          setSaveStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "syncing");
          scheduleRetry();
        }
      } catch (err) {
        // Re-queue the failed entry and everything after it; earlier entries were saved.
        for (const entry of batch.slice(failingIndex)) {
          const existing = pendingRef.current.get(entry.payload.questionId);
          if (!existing || existing.updatedAt <= entry.updatedAt) {
            pendingRef.current.set(entry.payload.questionId, entry);
          }
        }
        persistQueue();
        if (err instanceof ApiClientError && err.status === 409) {
          if (!options.final) void submitExamRef.current(true);
          return;
        }
        const stillOffline = typeof navigator !== "undefined" && !navigator.onLine;
        if (stillOffline) hadOfflineQueueRef.current = true;
        setSaveStatus(stillOffline ? "offline" : "syncing");
        if (!options.silent && failingIndex === 0) {
          toast.error("Could not save your answers. They are saved locally and will retry automatically.");
        }
        scheduleRetry();
      } finally {
        inFlightRef.current = false;
        inFlightPromiseRef.current = null;
      }
    })();
    inFlightPromiseRef.current = task;
    await task;
  }

  flushPendingSavesRef.current = flushPendingSaves;

  async function retrySyncNow(): Promise<void> {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      toast.warning("You're still offline. Your answers remain saved locally on this device.");
      return;
    }
    backoffMsRef.current = MIN_BACKOFF_MS;
    await flushPendingSavesRef.current({ silent: false });
    void pollDeadlineRef.current();
  }

  async function submitExam(auto: boolean): Promise<void> {
    if (submittingRef.current || autoSubmittedRef.current) return;
    const attemptId = attemptIdRef.current;
    if (!attemptId) return;

    // Submit guard: attempt one immediate flush before submitting.
    if (pendingRef.current.size > 0) {
      backoffMsRef.current = MIN_BACKOFF_MS;
      await flushPendingSavesRef.current({ silent: true, final: true });
      if (pendingRef.current.size > 0 && !auto) {
        setSubmitOpen(false);
        toast.error(
          "Some answers could not sync to the server. They are safely saved on this device — check your connection and use Retry Sync before submitting."
        );
        submittingRef.current = false;
        setSubmitting(false);
        return;
      }
    }

    submittingRef.current = true;
    setSubmitting(true);
    setSubmitOpen(false);

    try {
      await flushPendingSavesRef.current({ silent: true, final: true });
    } catch {
      // Proceed to submit even if a final answer save could not be confirmed.
    }

    try {
      const result = await apiFetch<AttemptResponse>(`/api/attempts/${attemptId}/submit`, {
        method: "POST",
        silent: true,
      });
      try {
        localStorage.removeItem(draftKey(attemptId));
        localStorage.removeItem(queueKey(attemptId));
      } catch {
        // Ignore storage removal errors.
      }
      pendingRef.current.clear();
      setQueuedCount(0);
      toast.success(auto ? "Time expired — your exam was submitted automatically." : "Exam submitted successfully.");
      exitFullscreenSafe();
      router.replace(`/student/results/${result.id}`);
      router.refresh();
    } catch (err) {
      exitFullscreenSafe();
      if (err instanceof ApiClientError && err.status === 409) {
        try {
          localStorage.removeItem(draftKey(attemptId));
          localStorage.removeItem(queueKey(attemptId));
        } catch {
          // Ignore storage removal errors.
        }
        toast.success("Your exam has already been submitted.");
        router.replace(`/student/results/${attemptId}`);
        router.refresh();
        return;
      }
      toast.error(err instanceof Error ? err.message : "Could not submit your exam");
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function pollDeadline(): Promise<void> {
    const currentExamId = examIdRef.current;
    if (!currentExamId || submittingRef.current) return;
    try {
      const fresh = await apiFetch<DeadlineResponse>(
        `/api/exams/${currentExamId}/attempts/deadline`,
        { silent: true }
      );
      const remaining = syncClock(fresh.deadline, fresh.serverNow);
      setExtraTimeNote(fresh.extraTimeNote);
      if (fresh.extraMinutes > extraMinutesRef.current) {
        extraMinutesRef.current = fresh.extraMinutes;
        setExtraMinutes(fresh.extraMinutes);
        setExtraTimeBannerVisible(true);
        toast.success(`Extra time granted: +${fresh.extraMinutes} min. Your countdown has been extended.`);
        void flushPendingSavesRef.current({ silent: true });
      }
      if (remaining <= 0) {
        void submitExamRef.current(true);
      }
    } catch {
      // Transient offline failures are retried on the next poll or visibility regain.
    }
  }

  async function resync(): Promise<void> {
    const currentExamId = examIdRef.current;
    if (!currentExamId || submittingRef.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    const query = attemptIdRef.current ? `?attemptId=${encodeURIComponent(attemptIdRef.current)}` : "";
    try {
      const fresh = await apiFetch<TakeResponse>(`/api/exams/${currentExamId}/take${query}`, { silent: true });
      const remaining = syncClock(fresh.deadline, fresh.serverNow);
      tabSwitchCountRef.current = Math.max(tabSwitchCountRef.current, fresh.attempt.tabSwitchCount);
      fullscreenExitCountRef.current = Math.max(fullscreenExitCountRef.current, fresh.attempt.fullscreenExitCount);
      setTabSwitchCount(tabSwitchCountRef.current);
      setFullscreenExitCount(fullscreenExitCountRef.current);
      if (fresh.attempt.extensionOrAiAlertCount != null) setExtensionOrAiAlertCount(fresh.attempt.extensionOrAiAlertCount);
      if (fresh.attempt.status !== "IN_PROGRESS" || remaining <= 0) {
        void submitExamRef.current(true);
      }
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 409 || err.status === 404)) {
        void submitExamRef.current(true);
      }
    }
  }

  submitExamRef.current = submitExam;
  resyncRef.current = resync;
  pollDeadlineRef.current = pollDeadline;

  async function loadExamSession(providedKey?: string) {
    setLoading(true);
    setLoadError(null);
    setLoadErrorStatus(null);
    try {
      const attempt = await apiFetch<AttemptResponse>(`/api/exams/${examId}/attempts`, {
        method: "POST",
        body: JSON.stringify({ accessKey: providedKey?.trim() || null }),
        silent: true,
      });
      attemptIdRef.current = attempt.id;
      const take = await apiFetch<TakeResponse>(
        `/api/exams/${examId}/take?attemptId=${encodeURIComponent(attempt.id)}`,
        { silent: true }
      );

      const serverResponses: Record<string, unknown> = {};
      const serverMarked: Record<string, boolean> = {};
      for (const q of take.questions) {
        serverResponses[q.id] = q.responseData ?? null;
        serverMarked[q.id] = q.markedForReview ?? false;
      }

      const draft = readDraft(take.attempt.id);
      const mergedResponses = { ...serverResponses, ...(draft?.responses ?? {}) };
      const mergedMarked = { ...serverMarked, ...(draft?.marked ?? {}) };
      responsesRef.current = mergedResponses;
      markedRef.current = mergedMarked;
      setResponses(mergedResponses);
      setMarked(mergedMarked);
      tabSwitchCountRef.current = take.attempt.tabSwitchCount;
      fullscreenExitCountRef.current = take.attempt.fullscreenExitCount;
      setTabSwitchCount(take.attempt.tabSwitchCount);
      setFullscreenExitCount(take.attempt.fullscreenExitCount);
      setExtensionOrAiAlertCount(take.attempt.extensionOrAiAlertCount ?? 0);
      extraMinutesRef.current = take.attempt.extraMinutes;
      setExtraMinutes(take.attempt.extraMinutes);
      setExtraTimeNote(take.attempt.extraTimeNote);
      setData(take);

      // Restore any unsynced answers from a previous session before scheduling new saves.
      const savedQueue = readQueue(take.attempt.id);
      const validQuestionIds = new Set(take.questions.map((q) => q.id));
      pendingRef.current = new Map();
      for (const [questionId, entry] of savedQueue.entries()) {
        if (validQuestionIds.has(questionId)) pendingRef.current.set(questionId, entry);
      }
      if (draft) {
        for (const [questionId, value] of Object.entries(draft.responses)) {
          if (questionId in serverResponses && JSON.stringify(value) !== JSON.stringify(serverResponses[questionId])) {
            queueSave(questionId, value, mergedMarked[questionId] ?? false);
          }
        }
      }
      persistQueue();
      if (pendingRef.current.size > 0) {
        backoffMsRef.current = MIN_BACKOFF_MS;
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          hadOfflineQueueRef.current = true;
          setSaveStatus("offline");
        } else if (debounceRef.current) {
          clearTimeout(debounceRef.current);
        }
        debounceRef.current = setTimeout(() => {
          void flushPendingSavesRef.current({ silent: true });
        }, AUTOSAVE_DELAY_MS);
      }

      const remaining = syncClock(take.deadline, take.serverNow);
      if (remaining <= 0) {
        void submitExamRef.current(true);
      }
    } catch (err) {
      activeRef.current = false;
      exitFullscreenSafe();
      const status = err instanceof ApiClientError ? err.status : null;
      if (status === 409) {
        try {
          const exams = await apiFetch<
            Array<{ id: string; attempts: Array<{ id: string; status: string; submittedAt: string | null }> }>
          >("/api/exams", { silent: true });
          const finished = exams
            .find((e) => e.id === examId)
            ?.attempts.filter((a) => a.status !== "IN_PROGRESS")
            .sort((a, b) => (b.submittedAt ?? "").localeCompare(a.submittedAt ?? ""));
          if (finished?.[0]) attemptIdRef.current = finished[0].id;
        } catch {
          // Ignore lookup failures.
        }
      }
      setLoadErrorStatus(status);
      setLoadError(err instanceof Error ? err.message : "Could not start this exam");
    } finally {
      setLoading(false);
    }
  }

  async function enterFullscreen(silent = false) {
    // Only while the attempt is IN_PROGRESS may request fullscreen.
    if (dataRef.current?.attempt.status !== "IN_PROGRESS" || !activeRef.current) return;
    if (typeof document === "undefined" || !document.documentElement.requestFullscreen) return;
    if (document.fullscreenElement) {
      wasFullscreenInThisPageRef.current = true;
      setIsFullscreen(true);
      setExitedFullscreen(false);
      return;
    }
    try {
      await document.documentElement.requestFullscreen();
      wasFullscreenInThisPageRef.current = true;
      suppressExitRef.current = false;
      setIsFullscreen(true);
      setExitedFullscreen(false);
    } catch {
      if (!silent) {
        toast.warning("Your browser blocked full-screen mode. Please allow full screen for exam integrity.");
      }
    }
  }

  async function unlockWithKey(e: React.FormEvent) {
    e.preventDefault();
    if (!accessKeyInput.trim()) return;
    setUnlocking(true);
    await loadExamSession(accessKeyInput.trim());
    setUnlocking(false);
  }

  // Restore persisted font preference and detect initial connectivity.
  React.useEffect(() => {
    try {
      const stored = localStorage.getItem(FONT_STORAGE_KEY);
      if (stored === "sm" || stored === "base" || stored === "lg" || stored === "xl") {
        setFontSizeState(stored);
      }
    } catch {
      // Ignore storage failures.
    }
    setIsOffline(!navigator.onLine);
  }, []);

  // Start or resume the attempt, then load the exam state from the server.
  React.useEffect(() => {
    void loadExamSession();
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (retryRef.current) clearTimeout(retryRef.current);
      if (backOnlineTimerRef.current) clearTimeout(backOnlineTimerRef.current);
      if (violationFlushTimerRef.current) clearTimeout(violationFlushTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examId]);

  // Authoritative countdown: server deadline + serverNow clock offset.
  React.useEffect(() => {
    if (!data) return;
    const tick = () => {
      if (submittingRef.current) return;
      const remaining = Math.max(0, Math.ceil((deadlineRef.current - (Date.now() + clockOffsetRef.current)) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0) {
        void submitExamRef.current(true);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [data]);

  // Periodic server resync to guard against client clock tampering.
  React.useEffect(() => {
    if (!data) return;
    const id = setInterval(() => {
      void resyncRef.current();
    }, RESYNC_INTERVAL_MS);
    return () => clearInterval(id);
  }, [data]);

  // Live extra-time polling so granted minutes extend the countdown without a refresh.
  React.useEffect(() => {
    if (!data) return;
    const id = setInterval(() => {
      void pollDeadlineRef.current();
    }, DEADLINE_POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [data]);

  // Keyboard shortcuts (ignored while typing in form controls).
  React.useEffect(() => {
    if (!data) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (submitOpen || instructionsOpen) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;

      const key = e.key;
      if (key === "?") {
        e.preventDefault();
        setShortcutsOpen((open) => !open);
        return;
      }
      if (shortcutsOpen) return;
      if (key === "n" || key === "N" || key === "ArrowRight") {
        e.preventDefault();
        setCurrentIndex((i) => Math.min(data.questions.length - 1, i + 1));
        return;
      }
      if (key === "p" || key === "P" || key === "ArrowLeft") {
        e.preventDefault();
        setCurrentIndex((i) => Math.max(0, i - 1));
        return;
      }
      if (key === "m" || key === "M") {
        const q = data.questions[currentIndex];
        if (q) {
          e.preventDefault();
          updateMarked(q.id, !markedRef.current[q.id]);
        }
        return;
      }
      if (/^[1-9]$/.test(key)) {
        const q = data.questions[currentIndex];
        if (!q) return;
        const optionIndex = Number(key) - 1;
        if (q.type === "MCQ_SINGLE") {
          if (asStringArray(q.options)[optionIndex] !== undefined) {
            e.preventDefault();
            updateResponse(q.id, optionIndex);
          }
        } else if (q.type === "TRUE_FALSE" && optionIndex <= 1) {
          e.preventDefault();
          updateResponse(q.id, optionIndex === 0);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [data, currentIndex, shortcutsOpen, submitOpen, instructionsOpen, updateMarked, updateResponse]);

  // Mounted / route / status guard: integrity listeners are active ONLY while
  // mounted on /student/exams/[id]/take with an IN_PROGRESS attempt.
  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeRef.current = false;
    };
  }, []);

  React.useEffect(() => {
    activeRef.current = Boolean(
      mountedRef.current &&
      isTakeRoute &&
      data?.attempt.status === "IN_PROGRESS" &&
      !submitting &&
      !autoSubmittedInfo
    );
    return () => {
      activeRef.current = false;
    };
  }, [isTakeRoute, data?.attempt.status, submitting, autoSubmittedInfo]);

  // Automatically enter fullscreen when the attempt becomes active (works when user
  // activation carries over from the "Start / Resume Exam" click, or when already fullscreen).
  React.useEffect(() => {
    if (!activeRef.current || isFullscreen || document.fullscreenElement) return;
    if (autoFullscreenAttemptedRef.current) return;
    autoFullscreenAttemptedRef.current = true;
    void enterFullscreen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTakeRoute, data?.attempt.status, submitting, autoSubmittedInfo, isFullscreen]);

  // Browser gesture fallback: keep retrying on user interaction until fullscreen is active
  // (browsers block programmatic requestFullscreen without a user gesture).
  React.useEffect(() => {
    if (!isTakeRoute) return;
    const onGesture = () => {
      if (activeRef.current && !document.fullscreenElement) void enterFullscreen(true);
    };
    window.addEventListener("pointerdown", onGesture, true);
    window.addEventListener("keydown", onGesture, true);
    window.addEventListener("click", onGesture, true);
    return () => {
      window.removeEventListener("pointerdown", onGesture, true);
      window.removeEventListener("keydown", onGesture, true);
      window.removeEventListener("click", onGesture, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTakeRoute]);

  // Tab-switch / fullscreen-exit integrity tracking and connectivity handlers.
  React.useEffect(() => {
    if (!isTakeRoute) {
      activeRef.current = false;
      exitFullscreenSafe();
      return;
    }
    const onVisibilityChange = () => {
      if (!activeRef.current) return;
      if (document.hidden) {
        recordTabSwitch();
        exitFullscreenSafe();
      } else {
        void pollDeadlineRef.current();
        void resyncRef.current();
        void flushViolationsRef.current();
        if (pendingRef.current.size > 0) void flushPendingSavesRef.current({ silent: true });
      }
    };
    const onBlur = () => {
      if (!activeRef.current) return;
      if (!document.hidden) {
        recordFocusOrCopyViolation("WINDOW_BLUR", "Window focus lost (possible browser extension or AI overlay).");
      }
    };
    const onCopyBlock = () => {
      recordFocusOrCopyViolation("COPY", "Copy attempt detected during the exam.");
    };
    const onCutBlock = () => {
      recordFocusOrCopyViolation("CUT", "Cut attempt detected during the exam.");
    };
    const onPasteBlock = () => {
      recordFocusOrCopyViolation("PASTE", "Paste attempt detected during the exam.");
    };
    const onContextMenu = (event: MouseEvent) => {
      if (!activeRef.current) return;
      event.preventDefault();
      recordFocusOrCopyViolation("CONTEXT_MENU", "Right-click context menu opened during the exam.");
    };
    const onFocus = () => {
      if (!activeRef.current) return;
      void pollDeadlineRef.current();
      void resyncRef.current();
      void flushViolationsRef.current();
    };
    const onPageHide = () => {
      activeRef.current = false;
      exitFullscreenSafe();
    };
    const onOnline = () => {
      setIsOffline(false);
      backoffMsRef.current = MIN_BACKOFF_MS;
      if (pendingRef.current.size > 0) void flushPendingSavesRef.current({ silent: true });
      void flushViolationsRef.current();
      void pollDeadlineRef.current();
      void resyncRef.current();
    };
    const onOffline = () => {
      setIsOffline(true);
      if (pendingRef.current.size > 0) hadOfflineQueueRef.current = true;
      setSaveStatus("offline");
    };
    const onFullscreenChange = () => {
      const activeFs = Boolean(document.fullscreenElement);
      if (!activeRef.current) {
        if (activeFs) exitFullscreenSafe();
        else setIsFullscreen(false);
        return;
      }
      setIsFullscreen(activeFs);
      if (activeFs) {
        wasFullscreenInThisPageRef.current = true;
        suppressExitRef.current = false;
        setExitedFullscreen(false);
      } else if (wasFullscreenInThisPageRef.current && !suppressExitRef.current && !submittingRef.current) {
        wasFullscreenInThisPageRef.current = false;
        setExitedFullscreen(true);
        recordFullscreenExit();
      }
    };

    setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("copy", onCopyBlock);
    document.addEventListener("cut", onCutBlock);
    document.addEventListener("paste", onPasteBlock);
    document.addEventListener("contextmenu", onContextMenu);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      activeRef.current = false;
      if (violationFlushTimerRef.current) clearTimeout(violationFlushTimerRef.current);
      exitFullscreenSafe();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("copy", onCopyBlock);
      document.removeEventListener("cut", onCutBlock);
      document.removeEventListener("paste", onPasteBlock);
      document.removeEventListener("contextmenu", onContextMenu);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTakeRoute, exitFullscreenSafe]);

  if (loading) return <TakeSkeleton />;

  if (loadError || !data) {
    const needsKey = loadErrorStatus === 403 && (loadError ?? "").toLowerCase().includes("access key");
    return (
      <div className="space-y-4">
        <Card className="mx-auto max-w-lg p-6 text-center shadow-lg">
          <div className={cn("mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full", needsKey ? "bg-blue-50 text-blue-600" : "bg-amber-50 text-amber-600")}>
            {needsKey ? <KeyRound className="h-6 w-6" /> : <ShieldAlert className="h-6 w-6" />}
          </div>
          <h1 className="text-lg font-semibold text-slate-900">
            {needsKey ? "Access Key Required" : "Unable to open this exam"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">{loadError ?? "Exam unavailable."}</p>
          {needsKey && (
            <form onSubmit={unlockWithKey} className="mt-5 space-y-3 text-left">
              <div className="space-y-1.5">
                <Label htmlFor="take-access-key">Exam Access Key</Label>
                <Input
                  id="take-access-key"
                  value={accessKeyInput}
                  onChange={(e) => setAccessKeyInput(e.target.value.toUpperCase())}
                  placeholder="Enter key provided by faculty"
                  className="font-mono text-center text-sm font-semibold uppercase tracking-widest"
                  required
                />
              </div>
              <Button type="submit" className="w-full" disabled={unlocking}>
                {unlocking ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                Unlock Exam
              </Button>
            </form>
          )}
          <div className="mt-5 flex justify-center gap-2">
            <Link href="/student/dashboard">
              <Button variant="outline">
                <ArrowLeft className="h-4 w-4" /> Back to Dashboard
              </Button>
            </Link>
            {loadErrorStatus === 409 && attemptIdRef.current && (
              <Link href={`/student/results/${attemptIdRef.current}`}>
                <Button>View Result</Button>
              </Link>
            )}
          </div>
        </Card>
      </div>
    );
  }

  if (autoSubmittedInfo) {
    const attemptId = data.attempt.id;
    return (
      <div className="mx-auto max-w-2xl py-6">
        <Card className="border-rose-300 p-6 shadow-lg sm:p-8">
          <div className="flex flex-col items-center text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-rose-100 text-rose-600">
              <ShieldAlert className="h-7 w-7" />
            </div>
            <Badge variant="danger">Exam integrity limit reached</Badge>
            <h1 className="mt-3 text-xl font-semibold text-slate-900 sm:text-2xl">
              Exam Auto-Submitted Due to Violation Limit
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {data.exam.title} · Attempt #{data.attempt.attemptNumber} was submitted automatically because the
              permitted violation limit was reached. Your saved answers were submitted as they stood.
            </p>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <AutoSubmitStat label="Tab switches" value={autoSubmittedInfo.tabSwitchCount} />
            <AutoSubmitStat label="Fullscreen exits" value={autoSubmittedInfo.fullscreenExitCount} />
            <AutoSubmitStat label="Total violations" value={autoSubmittedInfo.totalViolations} />
            <AutoSubmitStat label="Max violations" value={autoSubmittedInfo.maxViolations} />
          </div>

          {autoSubmittedInfo.violationReason && (
            <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{autoSubmittedInfo.violationReason}</p>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {resultsPublished === true ? (
              <Link href={`/student/results/${attemptId}`}>
                <Button>
                  <Award className="h-4 w-4" /> View Results
                </Button>
              </Link>
            ) : resultsPublished === false ? (
              <p className="text-sm text-muted-foreground">
                Results are not published yet — you can view them once your instructor releases them.
              </p>
            ) : null}
            <Link href="/student/dashboard">
              <Button variant="outline">
                <ArrowLeft className="h-4 w-4" /> Back to Dashboard
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  const { exam, questions } = data;
  const question = questions[currentIndex];
  const fontClass = FONT_SIZE_CLASSES[fontSize];
  const answeredCount = questions.filter((q) => isAnswered(q.type, responses[q.id])).length;
  const unansweredCount = questions.length - answeredCount;
  const markedCount = questions.filter((q) => marked[q.id]).length;
  const isUrgent = secondsLeft !== null && secondsLeft <= 300;
  const showOfflineBanner = isOffline || queuedCount > 0;

  return (
    <div className="space-y-4 pb-8">
      {/* Distraction-free sticky header */}
      <div className="sticky top-0 z-20 -mx-4 border-b bg-white/95 px-4 py-3 shadow-sm backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{exam.subject}</Badge>
              <Badge variant="info">
                Attempt #{data.attempt.attemptNumber}
                {data.attempt.maxAttempts !== null ? ` of ${data.attempt.maxAttempts}` : ""}
              </Badge>
              {extraMinutes > 0 && <Badge variant="success">Extra time +{extraMinutes} min</Badge>}
              <span className="text-xs text-muted-foreground">{exam.totalMarks} marks · {formatDuration(exam.durationMinutes)}</span>
              {exam.negativeMarkingEnabled && <Badge variant="warning">Negative marking</Badge>}
              {exam.autoSubmitOnViolation && (
                <Badge
                  variant={tabSwitchCount + fullscreenExitCount + extensionOrAiAlertCount >= exam.maxViolations ? "danger" : "warning"}
                  className="gap-1"
                >
                  <AlertTriangle className="h-3 w-3" />
                  Violations: {tabSwitchCount + fullscreenExitCount + (extensionOrAiAlertCount ?? 0)} / {exam.maxViolations}
                </Badge>
              )}
            </div>
            <h1 className="mt-1 truncate text-base font-semibold text-slate-900 sm:text-lg">{exam.title}</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <SaveIndicator status={saveStatus} />
            <div
              className={cn(
                "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-lg font-bold tabular-nums",
                isUrgent ? "border-rose-200 bg-rose-50 text-rose-700" : "border-slate-200 bg-slate-50 text-slate-900"
              )}
              role="timer"
              aria-label={`Time remaining: ${formatCountdown(secondsLeft ?? 0)}`}
            >
              <Clock3 className={cn("h-4 w-4", isUrgent && "animate-pulse")} />
              {formatCountdown(secondsLeft ?? 0)}
            </div>
            <ThemeSwitcher compact />
            <FontSizeControls fontSize={fontSize} onChange={setFontSize} />
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShortcutsOpen((open) => !open)}
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
            >
              <Keyboard className="h-4 w-4" />
              <span className="hidden sm:inline">Shortcuts</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setInstructionsOpen(true)}
              aria-label="Exam instructions"
            >
              <BookOpen className="h-4 w-4" />
              <span className="hidden sm:inline">Instructions</span>
            </Button>
            {!isFullscreen && data.attempt.status === "IN_PROGRESS" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void enterFullscreen()}
                aria-label="Enter full screen"
                className="border-blue-300 text-blue-700 hover:bg-blue-50"
              >
                <Maximize2 className="h-4 w-4" />
                <span className="hidden sm:inline">Full Screen</span>
              </Button>
            )}
            <Button size="sm" onClick={() => setSubmitOpen(true)} disabled={submitting} aria-label="Submit exam">
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Submit
            </Button>
          </div>
        </div>
      </div>

      {/* Offline resilience banner — non-blocking, answers keep saving locally */}
      {showOfflineBanner && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
        >
          <div className="flex items-start gap-2.5">
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <p>
              {isOffline
                ? `You're offline — ${queuedCount} answer${queuedCount === 1 ? "" : "s"} saved locally. They will sync automatically when your connection returns.`
                : `${queuedCount} answer${queuedCount === 1 ? "" : "s"} saved locally and waiting to sync. We'll retry automatically.`}
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void retrySyncNow()}
            className="border-amber-400 text-amber-900 hover:bg-amber-100"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Retry Sync
          </Button>
        </div>
      )}

      {extraTimeBannerVisible && extraMinutes > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center gap-3 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900"
        >
          <Clock3 className="h-4 w-4 shrink-0 text-emerald-700" />
          <p className="flex-1">
            <strong>Extra time +{extraMinutes} min added.</strong>{" "}
            {extraTimeNote || "Your countdown has been extended."}
          </p>
          <button
            type="button"
            onClick={() => setExtraTimeBannerVisible(false)}
            aria-label="Dismiss extra time notice"
            className="rounded p-0.5 hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {(!isFullscreen || exitedFullscreen) && data.attempt.status === "IN_PROGRESS" && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900"
        >
          <div className="flex items-start gap-2.5">
            <Maximize2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
            <p>
              {exitedFullscreen ? (
                <><strong>Full-screen mode exited.</strong> Exiting full screen is recorded. Please return to full-screen mode.</>
              ) : (
                <><strong>Full-screen exam mode is required.</strong> It should activate automatically; if your browser blocked it, click anywhere on this page or press any key to enter full screen.</>
              )}
            </p>
          </div>
          <Button size="sm" onClick={() => void enterFullscreen()}>
            <Maximize2 className="h-3.5 w-3.5" /> {exitedFullscreen ? "Return to Full Screen" : "Enter Full Screen"}
          </Button>
        </div>
      )}

      {violationNotice && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="flex-1">
            <strong>Violation warning:</strong> {violationNotice}
          </p>
          <button
            type="button"
            onClick={() => setViolationNotice(null)}
            className="rounded p-0.5 hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Dismiss violation warning"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {showIntegrityWarning && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="flex-1">
            <strong>Integrity warning:</strong> {tabSwitchCount} tab switch
            {tabSwitchCount === 1 ? "" : "es"} and {fullscreenExitCount} fullscreen exit
            {fullscreenExitCount === 1 ? "" : "s"} detected so far.
          </p>
          <button
            type="button"
            onClick={() => setShowIntegrityWarning(false)}
            className="rounded p-0.5 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Dismiss warning"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="min-w-0 space-y-4">
          {question && (
            <Card className="p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="default">Question {currentIndex + 1} of {questions.length}</Badge>
                  <Badge variant="outline">{QUESTION_TYPE_LABELS[question.type as QuestionType] ?? question.type}</Badge>
                  <Badge variant="secondary">{question.marks} mark{question.marks === 1 ? "" : "s"}</Badge>
                  <DifficultyBadge difficulty={question.difficulty} />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={marked[question.id] ? "default" : "outline"}
                  aria-pressed={!!marked[question.id]}
                  aria-label={marked[question.id] ? "Remove mark for review" : "Mark for review"}
                  onClick={() => updateMarked(question.id, !marked[question.id])}
                  className={cn(marked[question.id] && "bg-amber-600 text-white hover:bg-amber-700")}
                >
                  <Bookmark className={cn("h-3.5 w-3.5", marked[question.id] && "fill-current")} />
                  {marked[question.id] ? "Marked for review" : "Mark for review"}
                </Button>
              </div>

              <div className={cn("py-6", fontClass)}>
                {question.type === "FILL_BLANK" ? (
                  <FillBlankPrompt
                    question={question}
                    value={responses[question.id]}
                    fontClass={fontClass}
                    onChange={(v) => updateResponse(question.id, v)}
                  />
                ) : (
                  <p className="whitespace-pre-wrap font-medium leading-relaxed text-slate-900">{question.prompt}</p>
                )}

                {question.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={question.imageUrl}
                    alt={`Question ${currentIndex + 1} diagram`}
                    className="mt-4 max-h-80 rounded-md border bg-white object-contain"
                  />
                )}

                {question.type !== "FILL_BLANK" && (
                  <div className="mt-6">
                    <QuestionInput
                      question={question}
                      value={responses[question.id]}
                      fontClass={fontClass}
                      onChange={(v) => updateResponse(question.id, v)}
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 border-t pt-4">
                <Button
                  type="button"
                  variant="outline"
                  disabled={currentIndex === 0}
                  onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                  aria-label="Previous question"
                >
                  <ArrowLeft className="h-4 w-4" /> Previous
                </Button>
                {currentIndex < questions.length - 1 ? (
                  <Button
                    type="button"
                    onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                    aria-label="Next question"
                  >
                    Next <ArrowRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button type="button" onClick={() => setSubmitOpen(true)} disabled={submitting} aria-label="Review and submit exam">
                    <Send className="h-4 w-4" /> Review &amp; Submit
                  </Button>
                )}
              </div>
            </Card>
          )}
        </div>

        {/* Question palette */}
        <aside className="lg:sticky lg:top-28 lg:self-start" aria-label="Question palette">
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Question Palette</h2>
              <Badge variant="secondary">{answeredCount}/{questions.length}</Badge>
            </div>
            <div className="mt-3 grid grid-cols-6 gap-2 sm:grid-cols-8 lg:grid-cols-5">
              {questions.map((q, i) => {
                const isCurrent = i === currentIndex;
                const isMarked = !!marked[q.id];
                const hasAnswer = isAnswered(q.type, responses[q.id]);
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIndex(i)}
                    aria-label={`Question ${i + 1}${hasAnswer ? ", answered" : ", unanswered"}${isMarked ? ", marked for review" : ""}`}
                    aria-current={isCurrent ? "step" : undefined}
                    className={cn(
                      "relative flex h-9 items-center justify-center rounded-md border text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isCurrent
                        ? "border-blue-700 bg-blue-600 text-white ring-2 ring-blue-200"
                        : isMarked
                        ? "border-amber-300 bg-amber-100 text-amber-900 hover:bg-amber-200"
                        : hasAnswer
                        ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                    )}
                  >
                    {i + 1}
                    {isMarked && (
                      <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-500 ring-1 ring-white" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 space-y-1.5 border-t pt-3 text-xs text-muted-foreground">
              <Legend color="bg-blue-600" label="Current" />
              <Legend color="bg-emerald-100 border border-emerald-300" label="Answered" />
              <Legend color="bg-white border border-slate-200" label="Unanswered" />
              <Legend color="bg-amber-100 border border-amber-300" label="Marked for review" />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mt-3 w-full"
              onClick={() => setShortcutsOpen((open) => !open)}
              aria-label="Show keyboard shortcuts"
            >
              <Keyboard className="h-3.5 w-3.5" /> Keyboard shortcuts (?)
            </Button>
          </Card>

          <Card className="mt-3 p-4 text-xs text-muted-foreground">
            <p className="flex items-center gap-1.5 font-medium text-slate-800"><Info className="h-3.5 w-3.5" /> Exam integrity</p>
            <p className="mt-1">
              Answers are saved automatically, including offline. Tab switches ({tabSwitchCount}) and fullscreen exits ({fullscreenExitCount}) are logged.
            </p>
          </Card>
        </aside>
      </div>

      {/* Keyboard shortcuts legend */}
      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Keyboard Shortcuts</DialogTitle>
            <DialogDescription>
              Shortcuts work when you are not typing in an answer field. Press ? anytime to toggle this guide.
            </DialogDescription>
          </DialogHeader>
          <dl className="space-y-2 text-sm">
            <ShortcutRow keys="N / →" label="Next question" />
            <ShortcutRow keys="P / ←" label="Previous question" />
            <ShortcutRow keys="M" label="Toggle Mark for Review on current question" />
            <ShortcutRow keys="1 – 9" label="Select option (single choice / True = 1, False = 2)" />
            <ShortcutRow keys="?" label="Show or hide this shortcuts guide" />
          </dl>
          <DialogFooter>
            <Button onClick={() => setShortcutsOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Instructions dialog */}
      <Dialog open={instructionsOpen} onOpenChange={setInstructionsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Exam Instructions</DialogTitle>
            <DialogDescription>{exam.title} · {exam.subject}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm text-slate-700">
            {exam.description && <p className="whitespace-pre-wrap">{exam.description}</p>}
            <div className="rounded-md bg-secondary/60 p-3 text-xs">
              <p><strong>Duration:</strong> {formatDuration(exam.durationMinutes)} · <strong>Total marks:</strong> {exam.totalMarks} · <strong>Pass marks:</strong> {exam.passMarks}</p>
              <p className="mt-1"><strong>Negative marking:</strong> {exam.negativeMarkingEnabled ? "Enabled" : "Not applied"}</p>
              <p className="mt-1"><strong>Questions:</strong> {questions.length}</p>
            </div>
            {exam.instructions ? (
              <p className="whitespace-pre-wrap">{exam.instructions}</p>
            ) : (
              <p className="text-muted-foreground">Answer all questions before submitting. You can mark questions for review and revisit them using the palette.</p>
            )}
          </div>
          <DialogFooter>
            <Button onClick={() => setInstructionsOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Submission confirmation dialog */}
      <Dialog open={submitOpen} onOpenChange={setSubmitOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit your exam?</DialogTitle>
            <DialogDescription>
              Once submitted, you will not be able to change your answers. Please review your progress below.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-3 gap-3 text-center">
            <SummaryTile label="Answered" value={answeredCount} tone="success" />
            <SummaryTile label="Unanswered" value={unansweredCount} tone={unansweredCount > 0 ? "warning" : "default"} />
            <SummaryTile label="Marked for review" value={markedCount} tone="warning" />
          </div>
          {queuedCount > 0 && (
            <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              {queuedCount} answer{queuedCount === 1 ? "" : "s"} still waiting to sync. We will try to sync them before submitting; if sync fails, your answers stay saved locally.
            </p>
          )}
          {unansweredCount > 0 && (
            <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              You still have {unansweredCount} unanswered question{unansweredCount === 1 ? "" : "s"}. You can go back and finish them before submitting.
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setSubmitOpen(false)} disabled={submitting}>Keep working</Button>
            <Button onClick={() => void submitExam(false)} disabled={submitting}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Confirm Submit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FontSizeControls({ fontSize, onChange }: { fontSize: FontSize; onChange: (size: FontSize) => void }) {
  const index = FONT_SIZES.indexOf(fontSize);
  const buttonClass =
    "inline-flex min-w-[2rem] items-center justify-center rounded px-1.5 py-1 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40";

  return (
    <div
      role="group"
      aria-label="Question font size"
      className="inline-flex items-center rounded-md border bg-white p-0.5 shadow-sm dark:bg-slate-800 high-contrast:bg-black"
    >
      <button
        type="button"
        className={cn(buttonClass, "text-muted-foreground hover:bg-secondary")}
        aria-label="Decrease font size"
        title="Decrease font size"
        disabled={index <= 0}
        onClick={() => onChange(FONT_SIZES[Math.max(0, index - 1)])}
      >
        A-
      </button>
      <button
        type="button"
        className={cn(buttonClass, index === 1 ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary")}
        aria-label="Reset font size to medium"
        aria-pressed={fontSize === "base"}
        title="Default font size"
        onClick={() => onChange("base")}
      >
        A
      </button>
      <button
        type="button"
        className={cn(buttonClass, "text-muted-foreground hover:bg-secondary")}
        aria-label="Increase font size"
        title="Increase font size"
        disabled={index >= FONT_SIZES.length - 1}
        onClick={() => onChange(FONT_SIZES[Math.min(FONT_SIZES.length - 1, index + 1)])}
      >
        A+
      </button>
    </div>
  );
}

function ShortcutRow({ keys, label }: { keys: string; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="shrink-0 rounded border bg-secondary/60 px-2 py-0.5 font-mono text-xs font-semibold">{keys}</dd>
    </div>
  );
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  if (status === "saving") {
    return (
      <span className="flex items-center gap-1.5 text-xs text-blue-700" role="status">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…
      </span>
    );
  }
  if (status === "syncing") {
    return (
      <span className="flex items-center gap-1.5 text-xs text-blue-700" role="status">
        <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Syncing…
      </span>
    );
  }
  if (status === "offline") {
    return (
      <span className="flex items-center gap-1.5 text-xs font-medium text-rose-700" role="status">
        <WifiOff className="h-3.5 w-3.5" /> Offline — will retry
      </span>
    );
  }
  if (status === "back-online") {
    return (
      <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-700" role="status">
        <CheckCircle2 className="h-3.5 w-3.5" /> Back online — all answers synced.
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1.5 text-xs text-emerald-700" role="status">
      <Check className="h-3.5 w-3.5" /> Saved
    </span>
  );
}

function DifficultyBadge({ difficulty }: { difficulty: string }) {
  const variant = difficulty === "HARD" ? "danger" : difficulty === "EASY" ? "success" : "warning";
  return <Badge variant={variant}>{difficulty}</Badge>;
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className={cn("h-3 w-3 rounded-sm", color)} />
      <span>{label}</span>
    </div>
  );
}

function SummaryTile({ label, value, tone }: { label: string; value: number; tone: "default" | "success" | "warning" }) {
  const color = tone === "success" ? "text-emerald-700" : tone === "warning" ? "text-amber-700" : "text-slate-900";
  return (
    <div className="rounded-lg border bg-secondary/40 p-3">
      <p className={cn("text-2xl font-bold", color)}>{value}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function AutoSubmitStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-rose-200 bg-rose-50/60 p-3 text-center">
      <p className="text-2xl font-bold text-rose-800">{value}</p>
      <p className="mt-0.5 text-xs text-rose-900">{label}</p>
    </div>
  );
}

function FillBlankPrompt({
  question,
  value,
  fontClass,
  onChange,
}: {
  question: TakeQuestion;
  value: unknown;
  fontClass: string;
  onChange: (value: string[]) => void;
}) {
  const values = asStringArray(value);
  const segments = question.prompt.split(/(\{\{\s*blank\s*\}\})/gi);
  const placeholders = segments.filter((s) => /\{\{\s*blank\s*\}\}/i.test(s)).length;
  const count = Math.max(placeholders, blankCount(question.prompt), 1);

  function setAt(index: number, text: string): void {
    const next = Array.from({ length: count }, (_, i) => values[i] ?? "");
    next[index] = text;
    onChange(next);
  }

  if (placeholders === 0) {
    return (
      <div className="space-y-3">
        <p className={cn("whitespace-pre-wrap font-medium leading-relaxed text-slate-900", fontClass)}>{question.prompt}</p>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="space-y-1.5">
            <Label htmlFor={`blank-${question.id}-${i}`}>Blank {i + 1}</Label>
            <Input
              id={`blank-${question.id}-${i}`}
              value={values[i] ?? ""}
              onChange={(e) => setAt(i, e.target.value)}
              placeholder={`Enter answer for blank ${i + 1}`}
              className={fontClass}
            />
          </div>
        ))}
      </div>
    );
  }

  let blankIndex = -1;
  return (
    <div className={cn("font-medium leading-loose text-slate-900", fontClass)}>
      {segments.map((segment, i) => {
        if (/\{\{\s*blank\s*\}\}/i.test(segment)) {
          blankIndex += 1;
          const idx = blankIndex;
          return (
            <Input
              key={`blank-${i}`}
              value={values[idx] ?? ""}
              onChange={(e) => setAt(idx, e.target.value)}
              aria-label={`Blank ${idx + 1}`}
              placeholder={`Blank ${idx + 1}`}
              className={cn("mx-1 inline-flex h-9 w-40 align-baseline", fontClass)}
            />
          );
        }
        return <span key={`text-${i}`} className="whitespace-pre-wrap">{segment}</span>;
      })}
    </div>
  );
}

function QuestionInput({
  question,
  value,
  fontClass,
  onChange,
}: {
  question: TakeQuestion;
  value: unknown;
  fontClass: string;
  onChange: (value: unknown) => void;
}) {
  const options = asStringArray(question.options);

  switch (question.type) {
    case "MCQ_SINGLE": {
      const selected = asIndex(value);
      return (
        <div role="radiogroup" aria-label="Choose one answer" className={cn("space-y-2", fontClass)}>
          {options.map((option, i) => {
            const checked = selected === i;
            return (
              <label
                key={i}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 transition",
                  checked ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600" : "border-slate-200 hover:bg-secondary/60"
                )}
              >
                <input
                  type="radio"
                  name={`q-${question.id}`}
                  checked={checked}
                  onChange={() => onChange(i)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <span className="font-medium text-slate-800">{String.fromCharCode(65 + i)}.</span>
                <span className="flex-1 text-slate-900">{option}</span>
              </label>
            );
          })}
          {options.length === 0 && <p className="text-muted-foreground">No options available for this question.</p>}
        </div>
      );
    }

    case "MCQ_MULTI":
    case "MCQ_MULTIPLE": {
      const selected = new Set(asNumberArray(value));
      return (
        <div role="group" aria-label="Choose all correct answers" className={cn("space-y-2", fontClass)}>
          <p className="text-xs text-muted-foreground">Select all that apply.</p>
          {options.map((option, i) => {
            const checked = selected.has(i);
            return (
              <label
                key={i}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 transition",
                  checked ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600" : "border-slate-200 hover:bg-secondary/60"
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => {
                    const next = new Set(selected);
                    if (next.has(i)) next.delete(i);
                    else next.add(i);
                    onChange(Array.from(next).sort((a, b) => a - b));
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <span className="font-medium text-slate-800">{String.fromCharCode(65 + i)}.</span>
                <span className="flex-1 text-slate-900">{option}</span>
              </label>
            );
          })}
          {options.length === 0 && <p className="text-muted-foreground">No options available for this question.</p>}
        </div>
      );
    }

    case "TRUE_FALSE": {
      const selected = value === true || value === false ? value : null;
      return (
        <div role="group" aria-label="True or False" className="flex flex-wrap gap-3">
          {[true, false].map((choice) => {
            const active = selected === choice;
            return (
              <button
                key={String(choice)}
                type="button"
                aria-pressed={active}
                onClick={() => onChange(choice)}
                className={cn(
                  "flex min-w-[8rem] items-center justify-center gap-2 rounded-lg border px-6 py-3 font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  fontClass,
                  active
                    ? "border-blue-600 bg-blue-600 text-white shadow-sm"
                    : "border-slate-200 bg-white text-slate-800 hover:bg-secondary"
                )}
              >
                {active && <Check className="h-4 w-4" />}
                {choice ? "True" : "False"}
              </button>
            );
          })}
        </div>
      );
    }

    case "SHORT_ANSWER":
      return (
        <div className="max-w-xl space-y-1.5">
          <Label htmlFor={`answer-${question.id}`}>Your answer</Label>
          <Input
            id={`answer-${question.id}`}
            value={typeof value === "string" ? value : ""}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Type your answer…"
            className={fontClass}
          />
        </div>
      );

    case "DESCRIPTIVE":
      return (
        <div className="space-y-1.5">
          <Label htmlFor={`answer-${question.id}`}>Your response</Label>
          <Textarea
            id={`answer-${question.id}`}
            rows={8}
            value={typeof value === "string" ? value : ""}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Write your detailed response…"
            className={fontClass}
          />
        </div>
      );

    case "MATCHING": {
      const { left, right } = asMatchingOptions(question.options);
      const response = normalizeMatchingResponse(value, left.length);
      if (left.length === 0) {
        return <p className="text-muted-foreground">No matching items available.</p>;
      }
      return (
        <div className={cn("space-y-3", fontClass)}>
          <p className="text-xs text-muted-foreground">Match each item on the left with an option on the right.</p>
          {left.map((item, i) => (
            <div
              key={i}
              className="grid items-center gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_16rem]"
            >
              <span className="font-medium text-slate-900">{item}</span>
              <Select
                aria-label={`Match for ${item}`}
                value={response[i] >= 0 && right[response[i]] !== undefined ? String(response[i]) : ""}
                onChange={(e) => {
                  const next = [...response];
                  next[i] = e.target.value === "" ? -1 : Number(e.target.value);
                  onChange(next);
                }}
                className={fontClass}
              >
                <option value="">— Select a match —</option>
                {right.map((option, j) => (
                  <option key={j} value={j}>{option}</option>
                ))}
              </Select>
            </div>
          ))}
        </div>
      );
    }

    case "FILL_BLANK":
      return null;

    default:
      return <p className="text-muted-foreground">Unsupported question type.</p>;
  }
}

function TakeSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-20 w-full rounded-lg" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <Skeleton className="h-[28rem] w-full rounded-lg" />
        <Skeleton className="h-72 w-full rounded-lg" />
      </div>
    </div>
  );
}
