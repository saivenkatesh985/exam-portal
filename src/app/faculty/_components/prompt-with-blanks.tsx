import * as React from "react";

/** Renders a prompt containing {{blank}} placeholders as labeled segments. */
export function PromptWithBlanks({ prompt }: { prompt: string }) {
  const parts = prompt.split(/(\{\{\s*blank\s*\}\})/gi);
  return (
    <span className="whitespace-pre-wrap">
      {parts.map((part, idx) =>
        /^\{\{\s*blank\s*\}\}$/i.test(part) ? (
          <span
            key={idx}
            className="mx-1 inline-block rounded border border-dashed border-blue-400 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700"
          >
            blank
          </span>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </span>
  );
}
