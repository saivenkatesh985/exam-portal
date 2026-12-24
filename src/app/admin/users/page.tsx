"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import {
  Search,
  UserPlus,
  Upload,
  KeyRound,
  Power,
  Trash2,
  FileSpreadsheet,
  Download,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Copy,
  X,
  Clock,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { downloadBlob } from "@/lib/utils";
import { PageHeader, DateText } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { EmptyState, Skeleton, Table } from "@/components/ui/misc";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  CSV_TEMPLATE,
  buildQuery,
  parseCsv,
  type ImportCsvRow,
  type ImportResult,
  type UserRow,
  type UsersResponse,
} from "@/app/admin/_shared";

const userSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
    email: z.string().trim().email("Enter a valid email address").toLowerCase(),
    password: z.string().max(128).optional(),
    role: z.enum(["ADMIN", "CO_ADMIN", "FACULTY", "STUDENT"]),
    adminAccessCode: z.string().max(128).optional(),
    accessCode: z.string().max(20).optional(),
    studentClass: z.string().max(80).optional(),
    year: z.string().max(40).optional(),
    semester: z.string().max(40).optional(),
    section: z.string().max(40).optional(),
    rollNo: z.string().max(60).optional(),
    mustChangePassword: z.boolean().optional(),
    classIds: z.array(z.string()),
  })
  .superRefine((values, ctx) => {
    if (values.password && values.password.length < 6) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["password"],
        message: "Password must be at least 6 characters",
      });
    }
  });

type UserFormValues = z.infer<typeof userSchema>;

const passwordSchema = z
  .object({
    password: z.string().min(6, "Password must be at least 6 characters").max(128),
    confirm: z.string(),
    adminAccessCode: z.string().max(128).optional(),
    accessCode: z.string().max(20).optional(),
  })
  .refine((values) => values.password === values.confirm, {
    path: ["confirm"],
    message: "Passwords do not match",
  });
type PasswordFormValues = z.infer<typeof passwordSchema>;

interface UserSaveResponse {
  id?: string;
  name?: string;
  email?: string;
  loginId?: string;
  rollNo?: string | null;
  employeeId?: string | null;
  studentClass?: string | null;
  branch?: string | null;
  section?: string | null;
  mustChangePassword?: boolean;
  passwordStatus?: "temporary_password_set" | "unchanged";
}

interface SaveConfirmation {
  name: string;
  email: string;
  loginId: string;
  identifier: string | null;
  identifierLabel: "Faculty ID" | "Roll No";
  branch: string | null;
  section: string | null;
  classSummary: string[];
  passwordStatus: "temporary_password_set" | "unchanged";
  tempPassword?: string;
}

interface CoAdminCodeRow {
  id: string;
  codeLast4: string;
  generatedBy: { id: string; name: string; email: string };
  issuedToCoAdmin: { id: string; name: string; email: string; rollNo?: string | null };
  targetUserId: string | null;
  expiresAt: string;
  usedAt: string | null;
  revokedAt: string | null;
  attemptsUsed: number;
  maxAttempts: number;
  createdAt: string;
  status: "ACTIVE" | "USED" | "EXPIRED" | "REVOKED";
}

interface IssuedCoAdminCode {
  id: string;
  code: string;
  codeLast4: string;
  expiresAt: string;
  issuedToCoAdminId: string;
  targetUserId: string | null;
  coAdminName?: string;
}

const roleVariant = (role: string): "default" | "info" | "secondary" => {
  if (role === "ADMIN") return "default";
  if (role === "FACULTY") return "info";
  return "secondary";
};

const codeStatusVariant = (status: CoAdminCodeRow["status"]): "success" | "secondary" | "warning" | "danger" => {
  if (status === "ACTIVE") return "success";
  if (status === "USED") return "secondary";
  if (status === "EXPIRED") return "warning";
  return "danger";
};

function userIdentifier(user: UserRow): string | null {
  return user.rollNo || user.employeeId || user.facultyId || null;
}

function userBranch(user: UserRow): string | null {
  return user.branch || user.studentClass || null;
}

