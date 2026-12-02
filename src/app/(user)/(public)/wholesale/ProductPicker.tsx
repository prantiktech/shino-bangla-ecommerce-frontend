"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Loader2, Plus, Search, X } from "lucide-react";
import { getProductSuggestAction } from "@/app/(user)/actions/products";
import { imageSrc, type ImageLike } from "@/lib/utils/image";

export interface PickedProduct {
  id: number;
  name: string;
  image: ImageLike;
}

/**
 * Search the shop's products and pick several for a B2B request. Uses the same quick search as the
 * header (`GET /products/suggest`, up to 8 matches). Product only: no size or quantity.
 */
export function ProductPicker({
  id,
  picked,
  onChange,
  max = 20,
  error,
}: {
  id: string;
  picked: PickedProduct[];
  onChange: (products: PickedProduct[]) => void;
  max?: number;
  error?: string;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickedProduct[]>([]);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const term = query.trim();
  const full = picked.length >= max;

  useEffect(() => {
    if (term.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      const res = await getProductSuggestAction(term).catch(() => null);
      if (cancelled) return;
      setSearching(false);
      setResults(res?.success ? res.data.products.map((p) => ({ id: p.id, name: p.name, image: p.image })) : []);
      setActive(0);
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [term]);

  const shown = term.length < 2 ? [] : results;
  const isPicked = (p: PickedProduct) => picked.some((x) => x.id === p.id);

  const add = (p: PickedProduct) => {
    if (isPicked(p) || full) return;
    onChange([...picked, p]);
    setQuery("");
    setResults([]);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || shown.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, shown.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      // Pick the highlighted match instead of submitting the form.
      e.preventDefault();
      add(shown[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
        <input
          id={id}
          type="search"
          role="combobox"
          aria-expanded={open && shown.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-invalid={!!error}
          autoComplete="off"
          value={query}
          disabled={full}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKeyDown}
          placeholder={full ? `You can pick up to ${max} products` : "Search products, e.g. fire extinguisher"}
          className="w-full h-11 pl-10 pr-10 rounded-xl border border-slate-200 bg-slate-50/60 text-sm placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-4 focus:ring-primary/10 aria-[invalid=true]:border-rose-400 disabled:opacity-60"
        />
        {searching && <Loader2 className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 animate-spin" />}

        {open && term.length >= 2 && !searching && (
          <ul
            id={`${id}-list`}
            ref={listRef}
            role="listbox"
            className="absolute z-20 mt-1.5 w-full max-h-80 overflow-y-auto rounded-xl bg-white ring-1 ring-slate-200 shadow-lg py-1"
          >
            {shown.length === 0 ? (
              <li className="px-4 py-3 text-sm text-slate-500">No products match. Describe what you need in the box below.</li>
            ) : (
              shown.map((p, i) => {
                const already = isPicked(p);
                return (
                  <li
                    key={p.id}
                    role="option"
                    aria-selected={i === active}
                    aria-disabled={already}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      add(p);
                    }}
                    onMouseEnter={() => setActive(i)}
                    className={`flex items-center gap-3 px-3 py-2 text-sm ${already ? "text-slate-400 cursor-default" : "cursor-pointer"} ${
                      i === active && !already ? "bg-brand-50/70" : ""
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imageSrc(p.image, "thumb")} alt="" className="w-9 h-9 rounded-lg object-cover ring-1 ring-slate-200 bg-white shrink-0" />
                    <span className="flex-1 min-w-0 truncate font-medium text-slate-700">{p.name}</span>
                    {already ? (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-600">
                        <Check className="w-3.5 h-3.5" /> Added
                      </span>
                    ) : (
                      <Plus className="w-4 h-4 text-primary shrink-0" />
                    )}
                  </li>
                );
              })
            )}
          </ul>
        )}
      </div>

      {picked.length > 0 && (
        <ul className="space-y-1.5" aria-label="Picked products">
          {picked.map((p) => (
            <li key={p.id} className="flex items-center gap-3 rounded-xl bg-white ring-1 ring-slate-200 px-3 py-2 text-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageSrc(p.image, "thumb")} alt="" className="w-8 h-8 rounded-lg object-cover ring-1 ring-slate-200 bg-white shrink-0" />
              <span className="flex-1 min-w-0 truncate text-slate-800">{p.name}</span>
              <button
                type="button"
                aria-label={`Remove ${p.name}`}
                onClick={() => onChange(picked.filter((x) => x.id !== p.id))}
                className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
              >
                <X className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}
