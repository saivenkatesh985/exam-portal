"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, Columns3, RotateCcw, Search } from "lucide-react";
import {
  DEFAULT_REPORT_COLUMN_KEYS,
  REPORT_CATEGORIES,
  REPORT_COLUMNS,
  REPORT_COLUMN_KEYS,
  defaultReportColumns,
  sanitizeColumnOrder,
  type ReportColumnCategory,
  type ReportColumnKey,
} from "@/lib/report-columns";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type CategoryFilter = "All" | ReportColumnCategory;

/** Searchable, categorized Report Columns & Order picker with Move Up/Down and persistence via onChange. */
export function ReportColumnsPicker({
  columns,
  onChange,
}: {
  columns: ReportColumnKey[];
  onChange: (keys: ReportColumnKey[]) => void;
}) {
  const [search, setSearch] = React.useState("");
  const [category, setCategory] = React.useState<CategoryFilter>("All");
  const selected = React.useMemo(() => new Set(sanitizeColumnOrder(columns)), [columns]);

  const available = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return REPORT_COLUMN_KEYS.filter((key) => {
      const def = REPORT_COLUMNS[key];
      if (category !== "All" && def.category !== category) return false;
      if (q && !`${def.label} ${def.key} ${def.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [search, category]);

  const toggle = (key: ReportColumnKey) => {
    if (REPORT_COLUMNS[key].mandatory) return;
    onChange(sanitizeColumnOrder(selected.has(key) ? columns.filter((k) => k !== key) : [...columns, key]));
  };

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= columns.length) return;
    const next = [...columns];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(sanitizeColumnOrder(next));
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Columns3 className="h-5 w-5 text-primary" />
            <div>
              <CardTitle className="text-base">Report Columns &amp; Order</CardTitle>
              <CardDescription>
                {REPORT_COLUMN_KEYS.length} available columns · search, filter by category, and set the exact order for table and exports.
              </CardDescription>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" variant="outline" size="sm" onClick={() => onChange([...DEFAULT_REPORT_COLUMN_KEYS])}>
              <RotateCcw className="h-3.5 w-3.5" /> Reset Default
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => onChange(sanitizeColumnOrder(REPORT_COLUMN_KEYS))}>
              Select All
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange(defaultReportColumns().slice(0, 1))}>
              Clear Optional
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search columns..."
              aria-label="Search report columns"
              className="h-9 pl-8"
            />
          </div>
          {(["All", ...REPORT_CATEGORIES] as CategoryFilter[]).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition",
                category === cat
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : "bg-card text-muted-foreground hover:bg-secondary"
              )}
            >
              {cat}
            </button>
          ))}
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Active columns (in export order · {columns.length})
          </p>
          <div className="space-y-1.5">
            {columns.map((key, index) => {
              const def = REPORT_COLUMNS[key];
              return (
                <div key={key} className="flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-xs">
                  <input
                    type="checkbox"
                    checked
                    disabled={def.mandatory}
                    onChange={() => toggle(key)}
                    aria-label={`Include ${def.label}`}
                    className="h-3.5 w-3.5 accent-primary"
                  />
                  <span className="w-6 text-center font-mono text-[11px] text-muted-foreground">{index + 1}</span>
                  <span className="flex-1 font-medium">{def.label}</span>
                  <span className="text-[10px] text-muted-foreground">{def.category}</span>
                  {def.mandatory && <span className="text-[10px] text-muted-foreground">Mandatory</span>}
                  <Button type="button" variant="ghost" size="sm" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Move ${def.label} up`} className="h-7 w-7 p-0">
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button type="button" variant="ghost" size="sm" disabled={index === columns.length - 1} onClick={() => move(index, 1)} aria-label={`Move ${def.label} down`} className="h-7 w-7 p-0">
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                </div>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Available columns ({available.length})
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {available.map((key) => {
              const def = REPORT_COLUMNS[key];
              const checked = selected.has(key);
              return (
                <label
                  key={key}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-2 text-xs transition",
                    checked ? "border-primary bg-blue-50/60 font-medium text-primary dark:bg-slate-800" : "bg-card hover:bg-secondary"
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={def.mandatory}
                    onChange={() => toggle(key)}
                    className="h-3.5 w-3.5 accent-primary"
                    aria-label={`Include ${def.label}`}
                  />
                  <span className="min-w-0 flex-1 truncate" title={`${def.label} (${def.category})`}>{def.label}</span>
                </label>
              );
            })}
            {available.length === 0 && <p className="text-xs text-muted-foreground">No columns match your filter.</p>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