function formatCountdown(milliseconds: number): string {
  if (milliseconds <= 0) return "Expired";
  const totalSeconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function isAccessCodeFailure(message: string): boolean {
  return /access code|temporary code|co-admins cannot change administrator passwords/i.test(message);
}

export default function AdminUsersPage() {
  const [users, setUsers] = React.useState<UserRow[]>([]);
  const [classes, setClasses] = React.useState<UsersResponse["classes"]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState("");
  const [classFilter, setClassFilter] = React.useState("");
  const [activeFilter, setActiveFilter] = React.useState("");

  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<UserRow | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [saveConfirmation, setSaveConfirmation] = React.useState<SaveConfirmation | null>(null);
  const [isCoAdminSession, setIsCoAdminSession] = React.useState(false);
  const [currentUserId, setCurrentUserId] = React.useState<string | null>(null);
  const [sessionLoaded, setSessionLoaded] = React.useState(false);
  const [userSection, setUserSection] = React.useState<"FACULTY" | "STUDENT" | "CO_ADMIN" | "PRIMARY_ADMIN">("FACULTY");
  const [knownUserNames, setKnownUserNames] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);

  const [statusTarget, setStatusTarget] = React.useState<UserRow | null>(null);
  const [statusSaving, setStatusSaving] = React.useState(false);

  const [deleteTarget, setDeleteTarget] = React.useState<UserRow | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = React.useState("");
  const [deleteMasterKey, setDeleteMasterKey] = React.useState("");
  const [deleteMode, setDeleteMode] = React.useState<"soft" | "hard">("soft");
  const [deleteSaving, setDeleteSaving] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const deleteLockRef = React.useRef(false);

  const [bulkPwOpen, setBulkPwOpen] = React.useState(false);
  const [bulkPwGroup, setBulkPwGroup] = React.useState<"STUDENT" | "FACULTY" | "CO_ADMIN">("STUDENT");
  const [bulkPwValue, setBulkPwValue] = React.useState("");
  const [bulkPwConfirm, setBulkPwConfirm] = React.useState("");
  const [bulkPwMasterKey, setBulkPwMasterKey] = React.useState("");
  const [bulkPwSaving, setBulkPwSaving] = React.useState(false);
  const [bulkPwError, setBulkPwError] = React.useState<string | null>(null);
  const bulkPwLockRef = React.useRef(false);

  const [passwordTarget, setPasswordTarget] = React.useState<UserRow | null>(null);
  const [passwordSaving, setPasswordSaving] = React.useState(false);
  const [passwordError, setPasswordError] = React.useState<string | null>(null);

  const [codes, setCodes] = React.useState<CoAdminCodeRow[]>([]);
  const [codesLoading, setCodesLoading] = React.useState(false);
  const [codesError, setCodesError] = React.useState<string | null>(null);
  const [revokingCodeId, setRevokingCodeId] = React.useState<string | null>(null);
  const [codeDialogTarget, setCodeDialogTarget] = React.useState<UserRow | null>(null);
  const [codeTargetUserId, setCodeTargetUserId] = React.useState("");
  const [codeTtlMinutes, setCodeTtlMinutes] = React.useState(15);
  const [codeGenerating, setCodeGenerating] = React.useState(false);
  const [codeDialogError, setCodeDialogError] = React.useState<string | null>(null);
  const [issuedCode, setIssuedCode] = React.useState<IssuedCoAdminCode | null>(null);
  const [now, setNow] = React.useState(() => Date.now());

  const [importOpen, setImportOpen] = React.useState(false);
  const [csvText, setCsvText] = React.useState("");
  const [csvFileName, setCsvFileName] = React.useState("");
  const [dragActive, setDragActive] = React.useState(false);
  const [parsedRows, setParsedRows] = React.useState<ImportCsvRow[]>([]);
  const [importBusy, setImportBusy] = React.useState(false);
  const [importResult, setImportResult] = React.useState<ImportResult | null>(null);

  React.useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const loadUsers = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = buildQuery({
        search: debouncedSearch,
        role: roleFilter,
        classId: classFilter,
        isActive: activeFilter === "" ? undefined : activeFilter,
      });
      const data = await apiFetch<UsersResponse>(`/api/users${query}`);
      setUsers(data.users);
      setClasses(data.classes);
      setKnownUserNames((prev) => {
        const next: Record<string, string> = { ...prev };
        for (const user of data.users) next[user.id] = user.name;
        return next;
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load users";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, roleFilter, classFilter, activeFilter]);

  const loadCodes = React.useCallback(async () => {
    setCodesLoading(true);
    setCodesError(null);
    try {
      const data = await apiFetch<CoAdminCodeRow[]>("/api/admin/co-admin-password-codes");
      setCodes(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load access codes";
      setCodesError(message);
      toast.error(message);
    } finally {
      setCodesLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  React.useEffect(() => {
    void apiFetch<{ user: { id?: string; adminLevel?: string | null } }>("/api/auth/me", { silent: true })
      .then((res) => {
        setIsCoAdminSession(res.user?.adminLevel === "CO_ADMIN");
        setCurrentUserId(res.user?.id ?? null);
      })
      .catch(() => {})
      .finally(() => setSessionLoaded(true));
  }, []);

  React.useEffect(() => {
    if (sessionLoaded && !isCoAdminSession) void loadCodes();
  }, [sessionLoaded, isCoAdminSession, loadCodes]);

  React.useEffect(() => {
    if (!issuedCode && codes.length === 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [issuedCode, codes.length]);

  const isAdminAccount = (user: UserRow) => user.role === "ADMIN" || user.adminLevel === "CO_ADMIN";
  const canSetPasswordFor = (user: UserRow) => !isCoAdminSession || !isAdminAccount(user);
  const targetOptions = React.useMemo(
    () =>
      users
        .filter((u) => u.role === "FACULTY" || u.role === "STUDENT")
        .sort((a, b) => a.name.localeCompare(b.name)),
    [users]
  );
  const targetLabel = (targetUserId: string | null): string => {
    if (!targetUserId) return "Any Faculty / Student";
    return knownUserNames[targetUserId] ?? `Bound target (${targetUserId.slice(0, 8)}…)`;
  };

  const form = useForm<UserFormValues>({
    resolver: zodResolver(userSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      role: "STUDENT",
      adminAccessCode: "",
      accessCode: "",
      studentClass: "",
      year: "",
      semester: "",
      section: "",
      rollNo: "",
      mustChangePassword: true,
      classIds: [],
    },
  });
  const selectedClassIds = form.watch("classIds");
  const selectedRole = form.watch("role");
  const enteredPassword = form.watch("password");

  const openCreate = () => {
    setEditing(null);
    setFormError(null);
    form.reset({
      name: "",
      email: "",
      password: "",
      role: "STUDENT",
      adminAccessCode: "",
      accessCode: "",
      studentClass: "",
      year: "",
      semester: "",
      section: "",
      rollNo: "",
      mustChangePassword: true,
      classIds: [],
    });
    setFormOpen(true);
  };

  const openEdit = (user: UserRow) => {
    setEditing(user);
    setFormError(null);
    form.reset({
      name: user.name,
      email: user.email,
      password: "",
      role: user.role as UserFormValues["role"],
      adminAccessCode: "",
      accessCode: "",
      studentClass: user.branch ?? user.studentClass ?? "",
      year: user.year ?? "",
      semester: user.semester ?? "",
      section: user.section ?? "",
      rollNo: user.rollNo || user.employeeId || user.facultyId || "",
      mustChangePassword: user.mustChangePassword ?? false,
      classIds: user.enrollments.map((e) => e.classGroup.id),
    });
    setFormOpen(true);
  };

  const toggleClass = (classId: string) => {
    const current = form.getValues("classIds");
    form.setValue(
      "classIds",
      current.includes(classId) ? current.filter((id) => id !== classId) : [...current, classId],
      { shouldValidate: true }
    );
  };

  const copyTempPassword = async (password: string) => {
    try {
      await navigator.clipboard.writeText(password);
      toast.success("Temporary password copied to clipboard");
    } catch {
      toast.error("Could not copy — please select and copy the password manually");
    }
  };

  const submitUser = async (values: UserFormValues) => {
    setFormError(null);
    const email = values.email.trim().toLowerCase();
    const apiRole = values.role === "CO_ADMIN" ? "ADMIN" : values.role;
    const adminLevel = values.role === "CO_ADMIN" ? "CO_ADMIN" : values.role === "ADMIN" ? "SUPER_ADMIN" : undefined;
    const canEditPassword = !isCoAdminSession || !editing || !isAdminAccount(editing);
    const tempPassword = canEditPassword ? values.password?.trim() || "" : "";
    const needsAdminAccessCode =
      !isCoAdminSession && (!!tempPassword || values.role === "ADMIN" || values.role === "CO_ADMIN");
    const needsCoAdminAccessCode =
      isCoAdminSession && !!editing && !isAdminAccount(editing) && Boolean(tempPassword);
    const identifier = apiRole === "ADMIN" ? null : values.rollNo?.trim() || null;
    const branch = apiRole === "ADMIN" ? null : values.studentClass?.trim() || null;
    const section = apiRole === "ADMIN" ? null : values.section?.trim() || null;
    const classIds = apiRole === "ADMIN" ? [] : values.classIds;

    if (!editing && tempPassword.length < 6) {
      form.setError("password", { message: "Password must be at least 6 characters" });
      return;
    }
    if (needsCoAdminAccessCode && !/^\d{6}$/.test(values.accessCode?.trim() || "")) {
      form.setError("accessCode", { message: "Enter the 6-digit temporary access code" });
      return;
    }
    setSaving(true);
    try {
      let saved: UserSaveResponse;
      if (editing) {
        const payload: Record<string, unknown> = {
          name: values.name.trim(),
          email,
          role: apiRole,
          ...(adminLevel ? { adminLevel } : {}),
          ...(needsAdminAccessCode ? { adminAccessCode: values.adminAccessCode?.trim() || "" } : {}),
          ...(needsCoAdminAccessCode ? { accessCode: values.accessCode?.trim() || "" } : {}),
          studentClass: branch,
          branch,
          year: values.role === "STUDENT" ? values.year?.trim() || null : null,
          semester: values.role === "STUDENT" ? values.semester?.trim() || null : null,
          section,
          rollNo: identifier,
          classIds,
        };
        // When password is blank, omit BOTH password and mustChangePassword
        // so the existing password and mustChangePassword flag remain untouched.
        if (tempPassword) {
          payload.password = tempPassword;
          payload.mustChangePassword = true;
        }
        saved = await apiFetch<UserSaveResponse>(`/api/users/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        toast.success(`Updated ${values.name.trim()}`);
      } else {
        saved = await apiFetch<UserSaveResponse>("/api/users", {
          method: "POST",
          body: JSON.stringify({
            name: values.name.trim(),
            email,
            password: tempPassword,
            role: apiRole,
            ...(adminLevel ? { adminLevel } : {}),
            ...(needsAdminAccessCode ? { adminAccessCode: values.adminAccessCode?.trim() || "" } : {}),
            studentClass: branch,
            branch,
            year: values.role === "STUDENT" ? values.year?.trim() || null : null,
            semester: values.role === "STUDENT" ? values.semester?.trim() || null : null,
            section,
            rollNo: identifier,
            mustChangePassword: true,
            classIds,
          }),
        });
        toast.success(`Created ${values.name.trim()}`);
      }

      const savedEmail = saved.email ?? email;
      const savedIdentifier = saved.rollNo ?? saved.employeeId ?? identifier;
      const savedBranch = saved.branch ?? saved.studentClass ?? branch;
      const savedSection = saved.section ?? section;
      const passwordStatus: "temporary_password_set" | "unchanged" =
        saved.passwordStatus ?? (tempPassword ? "temporary_password_set" : "unchanged");
      const assignedClasses = classes.filter((c) => classIds.includes(c.id)).map((c) => `${c.name} (${c.code})`);

      setSaveConfirmation({
        name: saved.name ?? values.name.trim(),
        email: savedEmail,
        loginId: saved.loginId ?? savedIdentifier ?? savedEmail,
        identifier: savedIdentifier,
        identifierLabel: values.role === "FACULTY" ? "Faculty ID" : "Roll No",
        branch: savedBranch,
        section: savedSection,
        classSummary:
          apiRole === "ADMIN"
            ? ["Institution-wide (no branch/section assignments)"]
            : assignedClasses.length > 0
              ? assignedClasses
              : ["No branches & sections assigned"],
        passwordStatus,
        ...(passwordStatus === "temporary_password_set" && tempPassword ? { tempPassword } : {}),
      });
      setFormOpen(false);
      await loadUsers();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to save user";
      setFormError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const confirmStatusChange = async () => {
    if (!statusTarget) return;
    setStatusSaving(true);
    try {
      if (statusTarget.isActive) {
        await apiFetch(`/api/users/${statusTarget.id}`, { method: "DELETE" });
        toast.success(`Deactivated ${statusTarget.name}`);
      } else {
        await apiFetch(`/api/users/${statusTarget.id}`, {
          method: "PATCH",
          body: JSON.stringify({ isActive: true }),
        });
        toast.success(`Reactivated ${statusTarget.name}`);
      }
      setStatusTarget(null);
      await loadUsers();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update status");
    } finally {
      setStatusSaving(false);
    }
  };

  const visibleUsers = React.useMemo(() => {
    if (userSection === "FACULTY") return users.filter((u) => u.role === "FACULTY");
    if (userSection === "STUDENT") return users.filter((u) => u.role === "STUDENT");
    if (userSection === "CO_ADMIN") return users.filter((u) => u.role === "ADMIN" && u.adminLevel === "CO_ADMIN");
    return users.filter((u) => u.role === "ADMIN" && u.adminLevel !== "CO_ADMIN");
  }, [users, userSection]);

  const isSuperiorAdminSession = sessionLoaded && !isCoAdminSession;
  const isPrivilegedTarget = (user: UserRow) => user.role === "ADMIN" || user.adminLevel === "CO_ADMIN";

  const openDelete = (user: UserRow) => {
    if (!isSuperiorAdminSession || user.id === currentUserId) return;
    setDeleteTarget(user);
    setDeleteConfirmText("");
    setDeleteMasterKey("");
    setDeleteMode("soft");
    setDeleteError(null);
  };

  const confirmDeleteUser = async () => {
    if (!deleteTarget || deleteLockRef.current) return;
    if (deleteConfirmText.trim() !== "DELETE") {
      setDeleteError('Type "DELETE" to confirm.');
      return;
    }
    if (isPrivilegedTarget(deleteTarget) && !deleteMasterKey.trim()) {
      setDeleteError("Admin Master Key is required to delete an Admin or Co-Admin account.");
      return;
    }
    deleteLockRef.current = true;
    setDeleteSaving(true);
    setDeleteError(null);
    try {
      const result = await apiFetch<{ id: string; deleted: boolean; mode: string; email: string }>(
        `/api/users/${deleteTarget.id}`,
        {
          method: "DELETE",
          body: JSON.stringify({
            mode: deleteMode,
            ...(isPrivilegedTarget(deleteTarget) ? { accessCode: deleteMasterKey.trim() } : {}),
          }),
        }
      );
      toast.success(
        `${deleteMode === "hard" ? "Deleted" : "Deactivated"} ${result.email} — recorded in Audit Log (USER_DELETED).`
      );
      setDeleteTarget(null);
      setSaveConfirmation({
        name: deleteTarget.name,
        email: result.email,
        loginId: deleteTarget.rollNo || deleteTarget.employeeId || result.email,
        identifier: deleteTarget.rollNo || deleteTarget.employeeId || null,
        identifierLabel: deleteTarget.role === "FACULTY" ? "Faculty ID" : "Roll No",
        branch: deleteTarget.branch || deleteTarget.studentClass || null,
        section: deleteTarget.section || null,
        classSummary: [`${deleteMode === "hard" ? "Hard deleted" : "Soft deactivated"} · AuditLog: USER_DELETED`],
        passwordStatus: "unchanged",
      });
      await loadUsers();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to delete user";
      setDeleteError(message);
      toast.error(message);
    } finally {
      setDeleteSaving(false);
      deleteLockRef.current = false;
    }
  };

  const openBulkPw = () => {
    setBulkPwGroup(userSection === "FACULTY" ? "FACULTY" : userSection === "CO_ADMIN" ? "CO_ADMIN" : "STUDENT");
    setBulkPwValue("");
    setBulkPwConfirm("");
    setBulkPwMasterKey("");
    setBulkPwError(null);
    setBulkPwOpen(true);
  };

  const submitBulkTempPassword = async () => {
    if (bulkPwLockRef.current) return;
    if (bulkPwValue.length < 6) {
      setBulkPwError("Temporary password must be at least 6 characters.");
      return;
    }
    if (bulkPwValue !== bulkPwConfirm) {
      setBulkPwError("Password and confirmation do not match.");
      return;
    }
    if (!bulkPwMasterKey.trim()) {
      setBulkPwError("Admin Master Key is required.");
      return;
    }
    bulkPwLockRef.current = true;
    setBulkPwSaving(true);
    setBulkPwError(null);
    try {
      const res = await apiFetch<{ group: string; updatedCount: number }>("/api/users/bulk-temp-password", {
        method: "POST",
        body: JSON.stringify({
          group: bulkPwGroup,
          password: bulkPwValue,
          adminAccessCode: bulkPwMasterKey.trim(),
        }),
      });
      toast.success(`Temporary password set for ${res.updatedCount} ${res.group === "CO_ADMIN" ? "Co-Admins" : res.group === "STUDENT" ? "Students" : "Faculty"} — all must change on next login`);
      setSaveConfirmation({
        name: `All ${bulkPwGroup === "CO_ADMIN" ? "Co-Admins" : bulkPwGroup === "STUDENT" ? "Students" : "Faculty"}`,
        email: "Bulk temporary password update",
        loginId: `${res.updatedCount} accounts`,
        identifier: null,
        identifierLabel: "Roll No",
        branch: null,
        section: null,
        classSummary: [`${res.updatedCount} accounts updated · AuditLog: BULK_TEMP_PASSWORD_SET`],
        passwordStatus: "temporary_password_set",
        tempPassword: bulkPwValue,
      });
      setBulkPwOpen(false);
      await loadUsers();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to set bulk temporary password";
      setBulkPwError(message);
      toast.error(message);
    } finally {
      setBulkPwSaving(false);
      bulkPwLockRef.current = false;
    }
  };

  const pwForm = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { password: "", confirm: "", adminAccessCode: "", accessCode: "" },
  });

  const openPassword = (user: UserRow) => {
    if (!canSetPasswordFor(user)) return;
    setPasswordError(null);
    pwForm.reset({ password: "", confirm: "", adminAccessCode: "", accessCode: "" });
    setPasswordTarget(user);
  };

  const submitPassword = async (values: PasswordFormValues) => {
    if (!passwordTarget) return;
    setPasswordError(null);
    const needsCoAdminCode = isCoAdminSession && !isAdminAccount(passwordTarget);
    if (needsCoAdminCode && !/^\d{6}$/.test(values.accessCode?.trim() || "")) {
      pwForm.setError("accessCode", { message: "Enter the 6-digit temporary access code" });
      return;
    }
    setPasswordSaving(true);
    try {
      await apiFetch(`/api/users/${passwordTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          password: values.password,
          mustChangePassword: true,
          ...(!isCoAdminSession ? { adminAccessCode: values.adminAccessCode?.trim() || "" } : {}),
          ...(needsCoAdminCode ? { accessCode: values.accessCode?.trim() || "" } : {}),
        }),
      });
      toast.success(`Temporary password set for ${passwordTarget.name} (must change on next sign-in)`);
      setPasswordTarget(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to reset password";
      setPasswordError(message);
      toast.error(message);
    } finally {
      setPasswordSaving(false);
    }
  };

  const openGenerateCode = (coAdmin: UserRow) => {
    setCodeDialogTarget(coAdmin);
    setCodeTargetUserId("");
    setCodeTtlMinutes(15);
    setCodeDialogError(null);
  };

  const submitGenerateCode = async () => {
    if (!codeDialogTarget) return;
    setCodeDialogError(null);
    setCodeGenerating(true);
    try {
      const result = await apiFetch<IssuedCoAdminCode>("/api/admin/co-admin-password-codes", {
        method: "POST",
        body: JSON.stringify({
          coAdminId: codeDialogTarget.id,
          ...(codeTargetUserId ? { targetUserId: codeTargetUserId } : {}),
          ttlMinutes: codeTtlMinutes,
        }),
      });
      setCodeDialogTarget(null);
      setIssuedCode({ ...result, coAdminName: codeDialogTarget.name });
      setNow(Date.now());
      toast.success("6-digit password code generated — copy it now, it is shown only once");
      await loadCodes();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to generate access code";
      setCodeDialogError(message);
      toast.error(message);
    } finally {
      setCodeGenerating(false);
    }
  };

  const copySixDigitCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("6-digit access code copied to clipboard");
    } catch {
      toast.error("Could not copy — please select and copy the code manually");
    }
  };

  const revokeCode = async (codeId: string) => {
    setRevokingCodeId(codeId);
    try {
      await apiFetch(`/api/admin/co-admin-password-codes/${codeId}/revoke`, { method: "POST" });
      toast.success("Access code revoked");
      await loadCodes();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to revoke access code");
    } finally {
      setRevokingCodeId(null);
    }
  };

  const readCsvFile = (file: File) => {
    setCsvFileName(file.name);
    file.text().then((text) => {
      setCsvText(text);
      setImportResult(null);
      setParsedRows(parseImportCsv(text));
    });
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files[0];
    if (file) readCsvFile(file);
  };

  const resetImport = () => {
    setCsvText("");
    setCsvFileName("");
    setParsedRows([]);
    setImportResult(null);
  };

  const csvValidation = React.useMemo(() => validateCsvRows(parsedRows), [parsedRows]);

  const runImport = async (preview: boolean) => {
    if (csvValidation.validRows.length === 0) {
      toast.error("No valid CSV rows to import");
      return;
    }
    setImportBusy(true);
    try {
      const result = await apiFetch<ImportResult>("/api/users/import", {
        method: "POST",
        body: JSON.stringify({ preview, rows: csvValidation.validRows }),
      });
      const serverErrors = result.errors.map((err) => ({
        ...err,
        row: csvValidation.validRowLines[err.row - 2] ?? err.row,
      }));
      const mergedErrors = [...csvValidation.errors, ...serverErrors].sort((a, b) => a.row - b.row);
      const combined: ImportResult = { ...result, errors: mergedErrors };
      setImportResult(combined);
      if (preview) {
        toast.success(
          `Preview ready: ${csvValidation.validRows.length - result.failed} valid, ${mergedErrors.length} with errors`
        );
      } else {
        toast.success(`Imported ${result.imported} users${mergedErrors.length ? ` (${mergedErrors.length} failed)` : ""}`);
        await loadUsers();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed");
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="User Management"
        description={
          isCoAdminSession
            ? "CO-ADMIN (Limited): manage Faculty and Students only. Password resets require a 6-digit code from a Primary Admin."
            : "Create accounts, assign classes, reset passwords and bulk-import users."
        }
        actions={
          <>
            {isCoAdminSession && (
              <Badge variant="warning" className="self-center">CO-ADMIN (Limited)</Badge>
            )}
            {sessionLoaded && isSuperiorAdminSession && (
              <Button variant="outline" onClick={openBulkPw}>
                <KeyRound className="h-4 w-4" /> Bulk Set Temp Password
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => {
                resetImport();
                setImportOpen(true);
              }}
            >
              <Upload className="h-4 w-4" /> Bulk Import CSV
            </Button>
            <Button onClick={openCreate}>
              <UserPlus className="h-4 w-4" /> Add User
            </Button>
          </>
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search users"
              placeholder="Search by name or email..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select aria-label="Filter by role" className="sm:w-40" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
            <option value="">All roles</option>
            <option value="ADMIN">Admin</option>
            <option value="FACULTY">Faculty</option>
            <option value="STUDENT">Student</option>
          </Select>
          <Select aria-label="Filter by branch & section" className="sm:w-52" value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
            <option value="">All branches &amp; sections</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.code})
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filter by status"
            className="sm:w-36"
            value={activeFilter}
            onChange={(e) => setActiveFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </Select>
          <Button variant="ghost" size="icon" aria-label="Refresh users" onClick={() => void loadUsers()}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </CardContent>
      </Card>

      {saveConfirmation && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-emerald-300 bg-emerald-50/80 p-4 text-sm text-emerald-950"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div className="space-y-2">
                <p className="font-semibold">Saved account details for {saveConfirmation.name}</p>
                <dl className="grid gap-x-6 gap-y-1.5 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="font-semibold uppercase tracking-wide text-emerald-800">Email / Login ID</dt>
                    <dd className="mt-0.5 break-all font-medium">{saveConfirmation.email}</dd>
                    {saveConfirmation.identifier && (
                      <dd className="text-emerald-900">
                        {saveConfirmation.identifierLabel}:{" "}
                        <span className="font-mono font-semibold">{saveConfirmation.identifier}</span>
                      </dd>
                    )}
                    {saveConfirmation.loginId !== saveConfirmation.email &&
                      saveConfirmation.loginId !== saveConfirmation.identifier && (
                        <dd className="text-emerald-900">Login ID: {saveConfirmation.loginId}</dd>
                      )}
                  </div>
                  <div>
                    <dt className="font-semibold uppercase tracking-wide text-emerald-800">Password Status</dt>
                    {saveConfirmation.passwordStatus === "temporary_password_set" && saveConfirmation.tempPassword ? (
                      <dd className="mt-0.5 space-y-1">
                        <p className="font-semibold text-amber-900">Temporary password set (must change on login)</p>
                        <div className="flex flex-wrap items-center gap-2">
                          <code className="rounded border border-amber-300 bg-white px-2 py-0.5 font-mono text-xs text-slate-900">
                            {saveConfirmation.tempPassword}
                          </code>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 border-amber-300 bg-white text-xs text-amber-900 hover:bg-amber-50"
                            onClick={() => void copyTempPassword(saveConfirmation.tempPassword ?? "")}
                          >
                            <Copy className="h-3.5 w-3.5" /> Copy
                          </Button>
                        </div>
                        <p className="text-[11px] text-amber-800">
                          Temporary password set — user must sign in with this temporary password and change it on next login.
                        </p>
                      </dd>
                    ) : (
                      <dd className="mt-0.5 font-medium">Unchanged (existing password remains active)</dd>
                    )}
                  </div>
                  <div>
                    <dt className="font-semibold uppercase tracking-wide text-emerald-800">
                      Assigned Classes / Branch / Section
                    </dt>
                    <dd className="mt-0.5 font-medium">
                      {[saveConfirmation.branch, saveConfirmation.section ? `Section ${saveConfirmation.section}` : null]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </dd>
                    <ul className="mt-0.5 space-y-0.5 text-emerald-900">
                      {saveConfirmation.classSummary.map((label) => (
                        <li key={label}>{label}</li>
                      ))}
                    </ul>
                  </div>
                </dl>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSaveConfirmation(null)}
              aria-label="Dismiss confirmation"
              className="rounded p-1 text-emerald-800 hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 rounded-lg border bg-card p-1.5" role="tablist" aria-label="User sections">
        {(
          [
            { key: "FACULTY", label: "Faculty" },
            { key: "STUDENT", label: "Students" },
            { key: "CO_ADMIN", label: "Co-Admins" },
            { key: "PRIMARY_ADMIN", label: "Primary Admin" },
          ] as const
        ).map((sec) => {
          const count =
            sec.key === "FACULTY"
              ? users.filter((u) => u.role === "FACULTY").length
              : sec.key === "STUDENT"
                ? users.filter((u) => u.role === "STUDENT").length
                : sec.key === "CO_ADMIN"
                  ? users.filter((u) => u.role === "ADMIN" && u.adminLevel === "CO_ADMIN").length
                  : users.filter((u) => u.role === "ADMIN" && u.adminLevel !== "CO_ADMIN").length;
          const active = userSection === sec.key;
          return (
            <button
              key={sec.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setUserSection(sec.key)}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                active ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              {sec.label} <span className="ml-1 opacity-75">({count})</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : error ? (
        <EmptyState title="Unable to load users" description={error} icon={<AlertTriangle className="h-8 w-8" />} />
      ) : visibleUsers.length === 0 ? (
        <EmptyState title={`No ${userSection === "CO_ADMIN" ? "Co-Admins" : userSection === "PRIMARY_ADMIN" ? "Primary Admins" : userSection === "STUDENT" ? "Students" : "Faculty"} found`} description="Try adjusting the filters or add a new user." />
      ) : (
        <Table>
          <thead className="bg-slate-50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">User</th>
              <th className="px-4 py-3 font-medium">Role</th>
              <th className="px-4 py-3 font-medium">Branch &amp; Section</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Created</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {visibleUsers.map((user) => (
              <tr key={user.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-medium text-slate-900">{user.name}</p>
                    {user.mustChangePassword && <Badge variant="warning">Temp Password</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground">{user.email}</p>
                  {user.role !== "ADMIN" &&
                    (userIdentifier(user) || userBranch(user) || user.year || user.semester || user.section) && (
                      <p className="mt-0.5 text-[11px] font-medium text-slate-600">
                        {[
                          userIdentifier(user)
                            ? `${user.role === "FACULTY" ? "Faculty ID" : "Roll"}: ${userIdentifier(user)}`
                            : null,
                          userBranch(user),
                          user.year,
                          user.semester,
                          user.section ? `Sec ${user.section}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                </td>
                <td className="px-4 py-3">
                  <Badge variant={roleVariant(user.role)}>
                    {user.adminLevel === "CO_ADMIN" ? "CO_ADMIN" : user.role}
                  </Badge>
                </td>
                <td className="px-4 py-3">
                  <div className="space-y-1">
                    {user.role !== "ADMIN" && (userBranch(user) || user.section) && (
                      <p className="text-xs font-medium text-slate-700">
                        {[userBranch(user), user.section ? `Section ${user.section}` : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                    {user.role !== "ADMIN" && userIdentifier(user) && (
                      <p className="text-[11px] text-muted-foreground">
                        {user.role === "FACULTY" ? "Faculty ID" : "Roll No"}: {userIdentifier(user)}
                      </p>
                    )}
                    {user.enrollments.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {user.enrollments.map((enrollment) => (
                          <Badge key={enrollment.classGroup.id} variant="outline">
                            {enrollment.classGroup.code}
                          </Badge>
                        ))}
                      </div>
                    ) : !userBranch(user) && !user.section && !userIdentifier(user) ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : null}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <Badge variant={user.isActive ? "success" : "danger"}>
                    {user.isActive ? "Active" : "Inactive"}
                  </Badge>
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                  <DateText value={user.createdAt} />
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center justify-end gap-1">
                    {!isCoAdminSession && user.role === "ADMIN" && user.adminLevel === "CO_ADMIN" && user.id !== currentUserId && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!user.isActive}
                        title={!user.isActive ? "Co-Admin must be active to generate a code" : "Generate 6-Digit Password Code (for Co-Admin)"}
                        aria-label={`Generate 6-digit password code for ${user.name}`}
                        onClick={() => openGenerateCode(user)}
                      >
                        <KeyRound className="h-3.5 w-3.5" /> Generate Code
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" onClick={() => openEdit(user)}>
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Reset password for ${user.name}`}
                      title={!canSetPasswordFor(user) ? "Co-Admins cannot change Administrator passwords" : "Reset password"}
                      disabled={!canSetPasswordFor(user)}
                      onClick={() => openPassword(user)}
                    >
                      <KeyRound className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={user.isActive ? `Deactivate ${user.name}` : `Reactivate ${user.name}`}
                      title={isCoAdminSession && user.role === "ADMIN" ? "Co-Admins cannot deactivate Administrators" : user.isActive ? "Deactivate" : "Reactivate"}
                      disabled={Boolean(isCoAdminSession && user.role === "ADMIN")}
                      onClick={() => setStatusTarget(user)}
                    >
                      <Power className={user.isActive ? "h-4 w-4 text-rose-600" : "h-4 w-4 text-emerald-600"} />
                    </Button>
                    {isSuperiorAdminSession && user.id !== currentUserId && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${user.name}`}
                        title={`Delete ${user.name}`}
                        onClick={() => openDelete(user)}
                      >
                        <Trash2 className="h-4 w-4 text-rose-600" />
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      <p className="text-xs text-muted-foreground">
        Showing {visibleUsers.length} in {userSection === "CO_ADMIN" ? "Co-Admins" : userSection === "PRIMARY_ADMIN" ? "Primary Admin" : userSection === "STUDENT" ? "Students" : "Faculty"} · {users.length} total
      </p>

      {/* Co-Admin password code history (Primary Admin only) */}
      {sessionLoaded && !isCoAdminSession && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Co-Admin Password Codes</h2>
              <p className="text-xs text-muted-foreground">
                6-digit temporary codes issued to Co-Admins for changing Faculty / Student passwords. Plaintext codes are never stored.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={codesLoading}
              onClick={() => void loadCodes()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${codesLoading ? "animate-spin" : ""}`} /> Refresh
            </Button>
          </div>
          <CardContent className="p-0">
            {codesLoading ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-10" />)}
              </div>
            ) : codesError ? (
              <div className="p-4">
                <EmptyState title="Unable to load access codes" description={codesError} icon={<AlertTriangle className="h-8 w-8" />} />
              </div>
            ) : codes.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">
                No password codes have been generated yet. Use “Generate Code” on a Co-Admin row to issue one.
              </p>
            ) : (
              <Table>
                <thead className="bg-slate-50 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Co-Admin</th>
                    <th className="px-4 py-3 font-medium">Code Hint</th>
                    <th className="px-4 py-3 font-medium">Bound Target</th>
                    <th className="px-4 py-3 font-medium">Expires</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Attempts</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {codes.map((code) => (
                    <tr key={code.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="text-sm font-medium text-slate-900">{code.issuedToCoAdmin?.name ?? "Co-Admin"}</p>
                        <p className="text-xs text-muted-foreground">{code.issuedToCoAdmin?.email ?? ""}</p>
                        <p className="text-[11px] text-muted-foreground">Issued by {code.generatedBy?.name ?? "Admin"}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-sm tracking-widest text-slate-700">
                        ••••{code.codeLast4}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">{targetLabel(code.targetUserId)}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                        <DateText value={code.expiresAt} withTime />
                        {code.status === "ACTIVE" && (
                          <p className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-amber-700">
                            <Clock className="h-3 w-3" /> {formatCountdown(new Date(code.expiresAt).getTime() - now)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={codeStatusVariant(code.status)}>{code.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {code.attemptsUsed} / {code.maxAttempts}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {code.status === "ACTIVE" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={revokingCodeId === code.id}
                            aria-label={`Revoke access code ending ${code.codeLast4} for ${code.issuedToCoAdmin?.name ?? "Co-Admin"}`}
                            onClick={() => void revokeCode(code.id)}
                          >
                            {revokingCodeId === code.id ? "Revoking..." : "Revoke"}
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {/* Create / Edit user */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit User" : "Create User"}</DialogTitle>
            <DialogDescription>
              {editing ? "Update account details and class assignments." : "Add a new student, faculty or administrator."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(submitUser)} className="space-y-4">
            {formError && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {isAccessCodeFailure(formError) && <span className="font-semibold">Access code rejected: </span>}
                {formError}
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="user-name">Full name</Label>
                <Input id="user-name" {...form.register("name")} placeholder="Enter full name" />
                {form.formState.errors.name && (
                  <p className="text-xs text-rose-600">{form.formState.errors.name.message}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="user-email">Email</Label>
                <Input id="user-email" type="email" {...form.register("email")} placeholder="user@mrdu.edu.in" />
                {form.formState.errors.email && (
                  <p className="text-xs text-rose-600">{form.formState.errors.email.message}</p>
                )}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="user-role">Role</Label>
                <Select
                  id="user-role"
                  {...form.register("role")}
                  disabled={Boolean(isCoAdminSession && editing?.role === "ADMIN")}
                >
                  <option value="STUDENT">Student</option>
                  <option value="FACULTY">Faculty</option>
                  {!isCoAdminSession && <option value="ADMIN">Admin (Primary)</option>}
                  {!isCoAdminSession && <option value="CO_ADMIN">Co-Admin</option>}
                </Select>
              </div>
              {isCoAdminSession && editing && isAdminAccount(editing) ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-muted-foreground">
                  Co-Admins cannot change Administrator passwords.
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="user-password">
                    {editing ? "New temporary password (optional)" : "Temporary password"}
                  </Label>
                  <Input
                    id="user-password"
                    type="password"
                    autoComplete="new-password"
                    {...form.register("password")}
                    placeholder="Min. 6 characters"
                  />
                  {form.formState.errors.password && (
                    <p className="text-xs text-rose-600">{form.formState.errors.password.message}</p>
                  )}
                  {editing && enteredPassword && (
                    <p className="text-[11px] font-medium text-amber-800">
                      Temporary password set — user must sign in with this temporary password and change it on next login.
                    </p>
                  )}
                </div>
              )}
            </div>

            {!isCoAdminSession &&
              (selectedRole === "ADMIN" ||
                selectedRole === "CO_ADMIN" ||
                !!enteredPassword) && (
                <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                  <Label htmlFor="user-adminAccessCode" className="text-xs font-semibold text-amber-900">
                    Admin Master Key (required)
                  </Label>
                  <Input
                    id="user-adminAccessCode"
                    type="password"
                    autoComplete="off"
                    {...form.register("adminAccessCode")}
                    placeholder="Enter Admin Master Key"
                  />
                  <p className="text-[11px] text-amber-800">
                    Primary Admin master key — required to issue any temporary password or create Admin / Co-Admin accounts. Co-Admins use a 6-digit temporary code instead.
                  </p>
                </div>
              )}

            {isCoAdminSession && Boolean(editing) && Boolean(enteredPassword) &&
              selectedRole !== "ADMIN" && selectedRole !== "CO_ADMIN" && (
              <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                <Label htmlFor="user-accessCode" className="text-xs font-semibold text-amber-900">
                  6-Digit Admin Access Code (required)
                </Label>
                <Input
                  id="user-accessCode"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  aria-invalid={Boolean(form.formState.errors.accessCode)}
                  {...form.register("accessCode")}
                  placeholder="6-digit code"
                  className="font-mono tracking-widest"
                />
                {form.formState.errors.accessCode && (
                  <p className="text-xs text-rose-600">{form.formState.errors.accessCode.message}</p>
                )}
                <p className="text-[11px] text-amber-800">
                  Enter the 6-digit temporary code generated by Admin for this password change.
                </p>
              </div>
            )}

            {selectedRole !== "ADMIN" && selectedRole !== "CO_ADMIN" && (
              <div className="grid gap-3 rounded-lg border bg-slate-50/70 p-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-1">
                  <Label htmlFor="user-rollNo" className="text-xs">
                    {selectedRole === "FACULTY" ? "Faculty ID" : "Roll No"}
                  </Label>
                  <Input id="user-rollNo" {...form.register("rollNo")} placeholder={selectedRole === "FACULTY" ? "e.g. MRDU2408T088" : "e.g. 23CS001"} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="user-studentClass" className="text-xs">Branch</Label>
                  <Input id="user-studentClass" {...form.register("studentClass")} placeholder="e.g. CSE" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="user-section" className="text-xs">Section</Label>
                  <Input id="user-section" {...form.register("section")} placeholder="e.g. A" />
                </div>
                {selectedRole === "STUDENT" && (
                  <>
                    <div className="space-y-1">
                      <Label htmlFor="user-year" className="text-xs">Year</Label>
                      <Select id="user-year" {...form.register("year")}>
                        <option value="">Select year</option>
                        <option value="I Year">I Year</option>
                        <option value="II Year">II Year</option>
                        <option value="III Year">III Year</option>
                        <option value="IV Year">IV Year</option>
                      </Select>
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label htmlFor="user-semester" className="text-xs">Semester</Label>
                      <Select id="user-semester" {...form.register("semester")}>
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
                  </>
                )}
              </div>
            )}

            {editing ? (
              <p className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-muted-foreground">
                {enteredPassword
                  ? "A new temporary password will be set and the user will be required to change it on next sign-in."
                  : "Leave the password blank to keep the existing password and its current settings unchanged."}
              </p>
            ) : (
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-amber-400"
                  {...form.register("mustChangePassword")}
                />
                <span>Require user to create a new password on next sign-in (temporary password)</span>
              </label>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Assigned branches &amp; sections</Label>
                <span className="text-xs text-muted-foreground">{selectedClassIds.length} selected</span>
              </div>
              {selectedRole === "ADMIN" ? (
                <p className="rounded-md bg-slate-50 p-3 text-xs text-muted-foreground">
                  Administrators have institution-wide access and do not require branch/section assignments.
                </p>
              ) : classes.length === 0 ? (
                <p className="rounded-md bg-slate-50 p-3 text-xs text-muted-foreground">No branches &amp; sections available yet.</p>
              ) : (
                <div className="max-h-44 space-y-1 overflow-y-auto rounded-md border p-2">
                  {classes.map((cls) => (
                    <label
                      key={cls.id}
                      className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded border-slate-300"
                        checked={selectedClassIds.includes(cls.id)}
                        onChange={() => toggleClass(cls.id)}
                      />
                      <span className="flex-1">{cls.name}</span>
                      <span className="text-xs text-muted-foreground">{cls.code}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : editing ? "Save Changes" : "Create User"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Deactivate / reactivate confirmation */}
      <Dialog open={Boolean(statusTarget)} onOpenChange={(open) => !open && setStatusTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{statusTarget?.isActive ? "Deactivate User" : "Reactivate User"}</DialogTitle>
            <DialogDescription>
              {statusTarget?.isActive
                ? `Deactivate ${statusTarget.name}? Their past attempts and audit records are preserved, but they can no longer sign in.`
                : `Reactivate ${statusTarget?.name}? They will be able to sign in again.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStatusTarget(null)}>
              Cancel
            </Button>
            <Button
              variant={statusTarget?.isActive ? "destructive" : "default"}
              disabled={statusSaving}
              onClick={() => void confirmStatusChange()}
            >
              {statusSaving
                ? "Updating..."
                : statusTarget?.isActive
                  ? "Deactivate User"
                  : "Reactivate User"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete User (Primary / Superior Admin only) */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-700">
              <Trash2 className="h-5 w-5" /> Delete User
            </DialogTitle>
            <DialogDescription>
              This action is restricted to the Primary Administrator and is recorded in the Audit Log.
            </DialogDescription>
          </DialogHeader>
          {deleteTarget && (
            <div className="space-y-4">
              <div className="rounded-lg border bg-slate-50/70 p-3 text-sm">
                <p className="font-semibold text-slate-900">{deleteTarget.name}</p>
                <p className="text-xs text-muted-foreground">{deleteTarget.email}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Role: <strong>{deleteTarget.adminLevel === "CO_ADMIN" ? "Co-Admin" : deleteTarget.role}</strong>
                  {(deleteTarget.rollNo || deleteTarget.employeeId || deleteTarget.facultyId) && (
                    <> · ID: <strong className="font-mono">{userIdentifier(deleteTarget)}</strong></>
                  )}
                </p>
              </div>

              {deleteError && (
                <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                  {deleteError}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="delete-mode">Deletion mode</Label>
                <Select
                  id="delete-mode"
                  value={deleteMode}
                  onChange={(e) => setDeleteMode(e.target.value as "soft" | "hard")}
                  disabled={deleteSaving}
                >
                  <option value="soft">Soft deactivate (preserves attempts &amp; history — recommended)</option>
                  <option value="hard">Hard delete (removes account, preserves shared audit/exam history)</option>
                </Select>
              </div>

              {isPrivilegedTarget(deleteTarget) && (
                <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                  <Label htmlFor="delete-master-key" className="text-xs font-semibold text-amber-900">
                    Admin Master Key (required for Admin / Co-Admin deletion)
                  </Label>
                  <Input
                    id="delete-master-key"
                    type="password"
                    autoComplete="off"
                    value={deleteMasterKey}
                    onChange={(e) => setDeleteMasterKey(e.target.value)}
                    placeholder="Enter Admin Master Key"
                    disabled={deleteSaving}
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="delete-confirm" className="text-xs">
                  Type <strong className="font-mono">DELETE</strong> to confirm
                </Label>
                <Input
                  id="delete-confirm"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE"
                  disabled={deleteSaving}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={deleteSaving} onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deleteSaving || deleteConfirmText.trim() !== "DELETE"}
              onClick={() => void confirmDeleteUser()}
            >
              {deleteSaving ? "Deleting…" : "Delete User"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk set temporary password for an entire group (Primary Admin only) */}
      <Dialog open={bulkPwOpen} onOpenChange={(open) => !open && setBulkPwOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-primary" /> Bulk Set Temporary Password
            </DialogTitle>
            <DialogDescription>
              Set one temporary password for every active account in a group. All affected users must change it on next login.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="bulk-pw-group">Select group</Label>
              <Select
                id="bulk-pw-group"
                value={bulkPwGroup}
                onChange={(e) => setBulkPwGroup(e.target.value as "STUDENT" | "FACULTY" | "CO_ADMIN")}
                disabled={bulkPwSaving}
              >
                <option value="STUDENT">
                  All Students ({users.filter((u) => u.role === "STUDENT" && u.isActive).length})
                </option>
                <option value="FACULTY">
                  All Faculty ({users.filter((u) => u.role === "FACULTY" && u.isActive).length})
                </option>
                <option value="CO_ADMIN">
                  All Co-Admins ({users.filter((u) => u.role === "ADMIN" && u.adminLevel === "CO_ADMIN" && u.isActive).length})
                </option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bulk-pw-value">New temporary password</Label>
              <Input
                id="bulk-pw-value"
                type="password"
                autoComplete="new-password"
                value={bulkPwValue}
                onChange={(e) => setBulkPwValue(e.target.value)}
                placeholder="Min. 6 characters"
                disabled={bulkPwSaving}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bulk-pw-confirm">Confirm temporary password</Label>
              <Input
                id="bulk-pw-confirm"
                type="password"
                autoComplete="new-password"
                value={bulkPwConfirm}
                onChange={(e) => setBulkPwConfirm(e.target.value)}
                placeholder="Re-enter password"
                disabled={bulkPwSaving}
              />
            </div>
            <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
              <Label htmlFor="bulk-pw-master" className="text-xs font-semibold text-amber-900">
                Admin Master Key (required)
              </Label>
              <Input
                id="bulk-pw-master"
                type="password"
                autoComplete="off"
                value={bulkPwMasterKey}
                onChange={(e) => setBulkPwMasterKey(e.target.value)}
                placeholder="Enter Admin Master Key"
                disabled={bulkPwSaving}
              />
            </div>
            {bulkPwError && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                {bulkPwError}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={bulkPwSaving} onClick={() => setBulkPwOpen(false)}>Cancel</Button>
            <Button
              disabled={bulkPwSaving || bulkPwValue.length < 6 || bulkPwValue !== bulkPwConfirm || !bulkPwMasterKey.trim()}
              onClick={() => void submitBulkTempPassword()}
            >
              {bulkPwSaving ? "Applying…" : "Set Temporary Password for Group"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset password */}
      <Dialog open={Boolean(passwordTarget)} onOpenChange={(open) => !open && setPasswordTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset Password</DialogTitle>
            <DialogDescription>Set a new password for {passwordTarget?.name}.</DialogDescription>
          </DialogHeader>
          <form onSubmit={pwForm.handleSubmit(submitPassword)} className="space-y-4">
            {passwordError && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {isAccessCodeFailure(passwordError) && <span className="font-semibold">Access code rejected: </span>}
                {passwordError}
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="reset-password">New password</Label>
              <Input id="reset-password" type="password" autoComplete="new-password" {...pwForm.register("password")} />
              {pwForm.formState.errors.password && (
                <p className="text-xs text-rose-600">{pwForm.formState.errors.password.message}</p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reset-password-confirm">Confirm password</Label>
              <Input id="reset-password-confirm" type="password" autoComplete="new-password" {...pwForm.register("confirm")} />
              {pwForm.formState.errors.confirm && (
                <p className="text-xs text-rose-600">{pwForm.formState.errors.confirm.message}</p>
              )}
            </div>
            {!isCoAdminSession && (
              <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                <Label htmlFor="reset-admin-access-code" className="text-xs font-semibold text-amber-900">
                  Admin Master Key (required — temporary password set by Primary Admin)
                </Label>
                <Input id="reset-admin-access-code" type="password" autoComplete="off" {...pwForm.register("adminAccessCode")} placeholder="Enter Admin Master Key" />
              </div>
            )}
            {isCoAdminSession && passwordTarget && !isAdminAccount(passwordTarget) && (
              <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                <Label htmlFor="reset-access-code" className="text-xs font-semibold text-amber-900">
                  6-Digit Admin Access Code (required)
                </Label>
                <Input
                  id="reset-access-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  aria-invalid={Boolean(pwForm.formState.errors.accessCode)}
                  {...pwForm.register("accessCode")}
                  placeholder="6-digit code"
                  className="font-mono tracking-widest"
                />
                {pwForm.formState.errors.accessCode && (
                  <p className="text-xs text-rose-600">{pwForm.formState.errors.accessCode.message}</p>
                )}
                <p className="text-[11px] text-amber-800">
                  Enter the 6-digit temporary code generated by Admin for this password change.
                </p>
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPasswordTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={passwordSaving}>
                {passwordSaving ? "Resetting..." : "Reset Password"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Bulk CSV import */}
      <Dialog open={importOpen} onOpenChange={(open) => { setImportOpen(open); if (!open) resetImport(); }}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Bulk Import Users</DialogTitle>
            <DialogDescription>
              Upload a CSV with columns: name, email, password (optional), role (optional), classCode (optional), studentClass, year, semester, section, rollNo.
              Default role is STUDENT.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => downloadBlob(new Blob([CSV_TEMPLATE], { type: "text/csv;charset=utf-8" }), "users-template.csv")}
              >
                <Download className="h-4 w-4" /> Download CSV Template
              </Button>
              {csvFileName && (
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <FileSpreadsheet className="h-4 w-4" /> {csvFileName} ({parsedRows.length} rows)
                </span>
              )}
            </div>

            <div
              onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
                dragActive ? "border-primary bg-blue-50/50" : "border-slate-300 bg-slate-50/40"
              }`}
            >
              <Upload className="mb-2 h-8 w-8 text-muted-foreground" />
              <p className="text-sm font-medium">Drag & drop your CSV file here</p>
              <p className="mt-1 text-xs text-muted-foreground">or choose a file from your computer</p>
              <label className="mt-3 cursor-pointer">
                <Input
                  type="file"
                  accept=".csv,text/csv,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) readCsvFile(file);
                    e.target.value = "";
                  }}
                />
                <span className="inline-flex h-9 items-center rounded-md border border-input bg-card px-4 text-sm font-medium shadow-sm hover:bg-secondary">
                  Browse files
                </span>
              </label>
            </div>

            {importResult && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-3">
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {importResult.previewOnly ? "Valid rows" : "Imported"}:{" "}
                      {importResult.previewOnly
                        ? Math.max(0, csvValidation.validRows.length - importResult.failed)
                        : importResult.imported}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                    <XCircle className="h-4 w-4" />
                    <span>Failed: {importResult.failed}</span>
                  </div>
                </div>

                {importResult.errors.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Row-level errors</p>
                    <Table>
                      <thead className="bg-slate-50 text-xs uppercase text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 font-medium">CSV Row</th>
                          <th className="px-3 py-2 font-medium">Email</th>
                          <th className="px-3 py-2 font-medium">Error</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {importResult.errors.map((err, idx) => (
                          <tr key={`${err.row}-${idx}`}>
                            <td className="px-3 py-2">{err.row}</td>
                            <td className="px-3 py-2 text-xs">{err.email || "—"}</td>
                            <td className="px-3 py-2 text-xs text-rose-700">{err.error}</td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </div>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setImportOpen(false)}>
              Close
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={importBusy || csvValidation.validRows.length === 0}
              onClick={() => void runImport(true)}
            >
              Validate Preview
            </Button>
            <Button
              type="button"
              disabled={importBusy || csvValidation.validRows.length === 0}
              onClick={() => void runImport(false)}
            >
              {importBusy ? "Processing..." : "Confirm Import"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Generate 6-digit password code for Co-Admin */}
      <Dialog open={Boolean(codeDialogTarget)} onOpenChange={(open) => { if (!open) setCodeDialogTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Generate 6-Digit Password Code (for Co-Admin)</DialogTitle>
            <DialogDescription>
              Issue a one-time 6-digit code to {codeDialogTarget?.name} ({codeDialogTarget?.email}) for changing a Faculty / Student password.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {codeDialogError && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {codeDialogError}
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="code-target-user">Bind to Faculty / Student (optional)</Label>
              <Select
                id="code-target-user"
                value={codeTargetUserId}
                onChange={(e) => setCodeTargetUserId(e.target.value)}
              >
                <option value="">Any Faculty or Student (unbound code)</option>
                {targetOptions.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} · {userIdentifier(u) ?? u.email}
                  </option>
                ))}
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Leave unbound to allow one password change for any Faculty or Student, or lock it to a single account.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="code-ttl">Expires in</Label>
              <Select
                id="code-ttl"
                value={String(codeTtlMinutes)}
                onChange={(e) => setCodeTtlMinutes(Number(e.target.value))}
                className="sm:w-44"
              >
                <option value="1">1 minute</option>
                <option value="5">5 minutes</option>
                <option value="15">15 minutes</option>
                <option value="30">30 minutes</option>
                <option value="60">60 minutes</option>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCodeDialogTarget(null)}>
              Cancel
            </Button>
            <Button type="button" disabled={codeGenerating} onClick={() => void submitGenerateCode()}>
              {codeGenerating ? "Generating..." : "Generate Code"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* One-time plaintext code display */}
      <Dialog open={Boolean(issuedCode)} onOpenChange={(open) => { if (!open) setIssuedCode(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>6-Digit Password Code Generated</DialogTitle>
            <DialogDescription>
              For {issuedCode?.coAdminName ?? targetLabel(issuedCode?.issuedToCoAdminId ?? null)} ·{" "}
              {targetLabel(issuedCode?.targetUserId ?? null)}
            </DialogDescription>
          </DialogHeader>
          {issuedCode && (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-5 text-center">
                <p className="font-mono text-4xl font-bold tracking-[0.35em] text-slate-900">
                  {issuedCode.code}
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => void copySixDigitCode(issuedCode.code)}>
                    <Copy className="h-3.5 w-3.5" /> Copy Code
                  </Button>
                </div>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                <p className="font-semibold">This code is shown only once.</p>
                <p className="mt-0.5">
                  Only the last 4 digits are stored in history. Share it securely with the Co-Admin before it expires.
                </p>
              </div>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Clock className="h-3.5 w-3.5" /> Expires{" "}
                <DateText value={issuedCode.expiresAt} withTime /> ·{" "}
                <span className="font-mono font-semibold text-amber-700">
                  {formatCountdown(new Date(issuedCode.expiresAt).getTime() - now)}
                </span>
              </p>
            </div>
          )}
          <DialogFooter>
            <Button type="button" onClick={() => setIssuedCode(null)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function parseImportCsv(text: string): ImportCsvRow[] {
  const rows = parseCsv(text);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const idx = (...names: string[]) => headers.findIndex((h) => names.includes(h));
  const nameIdx = idx("name", "fullname");
  const emailIdx = idx("email", "emailaddress");
  if (nameIdx < 0 || emailIdx < 0) return [];

  const passwordIdx = idx("password", "pass");
  const roleIdx = idx("role");
  const classIdx = idx("classcode", "code");
  const studentClassIdx = idx("studentclass", "class", "branch");
  const yearIdx = idx("year");
  const semesterIdx = idx("semester", "sem");
  const sectionIdx = idx("section", "sec");
  const rollNoIdx = idx("rollno", "rollnumber", "roll");

  return rows
    .slice(1)
    .map((cells) => ({
      name: cells[nameIdx] ?? "",
      email: (cells[emailIdx] ?? "").toLowerCase(),
      ...(passwordIdx >= 0 && cells[passwordIdx] ? { password: cells[passwordIdx] } : {}),
      ...(roleIdx >= 0 && cells[roleIdx] ? { role: cells[roleIdx].toUpperCase() } : {}),
      ...(classIdx >= 0 && cells[classIdx] ? { classCode: cells[classIdx].toUpperCase() } : {}),
      ...(studentClassIdx >= 0 && cells[studentClassIdx] ? { studentClass: cells[studentClassIdx] } : {}),
      ...(yearIdx >= 0 && cells[yearIdx] ? { year: cells[yearIdx] } : {}),
      ...(semesterIdx >= 0 && cells[semesterIdx] ? { semester: cells[semesterIdx] } : {}),
      ...(sectionIdx >= 0 && cells[sectionIdx] ? { section: cells[sectionIdx] } : {}),
      ...(rollNoIdx >= 0 && cells[rollNoIdx] ? { rollNo: cells[rollNoIdx] } : {}),
    }))
    .filter((r) => r.name || r.email);
}

function validateCsvRows(rows: ImportCsvRow[]): {
  validRows: ImportCsvRow[];
  validRowLines: number[];
  errors: Array<{ row: number; email: string; error: string }>;
} {
  const validRows: ImportCsvRow[] = [];
  const validRowLines: number[] = [];
  const errors: Array<{ row: number; email: string; error: string }> = [];
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  rows.forEach((row, index) => {
    const problems: string[] = [];
    const line = index + 2;
    if (row.name.trim().length < 2) problems.push("Name must be at least 2 characters");
    if (!emailRegex.test(row.email)) problems.push("Invalid email address");
    if (row.password && row.password.length < 6) problems.push("Password too short");
    if (row.role && !["ADMIN", "FACULTY", "STUDENT"].includes(row.role)) {
      problems.push(`Invalid role "${row.role}"`);
    }
    if (problems.length) {
      errors.push({ row: line, email: row.email, error: problems.join("; ") });
    } else {
      validRows.push(row);
      validRowLines.push(line);
    }
  });

  return { validRows, validRowLines, errors };
}
