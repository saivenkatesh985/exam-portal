"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import {
  School,
  Plus,
  Pencil,
  Trash2,
  UserPlus,
  UserMinus,
  X,
  RefreshCw,
  AlertTriangle,
  BookOpen,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { PageHeader } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { EmptyState, Skeleton } from "@/components/ui/misc";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ClassRow, UserRow } from "@/app/admin/_shared";

const classSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  code: z.string().trim().min(2, "Code must be at least 2 characters").max(40),
  description: z.string().trim().max(500).optional(),
  facultyIds: z.array(z.string()),
  studentIds: z.array(z.string()),
});
type ClassFormValues = z.infer<typeof classSchema>;

type EnrollRole = "STUDENT" | "FACULTY";
type EnrollMode = "add" | "remove";

interface EnrollDialogState {
  classId: string;
  className: string;
  role: EnrollRole;
  mode: EnrollMode;
}

export default function AdminClassesPage() {
  const [classes, setClasses] = React.useState<ClassRow[]>([]);
  const [allUsers, setAllUsers] = React.useState<UserRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ClassRow | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [enrollDialog, setEnrollDialog] = React.useState<EnrollDialogState | null>(null);
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [enrollBusy, setEnrollBusy] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<ClassRow | null>(null);
  const [deleteBusy, setDeleteBusy] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [classRows, usersResult] = await Promise.all([
        apiFetch<ClassRow[]>("/api/classes"),
        apiFetch<{ users: UserRow[] }>("/api/users"),
      ]);
      setClasses(classRows);
      setAllUsers(usersResult.users);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load classes";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const form = useForm<ClassFormValues>({
    resolver: zodResolver(classSchema),
    defaultValues: { name: "", code: "", description: "", facultyIds: [], studentIds: [] },
  });
  const selectedFaculty = form.watch("facultyIds");
  const selectedStudents = form.watch("studentIds");

  const openCreate = () => {
    setEditing(null);
    form.reset({ name: "", code: "", description: "", facultyIds: [], studentIds: [] });
    setFormOpen(true);
  };

  const openEdit = (cls: ClassRow) => {
    setEditing(cls);
    form.reset({
      name: cls.name,
      code: cls.code,
      description: cls.description ?? "",
      facultyIds: cls.enrollments.filter((e) => e.roleInClass === "FACULTY").map((e) => e.user.id),
      studentIds: cls.enrollments.filter((e) => e.roleInClass === "STUDENT").map((e) => e.user.id),
    });
    setFormOpen(true);
  };

  const toggleFormSelection = (field: "facultyIds" | "studentIds", id: string) => {
    const current = form.getValues(field);
    form.setValue(field, current.includes(id) ? current.filter((x) => x !== id) : [...current, id], {
      shouldValidate: true,
    });
  };

  const submitClass = async (values: ClassFormValues) => {
    setSaving(true);
    try {
      if (editing) {
        await apiFetch(`/api/classes/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: values.name,
            code: values.code.toUpperCase(),
            description: values.description || null,
            facultyIds: values.facultyIds,
          }),
        });
        toast.success(`Updated ${values.name}`);
      } else {
        await apiFetch("/api/classes", {
          method: "POST",
          body: JSON.stringify({
            name: values.name,
            code: values.code.toUpperCase(),
            description: values.description || null,
            facultyIds: values.facultyIds,
            studentIds: values.studentIds,
          }),
        });
        toast.success(`Created ${values.name}`);
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save class");
    } finally {
      setSaving(false);
    }
  };

  const openEnroll = (cls: ClassRow, role: EnrollRole, mode: EnrollMode) => {
    setEnrollDialog({ classId: cls.id, className: cls.name, role, mode });
    setSelectedIds([]);
  };

  const submitEnrollment = async () => {
    if (!enrollDialog || selectedIds.length === 0) return;
    setEnrollBusy(true);
    try {
      await apiFetch(`/api/classes/${enrollDialog.classId}/enroll`, {
        method: enrollDialog.mode === "add" ? "POST" : "DELETE",
        body: JSON.stringify({ userIds: selectedIds, roleInClass: enrollDialog.role }),
      });
      toast.success(
        `${enrollDialog.mode === "add" ? "Enrolled" : "Removed"} ${selectedIds.length} ${enrollDialog.role.toLowerCase()}(s)`
      );
      setEnrollDialog(null);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update enrollment");
    } finally {
      setEnrollBusy(false);
    }
  };

  const removeSingleMember = async (cls: ClassRow, userId: string, role: EnrollRole, name: string) => {
    try {
      await apiFetch(`/api/classes/${cls.id}/enroll`, {
        method: "DELETE",
        body: JSON.stringify({ userIds: [userId], roleInClass: role }),
      });
      toast.success(`Removed ${name} from ${cls.name}`);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove member");
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      await apiFetch(`/api/classes/${deleteTarget.id}`, { method: "DELETE" });
      toast.success(`Deleted ${deleteTarget.name}`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete class");
    } finally {
      setDeleteBusy(false);
    }
  };

  const facultyCandidates = allUsers.filter((u) => u.role === "FACULTY" && u.isActive);
  const studentCandidates = allUsers.filter((u) => u.role === "STUDENT" && u.isActive);

  const enrollCandidates = React.useMemo(() => {
    if (!enrollDialog) return [];
    const cls = classes.find((c) => c.id === enrollDialog.classId);
    const enrolledIds = new Set(
      (cls?.enrollments ?? [])
        .filter((e) => e.roleInClass === enrollDialog.role)
        .map((e) => e.user.id)
    );
    const pool = allUsers.filter(
      (u) => u.isActive && u.role === (enrollDialog.role === "FACULTY" ? "FACULTY" : "STUDENT")
    );
    return enrollDialog.mode === "add" ? pool.filter((u) => !enrolledIds.has(u.id)) : pool.filter((u) => enrolledIds.has(u.id));
  }, [enrollDialog, classes, allUsers]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Branches &amp; Sections"
        description="Manage MRDU branches, sections, and assign faculty and students."
        actions={
          <>
            <Button variant="outline" onClick={() => void loadData()}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> New Branch &amp; Section
            </Button>
          </>
        }
      />

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-72" />
          ))}
        </div>
      ) : error ? (
        <EmptyState title="Unable to load branches &amp; sections" description={error} icon={<AlertTriangle className="h-8 w-8" />} />
      ) : classes.length === 0 ? (
        <EmptyState title="No branches &amp; sections yet" description="Create your first branch &amp; section to start enrolling users." icon={<School className="h-8 w-8" />} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {classes.map((cls) => {
            const faculty = cls.enrollments.filter((e) => e.roleInClass === "FACULTY");
            const students = cls.enrollments.filter((e) => e.roleInClass === "STUDENT");
            return (
              <Card key={cls.id} className="flex flex-col">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-lg">{cls.name}</CardTitle>
                        <Badge variant="info">{cls.code}</Badge>
                      </div>
                      <CardDescription className="mt-1">
                        {cls.description || "No description provided."}
                      </CardDescription>
                    </div>
                    <Badge variant="secondary" className="shrink-0">
                      <BookOpen className="mr-1 h-3 w-3" /> {cls._count.exams} exams
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="flex-1 space-y-4">
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Faculty ({faculty.length})
                      </p>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openEnroll(cls, "FACULTY", "add")}>
                          <UserPlus className="h-3.5 w-3.5" /> Add
                        </Button>
                        {faculty.length > 0 && (
                          <Button variant="ghost" size="sm" onClick={() => openEnroll(cls, "FACULTY", "remove")}>
                            <UserMinus className="h-3.5 w-3.5" /> Remove
                          </Button>
                        )}
                      </div>
                    </div>
                    {faculty.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No faculty assigned</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {faculty.map((member) => (
                          <span
                            key={member.id}
                            className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700"
                          >
                            {member.user.name}
                            <button
                              type="button"
                              aria-label={`Remove ${member.user.name}`}
                              className="rounded-full hover:text-rose-700"
                              onClick={() => void removeSingleMember(cls, member.user.id, "FACULTY", member.user.name)}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Students ({students.length})
                      </p>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openEnroll(cls, "STUDENT", "add")}>
                          <UserPlus className="h-3.5 w-3.5" /> Add
                        </Button>
                        {students.length > 0 && (
                          <Button variant="ghost" size="sm" onClick={() => openEnroll(cls, "STUDENT", "remove")}>
                            <UserMinus className="h-3.5 w-3.5" /> Remove
                          </Button>
                        )}
                      </div>
                    </div>
                    {students.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No students enrolled</p>
                    ) : (
                      <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                        {students.map((member) => (
                          <span
                            key={member.id}
                            className="inline-flex items-center gap-1 rounded-full border bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700"
                          >
                            {member.user.name}
                            <button
                              type="button"
                              aria-label={`Remove ${member.user.name}`}
                              className="rounded-full hover:text-rose-700"
                              onClick={() => void removeSingleMember(cls, member.user.id, "STUDENT", member.user.name)}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </CardContent>
                <div className="flex items-center justify-end gap-2 border-t px-5 py-3">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(cls)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button variant="ghost" size="sm" className="text-rose-600 hover:text-rose-700" onClick={() => setDeleteTarget(cls)}>
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit class */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Branch & Section" : "Create Branch & Section"}</DialogTitle>
            <DialogDescription>
              {editing ? "Update branch/section details and assigned faculty." : "Create a branch & section and optionally enroll users now."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(submitClass)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="class-name">Branch &amp; Section name</Label>
                <Input id="class-name" {...form.register("name")} placeholder="CSE - Section A" />
                {form.formState.errors.name && (
                  <p className="text-xs text-rose-600">{form.formState.errors.name.message}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="class-code">Code</Label>
                <Input id="class-code" {...form.register("code")} placeholder="CSE-A" className="uppercase" />
                {form.formState.errors.code && (
                  <p className="text-xs text-rose-600">{form.formState.errors.code.message}</p>
                )}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="class-description">Description</Label>
              <Textarea id="class-description" rows={2} {...form.register("description")} placeholder="Optional description" />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>Faculty</Label>
                <span className="text-xs text-muted-foreground">{selectedFaculty.length} selected</span>
              </div>
              <div className="max-h-32 space-y-1 overflow-y-auto rounded-md border p-2">
                {facultyCandidates.map((user) => (
                  <label key={user.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-slate-300"
                      checked={selectedFaculty.includes(user.id)}
                      onChange={() => toggleFormSelection("facultyIds", user.id)}
                    />
                    <span className="flex-1">{user.name}</span>
                    <span className="text-xs text-muted-foreground">{user.email}</span>
                  </label>
                ))}
                {facultyCandidates.length === 0 && (
                  <p className="p-2 text-xs text-muted-foreground">No faculty accounts available.</p>
                )}
              </div>
            </div>

            {!editing && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label>Students</Label>
                  <span className="text-xs text-muted-foreground">{selectedStudents.length} selected</span>
                </div>
                <div className="max-h-32 space-y-1 overflow-y-auto rounded-md border p-2">
                  {studentCandidates.map((user) => (
                    <label key={user.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded border-slate-300"
                        checked={selectedStudents.includes(user.id)}
                        onChange={() => toggleFormSelection("studentIds", user.id)}
                      />
                      <span className="flex-1">{user.name}</span>
                      <span className="text-xs text-muted-foreground">{user.email}</span>
                    </label>
                  ))}
                  {studentCandidates.length === 0 && (
                    <p className="p-2 text-xs text-muted-foreground">No student accounts available.</p>
                  )}
                </div>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : editing ? "Save Changes" : "Create Class"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Enroll / Remove multi-select */}
      <Dialog open={Boolean(enrollDialog)} onOpenChange={(open) => !open && setEnrollDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {enrollDialog?.mode === "add" ? "Enroll" : "Remove"} {enrollDialog?.role === "FACULTY" ? "Faculty" : "Students"}
            </DialogTitle>
            <DialogDescription>
              {enrollDialog?.mode === "add" ? "Add" : "Remove"} users for {enrollDialog?.className}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Select users</Label>
              <div className="flex gap-2 text-xs">
                <button type="button" className="text-primary hover:underline" onClick={() => setSelectedIds(enrollCandidates.map((u) => u.id))}>
                  Select all
                </button>
                <button type="button" className="text-primary hover:underline" onClick={() => setSelectedIds([])}>
                  Clear
                </button>
              </div>
            </div>
            <div className="max-h-64 space-y-1 overflow-y-auto rounded-md border p-2">
              {enrollCandidates.map((user) => (
                <label key={user.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-slate-50">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300"
                    checked={selectedIds.includes(user.id)}
                    onChange={() =>
                      setSelectedIds((prev) =>
                        prev.includes(user.id) ? prev.filter((id) => id !== user.id) : [...prev, user.id]
                      )
                    }
                  />
                  <span className="flex-1 font-medium">{user.name}</span>
                  <span className="text-xs text-muted-foreground">{user.email}</span>
                </label>
              ))}
              {enrollCandidates.length === 0 && (
                <p className="p-3 text-center text-xs text-muted-foreground">
                  No {enrollDialog?.role === "FACULTY" ? "faculty" : "students"} available for this action.
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEnrollDialog(null)}>
              Cancel
            </Button>
            <Button
              variant={enrollDialog?.mode === "remove" ? "destructive" : "default"}
              disabled={enrollBusy || selectedIds.length === 0}
              onClick={() => void submitEnrollment()}
            >
              {enrollBusy
                ? "Processing..."
                : enrollDialog?.mode === "add"
                  ? `Enroll (${selectedIds.length})`
                  : `Remove (${selectedIds.length})`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Class</DialogTitle>
            <DialogDescription>
              Delete {deleteTarget?.name} ({deleteTarget?.code})? Exams belonging to this class will be unlinked.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={deleteBusy} onClick={() => void confirmDelete()}>
              {deleteBusy ? "Deleting..." : "Delete Class"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
