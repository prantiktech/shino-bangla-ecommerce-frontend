"use client";

import React from "react";
import type { ApiProductOption, ApiProductVariant } from "@/app/(user)/actions/products";

/**
 * One row of choices per option (Color, then Size...) for a product whose variants combine several
 * options. A value is greyed out when no variant on sale pairs it with the other current choices,
 * and struck through when that variant is out of stock. Picking a value that has no variant with
 * the other choices moves to the closest one that has it (in stock first).
 */
export function OptionPickers({
  options,
  variants,
  selected,
  onSelect,
  size = "md",
}: {
  options: ApiProductOption[];
  variants: ApiProductVariant[];
  selected: ApiProductVariant | null;
  onSelect: (variant: ApiProductVariant) => void;
  size?: "sm" | "md";
}) {
  const current = selected?.choices ?? [];

  /** The variant with these choices, if there is one. */
  const find = (choices: string[]) =>
    variants.find((v) => v.choices && v.choices.length === choices.length && v.choices.every((c, i) => c === choices[i]));

  const pick = (index: number, value: string) => {
    const wanted = options.map((_, i) => (i === index ? value : current[i] ?? ""));
    const exact = find(wanted);
    if (exact) return onSelect(exact);
    // Keep the new choice; take the nearest variant that has it, preferring one in stock.
    const withValue = variants.filter((v) => v.choices?.[index] === value);
    const best =
      withValue.find((v) => v.in_stock) ??
      withValue[0];
    if (best) onSelect(best);
  };

  const pad = size === "sm" ? "px-3 py-1.5 text-xs" : "px-3.5 py-2 text-xs";

  return (
    <div className="space-y-3">
      {options.map((option, index) => {
        const chosen = option.values.find((v) => v.value === current[index]);
        return (
          <div key={option.id} className="space-y-1.5">
            <p className="text-xs font-bold text-gray-900">
              {option.name || `Option ${index + 1}`}
              {chosen && <span className="ml-1.5 font-semibold text-primary">{chosen.label}</span>}
            </p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={option.name || `Option ${index + 1}`}>
              {option.values.map((value) => {
                const combo = find(options.map((_, i) => (i === index ? value.value : current[i] ?? "")));
                const isSelected = current[index] === value.value;
                const exists = Boolean(combo);
                return (
                  <button
                    key={value.value}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    title={exists ? (combo?.in_stock ? undefined : "Out of stock") : "Not available with this choice"}
                    onClick={() => pick(index, value.value)}
                    className={`${pad} rounded-xl font-bold transition-all border cursor-pointer ${
                      isSelected
                        ? "bg-primary text-white border-primary shadow-xs"
                        : exists
                          ? "bg-white text-gray-700 border-gray-200 hover:border-gray-400"
                          : "bg-gray-50 text-gray-400 border-dashed border-gray-200"
                    } ${exists && !combo?.in_stock ? "line-through opacity-60" : ""}`}
                  >
                    {value.label}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
