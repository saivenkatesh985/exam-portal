"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

const PRIMARY_LOGO = "/images/mrdu-logo.png";
const FALLBACK_LOGO = "/images/mrdu-logo.svg";

const SIZES = {
  sm: { width: 44, height: 46 },
  md: { width: 64, height: 67 },
  lg: { width: 96, height: 100 },
};

/** MRDU institutional logo. Uses public/images/mrdu-logo.png when present, then the bundled SVG, then a monogram. */
export function UniversityLogo({
  size = "md",
  className,
  compact = false,
}: {
  size?: "sm" | "md" | "lg";
  className?: string;
  /** compact hides the text below the monogram in the final fallback. */
  compact?: boolean;
}) {
  const [src, setSrc] = React.useState(PRIMARY_LOGO);
  const [failedAll, setFailedAll] = React.useState(false);
  const dims = typeof size === "object" ? size : SIZES[size];

  const onError = () => {
    if (src === PRIMARY_LOGO) setSrc(FALLBACK_LOGO);
    else setFailedAll(true);
  };

  if (failedAll) {
    return (
      <div
        className={cn("flex flex-col items-center justify-center rounded-lg bg-white text-[#13294B]", className)}
        style={{ width: dims.width, height: dims.height }}
        aria-label="Malla Reddy (MR) Deemed to be University"
        role="img"
      >
        <span className="font-black leading-none text-[#F05336]" style={{ fontSize: Math.round(dims.width * 0.42) }}>MR</span>
        {!compact && <span className="mt-0.5 text-[7px] font-bold tracking-tight">MRDU</span>}
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt="Malla Reddy (MR) Deemed to be University"
      width={dims.width}
      height={dims.height}
      onError={onError}
      className={cn("shrink-0 rounded-lg bg-white object-contain", className)}
      style={{ width: dims.width, height: dims.height }}
    />
  );
}
