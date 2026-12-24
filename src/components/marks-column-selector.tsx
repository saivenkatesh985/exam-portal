"use client";

import * as React from "react";
import { Columns3, RotateCcw } from "lucide-react";
import { ALL_COLUMN_KEYS, ESSENTIAL_COLUMN_KEYS, EXPORT_COLUMNS } from "@/lib/exports";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function MarksColumnSelector({
  selected,
  onChange,
}: {
  selected: string[];
  onChange: (keys: string[]) => void;
}) {
  const [expanded, setExpanded] = React.useState(true);
  const selectedSet = React.useMemo(() => new Set(selected), [selected]);

  function toggle(key: string) {
    if (selectedSet.has(key)) onChange(selected.filter((k) => k !== key));
    else onChange(EXPORT_COLUMNS.filter((c) => selectedSet.has(c.key) || c.key === key).map((c) => c.key));
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Columns3 className="h-5 w-5 text-primary" />
            <div>
              <CardTitle className="text-base">Choose Report Columns</CardTitle>
              <CardDescription>
                Select the fields to include in CSV, Excel and PDF downloads ({selected.length} selected).
              </CardDescription>
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
            {expanded ? "Hide" : "Show"} columns
          </Button>
        </div>
      </CardHeader>
      {expanded && (
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => onChange(ESSENTIAL_COLUMN_KEYS)}>
              Essential (Roll No, Name, Exam, Marks, Grade, Date)
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => onChange(ALL_COLUMN_KEYS)}>
              All columns
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => onChange([])} disabled={selected.length === 0}>
              <RotateCcw className="h-3.5 w-3.5" /> Clear
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {EXPORT_COLUMNS.map((col) => {
              const checked = selectedSet.has(col.key);
              return (
                <label
                  key={col.key}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-2 text-xs transition",
                    checked ? "border-primary bg-blue-50/60 font-medium text-primary dark:bg-slate-800" : "bg-card hover:bg-secondary"
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(col.key)}
                    className="h-3.5 w-3.5 accent-primary"
                    aria-label={`Include ${col.label}`}
                  />
                  <span className="truncate">{col.label}</span>
                </label>
              );
            })}
          </div>
          {selected.length === 0 && (
            <p className="text-xs text-destructive">Select at least one column before downloading.</p>
          )}
        </CardContent>
      )}
    </Card>
  );
}
