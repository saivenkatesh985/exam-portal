"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

const LOGO_SOURCES = ["/images/mrdu-logo.png", "/images/mrdu-logo.svg"];

type LogoSize = "header" | "sidebar" | "gate" | "sm" | "md" | "lg";

const TILE_CLASSES: Record<LogoSize, string> = {
  header: "w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl shadow-xs",
  sidebar: "w-10 h-10 rounded-lg shadow-xs",
  gate: "w-14 h-14 rounded-2xl shadow-md",
  sm: "w-10 h-10 rounded-lg shadow-xs",
  md: "w-12 h-12 rounded-xl shadow-xs",
  lg: "w-14 h-14 rounded-2xl shadow-md",
};

const IMAGE_CLASSES: Record<LogoSize, string> = {
  header: "w-[26px] h-[26px] sm:w-8 sm:h-8",
  sidebar: "w-8 h-8",
  gate: "w-11 h-11",
  sm: "w-8 h-8",
  md: "w-10 h-10",
  lg: "w-11 h-11",
};

/** Exact MRDU institutional crest from /images/mrdu-logo.png — never a monogram substitution. */
export function UniversityLogo({
  size = "header",
  className,
}: {
  size?: LogoSize;
  className?: string;
}) {
  const [sourceIndex, setSourceIndex] = React.useState(0);
  const [failedAll, setFailedAll] = React.useState(false);
  const src = LOGO_SOURCES[sourceIndex];

  const onError = () => {
    if (sourceIndex + 1 < LOGO_SOURCES.length) setSourceIndex(sourceIndex + 1);
    else setFailedAll(true);
  };

  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center bg-white object-contain",
        TILE_CLASSES[size],
        className
      )}
      role="img"
      aria-label="Malla Reddy (MR) Deemed to be University"
    >
      {failedAll ? null : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt="Malla Reddy University Logo"
          onError={onError}
          className={cn("object-contain", IMAGE_CLASSES[size])}
        />
      )}
    </div>
  );
}
