"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, Columns3, RotateCcw } from "lucide-react";
import {
  DEFAULT_REPORT_COLUMN_KEYS,
  OPTIONAL_REPORT_COLUMN_KEYS,
  REPORT_COLUMNS,
  type ReportColumnKey,
} from "@/lib/report-columns";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Order-wise report column picker: checkboxes, Move Up / Move Down, Reset Default. */
export function ReportColumnsPicker({
  columns,
  onChange,
}: {
  columns: ReportColumnKey[];
  onChange: (keys: ReportColumnKey[]) => void;
}) {
  const selected = React.useMemo(() => new Set(columns), [columns]);

  const toggle = (key: ReportColumnKey) => {
    if (REPORT_COLUMNS[key].mandatory) return;
    onChange(selected.has(key) ? columns.filter((k) => k !== key) : [...columns, key]);
  };

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= columns.length) return;
    const next = [...columns];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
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
                Check columns and use Move Up / Move Down to set the exact order for the report table and CSV, XLSX, PDF exports.
              </CardDescription>
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => onChange([...DEFAULT_REPORT_COLUMN_KEYS])}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset Default
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Active columns (in order)</p>
          <div className="space-y-1.5">
            {columns.map((key, index) => {
              const def = REPORT_COLUMNS[key];
              return (
                <div
                  key={key}
                  className="flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-xs"
                >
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
                  {def.mandatory && <span className="text-[10px] text-muted-foreground">Mandatory</span>}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                    aria-label={`Move ${def.label} up`}
                    title="Move Up"
                    className="h-7 w-7 p-0"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={index === columns.length - 1}
                    onClick={() => move(index, 1)}
                    aria-label={`Move ${def.label} down`}
                    title="Move Down"
                    className="h-7 w-7 p-0"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </Button>
                </div>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Available columns</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {OPTIONAL_REPORT_COLUMN_KEYS.map((key) => {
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
                    onChange={() => toggle(key)}
                    className="h-3.5 w-3.5 accent-primary"
                    aria-label={`Include ${def.label}`}
                  />
                  <span className="truncate">{def.label}</span>
                </label>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
