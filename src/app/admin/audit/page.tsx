"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ShieldCheck, Search, RefreshCw, AlertTriangle, ChevronDown, ChevronUp } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { PageHeader, DateText } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { EmptyState, Skeleton, Table } from "@/components/ui/misc";
import { describeJson, type AuditLogRow } from "@/app/admin/_shared";

const actionVariant = (action: string): "success" | "warning" | "danger" | "info" | "secondary" => {
  if (action.includes("DELETE") || action.includes("DEACTIVATE") || action.includes("UNPUBLISH") || action.includes("LOCK") && !action.includes("UNLOCK")) {
    return "danger";
  }
  if (action.includes("RESET") || action.includes("OVERRIDE") || action.includes("ENROLLMENT")) return "warning";
  if (action.includes("CREATE") || action.includes("IMPORT") || action.includes("PUBLISH") || action.includes("UNLOCK") || action.includes("REACTIVATE")) {
    return "success";
  }
  return "info";
};

export default function AdminAuditPage() {
  const router = useRouter();
  const [logs, setLogs] = React.useState<AuditLogRow[]>([]);
  const [limit, setLimit] = React.useState("50");
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set());

  React.useEffect(() => {
    void apiFetch<{ user: { adminLevel?: string | null } }>("/api/auth/me", { silent: true })
      .then((res) => {
        if (res.user?.adminLevel === "CO_ADMIN") router.replace("/admin/dashboard");
      })
      .catch(() => {});
  }, [router]);

  const loadLogs = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setLogs(await apiFetch<AuditLogRow[]>(`/api/audit-logs?limit=${limit}`));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to load audit logs";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [limit]);

  React.useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const toggleDetails = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const q = search.trim().toLowerCase();
  const filtered = q
    ? logs.filter(
        (log) =>
          log.action.toLowerCase().includes(q) ||
          log.actor.name.toLowerCase().includes(q) ||
          log.actor.email.toLowerCase().includes(q) ||
          log.targetType.toLowerCase().includes(q) ||
          log.targetId.toLowerCase().includes(q) ||
          (log.reason ?? "").toLowerCase().includes(q)
      )
    : logs;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Log"
        description="Immutable history of administrative actions, mark overrides and enrollment changes."
        actions={
          <Button variant="outline" onClick={() => void loadLogs()}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search audit logs"
              className="pl-9"
              placeholder="Search action, actor, target or reason..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select aria-label="Log limit" className="sm:w-40" value={limit} onChange={(e) => setLimit(e.target.value)}>
            <option value="50">Latest 50</option>
            <option value="100">Latest 100</option>
            <option value="200">Latest 200</option>
          </Select>
        </CardContent>
      </Card>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : error ? (
        <EmptyState title="Unable to load audit log" description={error} icon={<AlertTriangle className="h-8 w-8" />} />
      ) : filtered.length === 0 ? (
        <EmptyState title="No audit entries" description="Administrative actions will be recorded here." icon={<ShieldCheck className="h-8 w-8" />} />
      ) : (
        <Table>
          <thead className="bg-slate-50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Timestamp</th>
              <th className="px-4 py-3 font-medium">Actor</th>
              <th className="px-4 py-3 font-medium">Action</th>
              <th className="px-4 py-3 font-medium">Target</th>
              <th className="px-4 py-3 font-medium">Reason</th>
              <th className="px-4 py-3 text-right font-medium">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {filtered.map((log) => {
              const isOpen = expanded.has(log.id);
              return (
                <React.Fragment key={log.id}>
                  <tr className="align-top hover:bg-slate-50/70">
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                      <DateText value={log.createdAt} withTime />
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{log.actor.name}</p>
                      <p className="text-xs text-muted-foreground">{log.actor.email}</p>
                      <Badge variant="outline" className="mt-1">{log.actor.role}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={actionVariant(log.action)}>{log.action.replace(/_/g, " ")}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium">{log.targetType}</p>
                      <p className="max-w-[160px] truncate text-muted-foreground" title={log.targetId}>
                        {log.targetId}
                      </p>
                    </td>
                    <td className="px-4 py-3 max-w-xs text-xs text-slate-700">
                      {log.reason || <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button variant="ghost" size="sm" onClick={() => toggleDetails(log.id)}>
                        {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        {isOpen ? "Hide" : "Details"}
                      </Button>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="bg-slate-50/80">
                      <td colSpan={6} className="px-4 py-3">
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Event details
                        </p>
                        <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-md border bg-white p-3 text-xs text-slate-700">
                          {describeJson(log.details)}
                        </pre>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </Table>
      )}

      <p className="text-xs text-muted-foreground">Showing {filtered.length} of {logs.length} loaded entries</p>
    </div>
  );
}
