"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { getSettingsAction } from "@/app/(user)/actions/settings";

interface LogoProps {
  /** Visual size of the brand logo. */
  size?: "sm" | "md" | "lg";
  /** Use light styling for dark backgrounds (e.g. footer). */
  variant?: "default" | "light";
  /** Show the "Online Store" tagline under the fallback wordmark when no logo image is configured. */
  showTagline?: boolean;
  /** Render as a link to the home page. */
  href?: string | null;
  /** Optional custom logo URL from Store Settings (`logo_url`). */
  logoUrl?: string | null;
  /** Optional custom store name from Store Settings (`store_name`). */
  storeName?: string | null;
  className?: string;
}

const SIZES = {
  sm: {
    image: "h-7 md:h-8 w-auto max-w-[150px]",
    skeleton: "h-7 md:h-8 w-28",
    mark: "w-8 h-8 text-base rounded-lg",
    word: "text-lg",
  },
  md: {
    image: "h-9 sm:h-10 md:h-11 w-auto max-w-[165px] sm:max-w-[195px] md:max-w-[215px]",
    skeleton: "h-9 sm:h-10 md:h-11 w-36 sm:w-40",
    mark: "w-9 h-9 md:w-10 md:h-10 text-lg md:text-xl rounded-xl",
    word: "text-xl md:text-2xl",
  },
  lg: {
    image: "h-12 md:h-14 w-auto max-w-[240px]",
    skeleton: "h-12 md:h-14 w-48",
    mark: "w-11 h-11 text-2xl rounded-xl",
    word: "text-2xl md:text-3xl",
  },
} as const;

type CachedBranding = {
  logoUrl: string | null;
  storeName: string | null;
};

let cachedBranding: CachedBranding | null = null;
let brandingPromise: Promise<CachedBranding> | null = null;

function loadStoreBranding(): Promise<CachedBranding> {
  if (cachedBranding) return Promise.resolve(cachedBranding);
  if (!brandingPromise) {
    brandingPromise = getSettingsAction()
      .then((res) => {
        const data: CachedBranding = {
          logoUrl: res.success && res.data?.logo_url ? res.data.logo_url : null,
          storeName: res.success && res.data?.store_name ? res.data.store_name : null,
        };
        cachedBranding = data;
        return data;
      })
      .catch(() => ({ logoUrl: null, storeName: null }));
  }
  return brandingPromise;
}

/**
 * Single source of truth for the storefront brand logo.
 * Renders the uploaded store logo image without extra text when configured,
 * falling back to the wordmark only if no store logo is available.
 */
export const Logo: React.FC<LogoProps> = ({
  size = "md",
  variant = "default",
  showTagline = false,
  href = "/",
  logoUrl,
  storeName,
  className,
}) => {
  const hasExplicitLogoProp = logoUrl !== undefined;
  const [fetched, setFetched] = useState<CachedBranding | null>(cachedBranding);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    if (hasExplicitLogoProp || fetched) return;
    let active = true;
    loadStoreBranding().then((data) => {
      if (active) setFetched(data);
    });
    return () => {
      active = false;
    };
  }, [hasExplicitLogoProp, fetched]);

  const resolvedLogoUrl = hasExplicitLogoProp ? logoUrl : fetched?.logoUrl ?? null;
  const resolvedStoreName = storeName || fetched?.storeName || "Nogod Bazar";
  const isResolving = !hasExplicitLogoProp && fetched === null;
  const s = SIZES[size];

  let content: React.ReactNode;

  if (resolvedLogoUrl && !imgFailed) {
    const imgEl = (
      <img
        src={resolvedLogoUrl}
        alt={resolvedStoreName}
        onError={() => setImgFailed(true)}
        className={cn(
          "object-contain shrink-0 transition-transform group-hover:scale-[1.02]",
          s.image
        )}
      />
    );

    content =
      variant === "light" ? (
        <span className="inline-flex items-center rounded-xl bg-white px-3 py-1.5 shadow-xs">
          {imgEl}
        </span>
      ) : (
        imgEl
      );
  } else if (isResolving) {
    content = (
      <span
        aria-label={resolvedStoreName}
        className={cn(
          "block rounded-lg animate-pulse",
          variant === "light" ? "bg-slate-800" : "bg-slate-100",
          s.skeleton
        )}
      />
    );
  } else {
    content = (
      <>
        <span
          aria-hidden="true"
          className={cn(
            "flex items-center justify-center shrink-0 bg-gradient-to-br from-brand-400 to-brand-600 text-white font-extrabold shadow-sm shadow-brand-500/25 transition-transform group-hover:scale-105",
            s.mark
          )}
        >
          N
        </span>
        <span className="flex flex-col">
          <span className={cn("flex items-baseline leading-none font-extrabold tracking-tight", s.word)}>
            <span className={variant === "light" ? "text-white" : "text-ink"}>nogod</span>
            <span className="text-primary ml-0.5">bazar</span>
          </span>
          {showTagline && (
            <span className="hidden sm:block text-[10px] font-semibold tracking-[0.14em] uppercase mt-1 text-slate-400">
              Online Store
            </span>
          )}
        </span>
      </>
    );
  }

  const classes = cn("inline-flex items-center gap-2 group select-none shrink-0", className);

  if (href === null) {
    return <span className={classes}>{content}</span>;
  }

  return (
    <Link href={href} className={classes} aria-label={`${resolvedStoreName} home`}>
      {content}
    </Link>
  );
};
