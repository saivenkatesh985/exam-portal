"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

const LOGO_SOURCES = ["/images/mrdu-logo.png", "/images/images.jpeg", "/images/mrdu-logo.svg"];

/** White rounded institutional badge with the exact MRDU logo centered inside (never clipped). */
const SIZES = {
  sm: { tile: 44, image: 34 },
  md: { tile: 64, image: 48 },
  lg: { tile: 96, image: 74 },
};

export function UniversityLogo({
  size = "md",
  className,
  compact = false,
}: {
  size?: "sm" | "md" | "lg";
  className?: string;
  compact?: boolean;
}) {
  const [sourceIndex, setSourceIndex] = React.useState(0);
  const [failedAll, setFailedAll] = React.useState(false);
  const dims = SIZES[size];
  const src = LOGO_SOURCES[sourceIndex];

  const onError = () => {
    if (sourceIndex + 1 < LOGO_SOURCES.length) setSourceIndex(sourceIndex + 1);
    else setFailedAll(true);
  };

  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center rounded-2xl border border-[#6B2D2D]/35 bg-white p-1 shadow-md ring-1 ring-white/60",
        className
      )}
      style={{ width: dims.tile, height: dims.tile }}
      role="img"
      aria-label="Malla Reddy (MR) Deemed to be University"
    >
      {failedAll ? (
        <div className="flex flex-col items-center justify-center leading-none">
          <span className="font-black text-[#F05336]" style={{ fontSize: Math.round(dims.image * 0.4) }}>MR</span>
          {!compact && <span className="mt-0.5 text-[7px] font-bold text-[#13294B]">MRDU</span>}
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt="Malla Reddy (MR) Deemed to be University"
          width={dims.image}
          height={dims.image}
          onError={onError}
          className="object-contain"
          style={{ width: dims.image, height: dims.image }}
        />
      )}
    </div>
  );
}
