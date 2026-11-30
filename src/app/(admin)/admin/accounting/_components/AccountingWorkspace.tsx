"use client";

/**
 * The back office Accounting page. Every number comes from the backend's accounting endpoints and
 * follows its ACCOUNTING_API.md: money is poisha, `*_percent` fields are ready-to-show percentages
 * (null means "nothing to divide by", shown as "—").
 */

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Boxes,
  Calculator,
  Calendar,
  ChevronDown,
  ChevronUp,
  Download,
  Edit2,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Layers,
  Minus,
  Plus,
  Receipt,
  RefreshCw,
  Trash2,
  Truck,
  Wallet,
} from "lucide-react";
import {
  createExpenseAction,
  createExpenseCategoryAction,
  deleteExpenseAction,
  deleteExpenseCategoryAction,
  getAccountingBreakdownAction,
  getAccountingCashAction,
  getAccountingProfitAndLossAction,
  getAccountingStockAction,
  getAccountingSummaryAction,
  getAccountingTimelineAction,
  getExpenseCategoriesAction,
  getExpensesAction,
  updateExpenseAction,
  updateExpenseCategoryAction,
  type AccountingPeriodQuery,
} from "@/app/(admin)/actions/accounting";
import type { PaginationMeta } from "@/app/(admin)/actions/_request";
import { useCan } from "@/app/(admin)/components/permissions";
import { downloadUrl, formatDate, formatNumber, formatTaka, poishaToTaka, takaToPoisha } from "@/app/(admin)/components/format";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  InlineError,
  Input,
  LoadingRows,
  Modal,
  MoneyInput,
  NoticeBanner,
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  Spinner,
  TableShell,
  Tabs,
  TBody,
  td,
  Textarea,
  th,
  THead,
  useNotice,
  type BadgeTone,
} from "@/app/(admin)/components/ui";
import type {
  AccountingBasis,
  AccountingBreakdownBy,
  AccountingBreakdownResponse,
  AccountingBreakdownSort,
  AccountingCashResponse,
  AccountingFigure,
  AccountingFigureKey,
  AccountingGroup,
  AccountingPeriod,
  AccountingPreset,
  AccountingStockResponse,
  AccountingSummaryResponse,
  AccountingTimelineResponse,
  ExpenseCategory,
  ExpenseInput,
  ExpenseRecord,
  ProfitAndLossResponse,
} from "@/types/accounting";

type WorkspaceTab = "overview" | "pnl" | "expenses";

/** Data together with the key (period, filters…) it was loaded for. */
type Loaded<T> = T & { key: string };
type PeriodChoice = AccountingPreset | "custom";

const PRESET_OPTIONS: { value: PeriodChoice; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "this_week", label: "This week" },
  { value: "last_week", label: "Last week" },
  { value: "last_7_days", label: "Last 7 days" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "last_30_days", label: "Last 30 days" },
  { value: "this_year", label: "This year" },
  { value: "last_year", label: "Last year" },
  { value: "all_time", label: "All time" },
  { value: "custom", label: "Custom range" },
];

const BREAKDOWN_TABS: { value: AccountingBreakdownBy; label: string }[] = [
  { value: "product", label: "Product" },
  { value: "category", label: "Category" },
  { value: "payment_method", label: "Payment method" },
  { value: "source", label: "Cart / Buy Now" },
  { value: "district", label: "District" },
  { value: "expense_category", label: "Expense category" },
];

const SORT_OPTIONS: { value: AccountingBreakdownSort; label: string }[] = [
  { value: "sales", label: "Sales" },
  { value: "profit", label: "Profit" },
  { value: "cost", label: "Cost" },
  { value: "quantity", label: "Quantity" },
  { value: "orders", label: "Orders" },
];

/** For these figures, going up is bad (red arrow). */
const COST_FIGURES = new Set<AccountingFigureKey>([
  "discounts",
  "refunds",
  "cost_of_goods",
  "courier_charges",
  "expenses",
  "operating_costs",
]);

const COUNT_FIGURES = new Set<AccountingFigureKey>(["orders", "items_sold"]);

const PAID_VIA_SUGGESTIONS = ["Cash", "bKash", "Nagad", "Rocket", "Bank transfer", "Card"];

/** The server's calendar is UTC: an expense dated after its "today" is refused. */
const serverToday = () => new Date().toISOString().slice(0, 10);

function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return `${value.toFixed(1)}%`;
}

function formatFigure(key: AccountingFigureKey, value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  if (key.endsWith("_percent")) return formatPercent(value);
  if (COUNT_FIGURES.has(key)) return formatNumber(value);
  return formatTaka(value);
}

function formatRange(p: AccountingPeriod | null | undefined): string {
  if (!p) return "";
  return p.from === p.to ? formatDate(p.from) : `${formatDate(p.from)} – ${formatDate(p.to)}`;
}

/** The comparison chip for a figure, per ACCOUNTING_API.md's "comparison arrows" recipe. */
function trend(key: AccountingFigureKey, f: AccountingFigure | undefined) {
  if (!f || f.previous === null || f.change === null) return null;
  const up = f.change > 0;
  const good = f.change === 0 ? null : COST_FIGURES.has(key) ? !up : up;
  const text = key.endsWith("_percent")
    ? `${up ? "+" : ""}${f.change.toFixed(1)} pts`
    : f.change_percent === null
      ? f.change === 0
        ? "0%"
        : "new"
      : `${up ? "+" : ""}${f.change_percent.toFixed(1)}%`;
  return { direction: f.change === 0 ? "flat" : up ? "up" : "down", good, text } as const;
}

export function AccountingWorkspace() {
  const can = useCan();
  const { notice, success, error, clear } = useNotice();

  // Period and basis, shared by every part of the page.
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("overview");
  const [preset, setPreset] = useState<PeriodChoice>("this_month");
  const [customFrom, setCustomFrom] = useState<string>(() => `${serverToday().slice(0, 8)}01`);
  const [customTo, setCustomTo] = useState<string>(serverToday);
  const [basis, setBasis] = useState<AccountingBasis>("delivered");

  /**
   * Each part of the page keeps the key it was loaded for. When the period, a filter or `reloads`
   * changes, the key no longer matches: that part shows as loading and its effect fetches again.
   */
  const [reloads, setReloads] = useState(0);
  const reloadAll = () => setReloads((n) => n + 1);

  // Overview
  const [overview, setOverview] = useState<Loaded<{
    summary: AccountingSummaryResponse | null;
    cash: AccountingCashResponse | null;
    stock: AccountingStockResponse | null;
  }> | null>(null);
  const [showMoreFigures, setShowMoreFigures] = useState(false);

  // Chart
  const [group, setGroup] = useState<AccountingGroup | "">("");
  const [timelineState, setTimelineState] = useState<Loaded<{
    data: AccountingTimelineResponse | null;
    error: string | null;
  }> | null>(null);

  // Breakdown
  const [breakdownBy, setBreakdownBy] = useState<AccountingBreakdownBy>("product");
  const [breakdownSort, setBreakdownSort] = useState<AccountingBreakdownSort>("profit");
  const [breakdownState, setBreakdownState] = useState<Loaded<{ data: AccountingBreakdownResponse | null }> | null>(null);

  // Profit and loss
  const [pnlState, setPnlState] = useState<Loaded<{ data: ProfitAndLossResponse | null }> | null>(null);

  // Expenses and categories
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [expensesState, setExpensesState] = useState<Loaded<{
    items: ExpenseRecord[];
    meta: PaginationMeta | null;
    total: number;
  }> | null>(null);
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState("");
  const [expenseSearch, setExpenseSearch] = useState("");
  const [expenseQuery, setExpenseQuery] = useState("");
  const [expensePage, setExpensePage] = useState(1);

  // Expense form
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null);
  const [expCategoryId, setExpCategoryId] = useState("");
  const [expDescription, setExpDescription] = useState("");
  const [expAmountTaka, setExpAmountTaka] = useState("");
  const [expSpentOn, setExpSpentOn] = useState(serverToday);
  const [expPaidVia, setExpPaidVia] = useState("");
  const [expReference, setExpReference] = useState("");
  const [expNote, setExpNote] = useState("");
  const [expSaving, setExpSaving] = useState(false);
  const [expFormError, setExpFormError] = useState<string | null>(null);
  const [deletingExpense, setDeletingExpense] = useState<ExpenseRecord | null>(null);
  const [deletingExpenseBusy, setDeletingExpenseBusy] = useState(false);

  // Category manager
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<ExpenseCategory | null>(null);
  const [catName, setCatName] = useState("");
  const [catDescription, setCatDescription] = useState("");
  const [catSaving, setCatSaving] = useState(false);
  const [catFormError, setCatFormError] = useState<string | null>(null);
  const [deletingCategory, setDeletingCategory] = useState<ExpenseCategory | null>(null);
  const [deletingCategoryBusy, setDeletingCategoryBusy] = useState(false);

  const customInvalid = preset === "custom" && (!customFrom || !customTo || customFrom > customTo);

  const periodQuery = useMemo<AccountingPeriodQuery>(
    () => (preset === "custom" ? { from: customFrom, to: customTo, basis } : { preset, basis }),
    [preset, customFrom, customTo, basis]
  );

  const periodKey = `${JSON.stringify(periodQuery)}#${reloads}`;
  const timelineKey = `${periodKey}|${group}`;
  const breakdownKey = `${periodKey}|${breakdownBy}|${breakdownSort}`;

  // Overview: cards, cash and stock.
  useEffect(() => {
    if (customInvalid) return;
    let cancelled = false;
    Promise.all([
      getAccountingSummaryAction(periodQuery),
      getAccountingCashAction(periodQuery),
      getAccountingStockAction(periodQuery),
    ]).then(([sumRes, cashRes, stockRes]) => {
      if (cancelled) return;
      if (!sumRes.success) error(sumRes.error.message);
      setOverview({
        key: periodKey,
        summary: sumRes.success ? sumRes.data : null,
        cash: cashRes.success ? cashRes.data : null,
        stock: stockRes.success ? stockRes.data : null,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [periodKey, periodQuery, customInvalid, error]);

  // Chart: reloads on its own when only the grouping changes.
  useEffect(() => {
    if (customInvalid) return;
    let cancelled = false;
    getAccountingTimelineAction({ ...periodQuery, group: group || undefined }).then((res) => {
      if (cancelled) return;
      setTimelineState({
        key: timelineKey,
        data: res.success ? res.data : null,
        error: res.success ? null : (res.error.fields?.group?.[0] ?? res.error.message),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [timelineKey, periodQuery, group, customInvalid]);

  useEffect(() => {
    if (customInvalid) return;
    let cancelled = false;
    getAccountingBreakdownAction({ ...periodQuery, by: breakdownBy, sort: breakdownSort, limit: 10 }).then((res) => {
      if (!cancelled) setBreakdownState({ key: breakdownKey, data: res.success ? res.data : null });
    });
    return () => {
      cancelled = true;
    };
  }, [breakdownKey, periodQuery, breakdownBy, breakdownSort, customInvalid]);

  // The statement loads when its tab is opened, not up front.
  useEffect(() => {
    if (activeTab !== "pnl" || customInvalid) return;
    let cancelled = false;
    getAccountingProfitAndLossAction(periodQuery).then((res) => {
      if (cancelled) return;
      if (!res.success) error(res.error.message);
      setPnlState({ key: periodKey, data: res.success ? res.data : null });
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, periodKey, periodQuery, customInvalid, error]);

  useEffect(() => {
    let cancelled = false;
    getExpenseCategoriesAction().then((res) => {
      if (!cancelled && res.success) setCategories(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [reloads]);

  const summary = overview?.summary ?? null;
  const cash = overview?.cash ?? null;
  const stock = overview?.stock ?? null;
  const overviewLoading = !customInvalid && overview?.key !== periodKey;

  const timeline = timelineState?.data ?? null;
  const timelineError = timelineState?.error ?? null;
  const timelineLoading = !customInvalid && timelineState?.key !== timelineKey;

  const breakdown = breakdownState?.data ?? null;
  const breakdownLoading = !customInvalid && breakdownState?.key !== breakdownKey;

  const pnl = pnlState?.data ?? null;
  const pnlLoading = !customInvalid && pnlState?.key !== periodKey;

  /** Expenses are filtered by date only, so use the days the server resolved for the period. */
  const expenseRange = useMemo<{ from?: string; to?: string } | null>(() => {
    if (preset === "custom") return { from: customFrom, to: customTo };
    if (preset === "all_time") return {};
    return summary?.period ? { from: summary.period.from, to: summary.period.to } : null;
  }, [preset, customFrom, customTo, summary]);

  const expensesKey = `${JSON.stringify(expenseRange)}|${expenseCategoryFilter}|${expenseQuery.trim()}|${expensePage}#${reloads}`;

  useEffect(() => {
    if (activeTab !== "expenses" || !expenseRange || customInvalid) return;
    let cancelled = false;
    getExpensesAction({
      ...expenseRange,
      category_id: expenseCategoryFilter || undefined,
      q: expenseQuery.trim() || undefined,
      page: expensePage,
      per_page: 25,
    }).then((res) => {
      if (cancelled) return;
      if (!res.success) error(res.error.message);
      setExpensesState({
        key: expensesKey,
        items: res.success ? res.data.items : [],
        meta: res.success ? res.data.meta : null,
        total: res.success ? res.data.totalAmount : 0,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, expensesKey, expenseRange, expenseCategoryFilter, expenseQuery, expensePage, customInvalid, error]);

  const expenses = expensesState?.items ?? [];
  const expensesMeta = expensesState?.meta ?? null;
  const expensesTotal = expensesState?.total ?? 0;
  const expensesLoading = expensesState?.key !== expensesKey;

  // Search as the user types, without a request per keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      setExpenseQuery(expenseSearch);
      setExpensePage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [expenseSearch]);

  /** After an expense or category changes, every figure that includes expenses is stale. */
  const reloadAfterExpenseChange = reloadAll;
  const refreshAll = reloadAll;

  // ---- Expense form ------------------------------------------------------------------------

  const openCreateExpense = () => {
    setEditingExpense(null);
    setExpCategoryId(categories[0] ? String(categories[0].id) : "");
    setExpDescription("");
    setExpAmountTaka("");
    setExpSpentOn(serverToday());
    setExpPaidVia("");
    setExpReference("");
    setExpNote("");
    setExpFormError(null);
    setExpenseModalOpen(true);
  };

  const openEditExpense = (record: ExpenseRecord) => {
    setEditingExpense(record);
    setExpCategoryId(record.category && !record.category.deleted ? String(record.category.id) : "");
    setExpDescription(record.description);
    setExpAmountTaka(poishaToTaka(record.amount));
    setExpSpentOn(record.spent_on);
    setExpPaidVia(record.paid_via ?? "");
    setExpReference(record.reference ?? "");
    setExpNote(record.note ?? "");
    setExpFormError(null);
    setExpenseModalOpen(true);
  };

  const handleSaveExpense = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setExpFormError(null);

    const amount = takaToPoisha(expAmountTaka);
    const keepsDeletedCategory = Boolean(editingExpense?.category?.deleted) && !expCategoryId;
    if (!expCategoryId && !keepsDeletedCategory) return setExpFormError("Choose an expense category.");
    if (!expDescription.trim()) return setExpFormError("Say what the expense was for.");
    if (!amount || amount < 1) return setExpFormError("Enter an amount of at least ৳0.01.");
    if (!expSpentOn) return setExpFormError("Enter the day the money was spent.");
    if (expSpentOn > serverToday()) return setExpFormError("The date cannot be in the future.");

    const payload: Partial<ExpenseInput> = {
      amount,
      spent_on: expSpentOn,
      description: expDescription.trim(),
      paid_via: expPaidVia.trim() || null,
      reference: expReference.trim() || null,
      note: expNote.trim() || null,
    };
    // An expense under a since-deleted category keeps it unless a new one is chosen.
    if (expCategoryId) payload.expense_category_id = Number(expCategoryId);

    setExpSaving(true);
    const res = editingExpense
      ? await updateExpenseAction(editingExpense.id, payload)
      : await createExpenseAction(payload as ExpenseInput);
    setExpSaving(false);

    if (!res.success) {
      const fieldMessages = Object.values(res.error.fields ?? {}).flat();
      setExpFormError(fieldMessages.length ? fieldMessages.join(" ") : res.error.message);
      return;
    }

    success(editingExpense ? "Expense updated." : "Expense recorded.");
    setExpenseModalOpen(false);
    reloadAfterExpenseChange();
  };

  const handleConfirmDeleteExpense = async () => {
    if (!deletingExpense) return;
    setDeletingExpenseBusy(true);
    const res = await deleteExpenseAction(deletingExpense.id);
    setDeletingExpenseBusy(false);
    if (!res.success) {
      error(res.error.message);
      return;
    }
    success("Expense deleted.");
    setDeletingExpense(null);
    reloadAfterExpenseChange();
  };

  // ---- Category manager --------------------------------------------------------------------

  const startNewCategory = () => {
    setEditingCategory(null);
    setCatName("");
    setCatDescription("");
    setCatFormError(null);
  };

  const startEditCategory = (cat: ExpenseCategory) => {
    setEditingCategory(cat);
    setCatName(cat.name);
    setCatDescription(cat.description ?? "");
    setCatFormError(null);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatFormError(null);
    if (!catName.trim()) return setCatFormError("Enter a name.");

    setCatSaving(true);
    const payload = { name: catName.trim(), description: catDescription.trim() || null };
    const res = editingCategory
      ? await updateExpenseCategoryAction(editingCategory.id, payload)
      : await createExpenseCategoryAction(payload);
    setCatSaving(false);

    if (!res.success) {
      setCatFormError(res.error.fields?.name?.[0] ?? res.error.message);
      return;
    }
    success(editingCategory ? "Category updated." : "Category added.");
    startNewCategory();
    reloadAfterExpenseChange();
  };

  const handleConfirmDeleteCategory = async () => {
    if (!deletingCategory) return;
    setDeletingCategoryBusy(true);
    const res = await deleteExpenseCategoryAction(deletingCategory.id);
    setDeletingCategoryBusy(false);
    if (!res.success) {
      error(res.error.message);
      setDeletingCategory(null);
      return;
    }
    success(`Category "${deletingCategory.name}" deleted.`);
    if (editingCategory?.id === deletingCategory.id) startNewCategory();
    setDeletingCategory(null);
    reloadAfterExpenseChange();
  };

  // ---- Derived -----------------------------------------------------------------------------

  const figures = summary?.figures;
  const missing = summary?.missing_costs;
  const comparedWith = summary?.previous_period ? `vs ${formatRange(summary.previous_period)}` : undefined;

  const exportParams: Record<string, string | undefined> =
    preset === "custom" ? { from: customFrom, to: customTo, basis } : { preset, basis };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Calculator}
        title="Accounting"
        description={
          summary?.period
            ? `${formatRange(summary.period)} · sales counted when ${basis === "delivered" ? "delivered" : "ordered"}`
            : "Sales, costs, profit, cash, stock and expenses."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" icon={RefreshCw} onClick={refreshAll}>
              Refresh
            </Button>
            {can("accounting.create") && (
              <Button variant="primary" size="sm" icon={Plus} onClick={openCreateExpense}>
                Record expense
              </Button>
            )}
          </div>
        }
      />

      <NoticeBanner notice={notice} onClose={clear} />

      {/* Period, basis and tabs */}
      <Card className="sticky top-16 z-20 bg-white/95 backdrop-blur-xs shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <Tabs<WorkspaceTab>
            value={activeTab}
            onChange={setActiveTab}
            tabs={[
              { value: "overview", label: "Overview" },
              { value: "pnl", label: "Profit & loss" },
              { value: "expenses", label: "Expenses" },
            ]}
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
              <Select
                value={preset}
                onChange={(e) => setPreset(e.target.value as PeriodChoice)}
                className="h-9 text-xs font-semibold w-40"
                aria-label="Period"
              >
                {PRESET_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>

            {preset === "custom" && (
              <div className="flex items-center gap-1.5">
                <Input
                  type="date"
                  value={customFrom}
                  max={customTo || undefined}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="h-9 text-xs w-36"
                  aria-label="From"
                />
                <span className="text-xs text-slate-400">to</span>
                <Input
                  type="date"
                  value={customTo}
                  min={customFrom || undefined}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="h-9 text-xs w-36"
                  aria-label="To"
                />
              </div>
            )}

            <div role="group" aria-label="Count sales when" className="inline-flex items-center rounded-xl bg-slate-100 p-1">
              {(
                [
                  ["delivered", "Delivered", "An order counts on the day it was delivered. Best for profit."],
                  ["placed", "Ordered", "An order counts on the day it was placed, including parcels still on the way."],
                ] as const
              ).map(([value, label, hint]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setBasis(value)}
                  title={hint}
                  className={`px-3 h-7 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    basis === value ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
        {customInvalid && (
          <p className="mt-3 text-xs text-rose-600">Choose a start date that is on or before the end date.</p>
        )}
      </Card>

      {/* Missing cost prices make profit look higher than it is. */}
      {missing && missing.lines > 0 && (
        <div
          role="alert"
          className="rounded-2xl bg-amber-50/90 ring-1 ring-amber-300 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="w-5 h-5" />
            </span>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-amber-950">
                {formatTaka(missing.sales)} of sales ({formatPercent(missing.share_percent ?? null)}) had no cost price
              </h3>
              <p className="text-xs text-amber-800 leading-relaxed">
                Their cost counts as ৳0, so profit is shown higher than it really is. Add cost prices to your
                products; orders placed after that are correct.
              </p>
            </div>
          </div>
          <Link
            href="/admin/products"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-900 text-white hover:bg-amber-800 text-xs font-semibold transition-colors shrink-0"
          >
            Go to products
          </Link>
        </div>
      )}

      {/* ================================================================ OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            <FigureCard
              title="Revenue"
              figureKey="revenue"
              figure={figures?.revenue}
              comparedWith={comparedWith}
              loading={overviewLoading}
              subtitle="Net sales + delivery charges − refunds"
            />
            <FigureCard
              title="Cost of goods"
              figureKey="cost_of_goods"
              figure={figures?.cost_of_goods}
              comparedWith={comparedWith}
              loading={overviewLoading}
              subtitle="What the items sold cost the shop"
            />
            <FigureCard
              title="Gross profit"
              figureKey="gross_profit"
              figure={figures?.gross_profit}
              comparedWith={comparedWith}
              loading={overviewLoading}
              badge={figures ? `${formatPercent(figures.gross_margin_percent.value)} margin` : undefined}
              badgeTone={(figures?.gross_profit.value ?? 0) >= 0 ? "green" : "red"}
              subtitle="Revenue − cost of goods"
            />
            <FigureCard
              title="Operating costs"
              figureKey="operating_costs"
              figure={figures?.operating_costs}
              comparedWith={comparedWith}
              loading={overviewLoading}
              subtitle={
                figures
                  ? `Courier ${formatTaka(figures.courier_charges.value)} + expenses ${formatTaka(figures.expenses.value)}`
                  : undefined
              }
            />
            <FigureCard
              title="Net profit"
              figureKey="net_profit"
              figure={figures?.net_profit}
              comparedWith={comparedWith}
              loading={overviewLoading}
              highlight
              badge={figures ? `${formatPercent(figures.net_margin_percent.value)} margin` : undefined}
              badgeTone={(figures?.net_profit.value ?? 0) >= 0 ? "green" : "red"}
              subtitle="What the shop actually made"
            />
            <FigureCard
              title="Orders"
              figureKey="orders"
              figure={figures?.orders}
              comparedWith={comparedWith}
              loading={overviewLoading}
              subtitle={
                figures
                  ? `${formatNumber(figures.items_sold.value)} items · average order ${formatTaka(figures.average_order_value.value)}`
                  : undefined
              }
            />
          </div>

          {figures && (
            <Card className="p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span>
                    Gross sales <strong className="text-slate-900">{formatTaka(figures.gross_sales.value)}</strong>
                  </span>
                  <span>
                    Discounts <strong className="text-slate-900">{formatTaka(figures.discounts.value)}</strong>
                  </span>
                  <span>
                    Refunds <strong className="text-slate-900">{formatTaka(figures.refunds.value)}</strong>
                  </span>
                  <span>
                    VAT collected <strong className="text-slate-900">{formatTaka(figures.vat_collected.value)}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMoreFigures((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline cursor-pointer shrink-0"
                >
                  {showMoreFigures ? (
                    <>
                      Fewer figures <ChevronUp className="w-4 h-4" />
                    </>
                  ) : (
                    <>
                      More figures <ChevronDown className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>

              {showMoreFigures && (
                <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(
                    [
                      ["gross_sales", "Gross sales", "Goods at selling price, before discounts, without VAT"],
                      ["discounts", "Discounts", "Coupons and other discounts given"],
                      ["net_sales", "Net sales", "Gross sales − discounts"],
                      ["delivery_income", "Delivery income", "Delivery charges customers paid"],
                      ["refunds", "Refunds", "Partial refunds on orders that still count as sales"],
                      ["vat_collected", "VAT collected", "Owed to the government; never income"],
                      ["customers_paid", "Customers paid", "Everything customers were billed, VAT included"],
                      ["courier_charges", "Courier charges", "For parcels booked through a courier"],
                      ["expenses", "Expenses", "Everything entered under Expenses"],
                      ["items_sold", "Items sold", "Units sold"],
                      ["average_order_value", "Average order value", "Customers paid ÷ orders"],
                      ["average_profit_per_order", "Gross profit per order", "Gross profit ÷ orders"],
                      ["average_net_profit_per_order", "Net profit per order", "Net profit ÷ orders"],
                    ] as const
                  ).map(([key, title, subtitle]) => (
                    <FigureCard
                      key={key}
                      title={title}
                      figureKey={key}
                      figure={figures[key]}
                      comparedWith={comparedWith}
                      subtitle={subtitle}
                      compact
                    />
                  ))}
                </div>
              )}
            </Card>
          )}

          {/* Chart */}
          <Card>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-primary" />
                  Revenue, cost and profit over time
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">Hover a bar for the figures.</p>
              </div>
              <div className="flex items-center gap-2">
                <div className="hidden md:flex items-center gap-3 text-xs mr-2">
                  <Legend className="bg-sky-500" label="Revenue" />
                  <Legend className="bg-amber-500" label="Cost of goods" />
                  <Legend className="bg-rose-400" label="Operating costs" />
                  <Legend className="bg-emerald-500" label="Net profit" />
                </div>
                <Select
                  value={group}
                  onChange={(e) => setGroup(e.target.value as AccountingGroup | "")}
                  className="h-8 text-xs font-semibold w-32"
                  aria-label="Group the chart by"
                >
                  <option value="">Automatic</option>
                  <option value="day">By day</option>
                  <option value="week">By week</option>
                  <option value="month">By month</option>
                  <option value="year">By year</option>
                </Select>
              </div>
            </div>

            {timelineLoading ? (
              <div className="h-56 flex items-center justify-center">
                <Spinner />
              </div>
            ) : timelineError ? (
              <InlineError message={timelineError} />
            ) : !timeline?.points.length ? (
              <EmptyState icon={BarChart3} title="Nothing to chart for this period" />
            ) : (
              <div className="space-y-4">
                <TimelineChart timeline={timeline} />

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-slate-50 rounded-xl p-3 text-xs">
                  <TotalCell label="Orders" value={formatNumber(timeline.totals.orders)} />
                  <TotalCell label="Revenue" value={formatTaka(timeline.totals.revenue)} className="text-sky-700" />
                  <TotalCell label="Cost of goods" value={formatTaka(timeline.totals.cost_of_goods)} className="text-amber-700" />
                  <TotalCell
                    label="Operating costs"
                    value={formatTaka(timeline.totals.courier_charges + timeline.totals.expenses)}
                    className="text-rose-700"
                  />
                  <TotalCell
                    label="Net profit"
                    value={formatTaka(timeline.totals.net_profit)}
                    className={timeline.totals.net_profit >= 0 ? "text-emerald-700" : "text-rose-700"}
                  />
                </div>
              </div>
            )}
          </Card>

          {/* Breakdown */}
          <Card padded={false}>
            <div className="p-5 border-b border-slate-100 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Layers className="w-4 h-4 text-primary" />
                    Breakdown
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">The top 10, with the rest added up as “Others”.</p>
                </div>
                {breakdownBy !== "expense_category" && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500">Sort by</span>
                    <Select
                      value={breakdownSort}
                      onChange={(e) => setBreakdownSort(e.target.value as AccountingBreakdownSort)}
                      className="h-8 text-xs font-semibold w-32"
                      aria-label="Sort the breakdown by"
                    >
                      {SORT_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </div>
              <Tabs<AccountingBreakdownBy> value={breakdownBy} onChange={setBreakdownBy} tabs={BREAKDOWN_TABS} />
            </div>
            <BreakdownTable data={breakdown} loading={breakdownLoading} />
          </Card>

          {/* Cash and stock */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <CashPanel cash={cash} loading={overviewLoading} />
            <StockPanel stock={stock} loading={overviewLoading} />
          </div>
        </div>
      )}

      {/* ================================================================ PROFIT AND LOSS */}
      {activeTab === "pnl" && (
        <Card padded={false}>
          <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <FileText className="w-5 h-5 text-primary" />
                Profit and loss statement
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {pnl ? formatRange(pnl.period) : "Downloads are in taka."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={downloadUrl("/admin/accounting/profit-and-loss", { ...exportParams, format: "xlsx" })}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-semibold shadow-xs transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Excel
              </a>
              <a
                href={downloadUrl("/admin/accounting/profit-and-loss", { ...exportParams, format: "csv" })}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 text-xs font-semibold transition-colors"
              >
                <Download className="w-4 h-4" />
                CSV
              </a>
              <a
                href={downloadUrl("/admin/accounting/profit-and-loss", { ...exportParams, format: "pdf" })}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-xs font-semibold shadow-xs transition-colors"
              >
                <FileText className="w-4 h-4" />
                PDF
              </a>
            </div>
          </div>

          {pnlLoading && !pnl ? (
            <div className="py-16 flex justify-center">
              <Spinner />
            </div>
          ) : !pnl ? (
            <EmptyState icon={FileText} title="The statement could not be loaded" description="Try Refresh." />
          ) : (
            <ProfitAndLossTable pnl={pnl} />
          )}
        </Card>
      )}

      {/* ================================================================ EXPENSES */}
      {activeTab === "expenses" && (
        <div className="space-y-5">
          <div className="rounded-2xl bg-sky-50/90 ring-1 ring-sky-200 px-4 py-3 text-xs text-sky-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Truck className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
              <span>
                <strong>Do not enter courier charges for parcels booked through a courier.</strong> They are already
                counted from the booking. Courier costs for parcels sent some other way are fine (for example under
                “Transport”).
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="secondary"
                size="sm"
                icon={FolderKanban}
                onClick={() => {
                  startNewCategory();
                  setCategoryModalOpen(true);
                }}
              >
                Categories ({categories.length})
              </Button>
              {can("accounting.create") && (
                <Button variant="primary" size="sm" icon={Plus} onClick={openCreateExpense}>
                  Add expense
                </Button>
              )}
            </div>
          </div>

          <Card className="p-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <SearchInput
                  value={expenseSearch}
                  onChange={setExpenseSearch}
                  placeholder="Search description, reference, note"
                  className="w-full sm:w-72"
                />
                <Select
                  value={expenseCategoryFilter}
                  onChange={(e) => {
                    setExpenseCategoryFilter(e.target.value);
                    setExpensePage(1);
                  }}
                  className="h-10 text-xs w-48"
                  aria-label="Category"
                >
                  <option value="">All categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex items-center gap-3 text-xs bg-slate-50 px-3.5 py-2 rounded-xl ring-1 ring-slate-200/80">
                <span className="text-slate-500">
                  Entries <strong className="text-slate-900">{formatNumber(expensesMeta?.total ?? 0)}</strong>
                </span>
                <span className="text-slate-300">|</span>
                <span className="text-slate-500">
                  Total <strong className="text-slate-900 tabular-nums">{formatTaka(expensesTotal)}</strong>
                </span>
              </div>
            </div>
          </Card>

          <TableShell>
            <THead>
              <th className={`${th} w-12 text-center`}>#</th>
              <th className={th}>Date</th>
              <th className={th}>Description</th>
              <th className={th}>Category</th>
              <th className={th}>Paid via</th>
              <th className={th}>Reference</th>
              <th className={th}>Recorded by</th>
              <th className={`${th} text-right`}>Amount</th>
              <th className={`${th} text-right`}>Actions</th>
            </THead>
            <TBody>
              {expensesLoading && expenses.length === 0 ? (
                <LoadingRows cols={9} rows={6} />
              ) : expenses.length === 0 ? (
                <tr>
                  <td colSpan={9}>
                    <EmptyState
                      icon={Receipt}
                      title="No expenses for this period"
                      description="Rent, salaries, marketing, packaging, utilities: what the shop spends that is not stock."
                      action={
                        can("accounting.create") ? (
                          <Button variant="primary" size="sm" icon={Plus} onClick={openCreateExpense}>
                            Add expense
                          </Button>
                        ) : undefined
                      }
                    />
                  </td>
                </tr>
              ) : (
                expenses.map((exp, idx) => (
                  <tr key={exp.id} className="hover:bg-slate-50/70">
                    <td className={`${td} text-center text-xs font-semibold text-slate-400 tabular-nums`}>
                      {((expensesMeta?.current_page ?? 1) - 1) * (expensesMeta?.per_page ?? 25) + idx + 1}
                    </td>
                    <td className={`${td} text-xs text-slate-600 whitespace-nowrap`}>{formatDate(exp.spent_on)}</td>
                    <td className={td}>
                      <div className="font-semibold text-slate-900">{exp.description}</div>
                      {exp.note && <div className="text-xs text-slate-500 line-clamp-1">{exp.note}</div>}
                    </td>
                    <td className={td}>
                      {exp.category ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                          {exp.category.name}
                          {exp.category.deleted && <Badge tone="amber">deleted</Badge>}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className={`${td} text-xs text-slate-600`}>{exp.paid_via || "—"}</td>
                    <td className={`${td} font-mono text-xs text-slate-600`}>{exp.reference || "—"}</td>
                    <td className={`${td} text-xs text-slate-600`}>{exp.recorded_by?.name ?? "—"}</td>
                    <td className={`${td} text-right font-bold text-slate-900 tabular-nums whitespace-nowrap`}>
                      {formatTaka(exp.amount)}
                    </td>
                    <td className={`${td} text-right whitespace-nowrap`}>
                      <div className="inline-flex items-center justify-end gap-1">
                        {can("accounting.update") && (
                          <IconButton label="Edit expense" icon={Edit2} onClick={() => openEditExpense(exp)} />
                        )}
                        {can("accounting.delete") && (
                          <IconButton
                            label="Delete expense"
                            icon={Trash2}
                            tone="danger"
                            onClick={() => setDeletingExpense(exp)}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </TBody>
          </TableShell>

          <Pagination meta={expensesMeta} onPageChange={setExpensePage} syncUrl={false} disabled={expensesLoading} />
        </div>
      )}

      {/* ================================================================ EXPENSE FORM */}
      <Modal
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title={editingExpense ? "Edit expense" : "Record an expense"}
        description="Enter the amount in taka."
        footer={
          <>
            <Button variant="secondary" onClick={() => setExpenseModalOpen(false)} disabled={expSaving}>
              Cancel
            </Button>
            <Button variant="primary" loading={expSaving} onClick={() => void handleSaveExpense()}>
              {editingExpense ? "Save changes" : "Save expense"}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveExpense} className="space-y-4">
          <InlineError message={expFormError} />

          {editingExpense?.category?.deleted && (
            <div className="rounded-lg bg-amber-50 ring-1 ring-amber-200 px-3 py-2 text-xs text-amber-900">
              This expense is under <strong>{editingExpense.category.name}</strong>, which has been deleted. It stays
              there unless you choose another category.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Category" required={!editingExpense?.category?.deleted}>
              <Select value={expCategoryId} onChange={(e) => setExpCategoryId(e.target.value)}>
                <option value="">
                  {editingExpense?.category?.deleted ? `${editingExpense.category.name} (deleted)` : "Choose…"}
                </option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Spent on" required>
              <Input type="date" value={expSpentOn} max={serverToday()} onChange={(e) => setExpSpentOn(e.target.value)} />
            </Field>
          </div>

          <Field label="Description" required>
            <Input
              value={expDescription}
              maxLength={255}
              onChange={(e) => setExpDescription(e.target.value)}
              placeholder="e.g. Shop rent, November"
            />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Amount (৳)" required>
              <MoneyInput value={expAmountTaka} onChange={setExpAmountTaka} />
            </Field>
            <Field label="Paid via">
              <Input
                value={expPaidVia}
                maxLength={50}
                list="accounting-paid-via"
                onChange={(e) => setExpPaidVia(e.target.value)}
                placeholder="Cash, bKash, Bank transfer…"
              />
              <datalist id="accounting-paid-via">
                {PAID_VIA_SUGGESTIONS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </Field>
          </div>

          <Field label="Reference" hint="A bill, receipt or cheque number">
            <Input value={expReference} maxLength={100} onChange={(e) => setExpReference(e.target.value)} />
          </Field>

          <Field label="Note">
            <Textarea rows={3} value={expNote} maxLength={2000} onChange={(e) => setExpNote(e.target.value)} />
          </Field>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingExpense)}
        onClose={() => setDeletingExpense(null)}
        onConfirm={handleConfirmDeleteExpense}
        loading={deletingExpenseBusy}
        title="Delete this expense?"
        message={
          deletingExpense ? (
            <span>
              <strong>{deletingExpense.description}</strong> ({formatTaka(deletingExpense.amount)},{" "}
              {formatDate(deletingExpense.spent_on)}) will be removed from the list and from every figure.
            </span>
          ) : null
        }
        confirmLabel="Delete expense"
      />

      {/* ================================================================ CATEGORIES */}
      <Modal
        open={categoryModalOpen}
        onClose={() => setCategoryModalOpen(false)}
        title="Expense categories"
        description="Deleting a category keeps the expenses already under it; they still count."
        size="lg"
      >
        <div className="space-y-6">
          {(editingCategory ? can("accounting.update") : can("accounting.create")) && (
            <form onSubmit={handleSaveCategory} className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  {editingCategory ? `Editing “${editingCategory.name}”` : "Add a category"}
                </h3>
                {editingCategory && can("accounting.create") && (
                  <button type="button" onClick={startNewCategory} className="text-xs font-semibold text-primary hover:underline">
                    Add a new one instead
                  </button>
                )}
              </div>
              <InlineError message={catFormError} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Name" required>
                  <Input value={catName} maxLength={64} onChange={(e) => setCatName(e.target.value)} placeholder="e.g. Internet" />
                </Field>
                <Field label="Description">
                  <Input value={catDescription} maxLength={255} onChange={(e) => setCatDescription(e.target.value)} />
                </Field>
              </div>
              <div className="flex justify-end">
                <Button type="submit" size="sm" variant="primary" loading={catSaving}>
                  {editingCategory ? "Save" : "Add category"}
                </Button>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-sm">
              <THead>
                <th className={th}>Category</th>
                <th className={`${th} text-right`}>Entries</th>
                <th className={`${th} text-right`}>Total (all time)</th>
                <th className={`${th} text-right`}>Actions</th>
              </THead>
              <TBody>
                {categories.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-xs text-slate-400">
                      No categories yet.
                    </td>
                  </tr>
                ) : (
                  categories.map((cat) => (
                    <tr key={cat.id} className="hover:bg-slate-50/70">
                      <td className={td}>
                        <div className="font-semibold text-slate-900">{cat.name}</div>
                        {cat.description && <div className="text-xs text-slate-500">{cat.description}</div>}
                      </td>
                      <td className={`${td} text-right tabular-nums`}>{formatNumber(cat.expenses_count ?? 0)}</td>
                      <td className={`${td} text-right font-semibold tabular-nums`}>{formatTaka(cat.expenses_total ?? 0)}</td>
                      <td className={`${td} text-right`}>
                        <div className="inline-flex items-center justify-end gap-1">
                          {can("accounting.update") && (
                            <IconButton label="Edit category" icon={Edit2} onClick={() => startEditCategory(cat)} />
                          )}
                          {can("accounting.delete") && (
                            <IconButton
                              label="Delete category"
                              icon={Trash2}
                              tone="danger"
                              onClick={() => setDeletingCategory(cat)}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </TBody>
            </table>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingCategory)}
        onClose={() => setDeletingCategory(null)}
        onConfirm={handleConfirmDeleteCategory}
        loading={deletingCategoryBusy}
        title="Delete this category?"
        message={
          deletingCategory ? (
            <span>
              <strong>{deletingCategory.name}</strong> can no longer be chosen for new expenses. Expenses already under
              it are kept and still count.
            </span>
          ) : null
        }
        confirmLabel="Delete category"
      />
    </div>
  );
}

/* ============================================================================================
 * Pieces
 * ========================================================================================== */

function FigureCard({
  title,
  figureKey,
  figure,
  comparedWith,
  subtitle,
  badge,
  badgeTone = "slate",
  highlight,
  loading,
  compact,
}: {
  title: string;
  figureKey: AccountingFigureKey;
  figure: AccountingFigure | undefined;
  comparedWith?: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: BadgeTone;
  highlight?: boolean;
  loading?: boolean;
  compact?: boolean;
}) {
  const t = trend(figureKey, figure);
  const chipClass =
    t?.good === true
      ? "text-emerald-700 bg-emerald-50 ring-1 ring-emerald-200"
      : t?.good === false
        ? "text-rose-700 bg-rose-50 ring-1 ring-rose-200"
        : "text-slate-500 bg-slate-100";
  const negative = (figure?.value ?? 0) < 0;

  return (
    <Card
      className={
        highlight ? "ring-2 ring-primary/25 bg-gradient-to-br from-white via-white to-brand-50/30" : compact ? "p-4" : undefined
      }
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-500">{title}</span>
        {badge && <Badge tone={badgeTone}>{badge}</Badge>}
      </div>

      {loading && !figure ? (
        <div className="mt-3 h-8 w-36 rounded-lg bg-slate-100 animate-pulse" />
      ) : (
        <div className="mt-2 flex items-baseline justify-between gap-2">
          <div
            className={`${compact ? "text-lg" : "text-2xl"} font-extrabold tabular-nums ${
              negative ? "text-rose-600" : "text-slate-900"
            }`}
          >
            {formatFigure(figureKey, figure?.value)}
          </div>
          {t && (
            <span
              className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${chipClass}`}
              title={`${comparedWith ?? "Previous period"}: ${formatFigure(figureKey, figure?.previous)}`}
            >
              {t.direction === "up" ? (
                <ArrowUpRight className="w-3.5 h-3.5" />
              ) : t.direction === "down" ? (
                <ArrowDownRight className="w-3.5 h-3.5" />
              ) : (
                <Minus className="w-3 h-3" />
              )}
              {t.text}
            </span>
          )}
        </div>
      )}

      {subtitle && <p className="mt-1.5 text-xs text-slate-500">{subtitle}</p>}
    </Card>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
      <span className={`w-2.5 h-2.5 rounded-xs ${className}`} /> {label}
    </span>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A short x-axis label from the bucket's start date ("1 Nov", "Nov 2026", "2026"); the tooltip has the full one. */
function axisLabel(period: string, group: AccountingGroup): string {
  const [y, m, d] = period.split("-").map(Number);
  if (group === "year") return String(y);
  if (group === "month") return `${MONTHS[m - 1]} ${y}`;
  return `${d} ${MONTHS[m - 1]}`;
}

/** Rounds up to 1, 2, 2.5 or 5 × a power of ten, so the axis shows round amounts. */
function niceCeiling(value: number): number {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * power >= value) ?? 10;
  return step * power;
}

/**
 * Bars per bucket: revenue, cost of goods, operating costs and net profit (red when negative).
 * Fits the card's width (no sideways scrolling) and keeps the hover details inside the chart,
 * beside the bar, so nothing is cut off at the edges.
 */
function TimelineChart({ timeline }: { timeline: AccountingTimelineResponse }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const points = timeline.points;
  const n = points.length;

  const largest = points.reduce(
    (m, pt) => Math.max(m, pt.revenue, pt.cost_of_goods, pt.courier_charges + pt.expenses, Math.abs(pt.net_profit)),
    0
  );

  if (largest === 0) {
    return (
      <div className="h-40 rounded-xl bg-slate-50 flex flex-col items-center justify-center gap-1 text-center">
        <BarChart3 className="w-5 h-5 text-slate-300" />
        <p className="text-sm font-medium text-slate-600">No sales or expenses in this period</p>
        <p className="text-xs text-slate-400">Try another period, or count sales when ordered.</p>
      </div>
    );
  }

  const top = niceCeiling(largest);
  const ticks = [top, top / 2, 0];
  const height = (v: number) => (v === 0 ? "0%" : `max(2px, ${(Math.abs(v) / top) * 100}%)`);
  const labelEvery = Math.max(1, Math.ceil(n / 10));

  /** Keeps a label under its bar but inside the chart at both ends. */
  const labelStyle = (idx: number): React.CSSProperties => {
    const centre = ((idx + 0.5) / n) * 100;
    if (centre < 8) return { left: `${(idx / n) * 100}%` };
    if (centre > 92) return { right: `${((n - idx - 1) / n) * 100}%` };
    return { left: `${centre}%`, transform: "translateX(-50%)" };
  };

  const hoveredPoint = hovered === null ? null : points[hovered];
  const hoveredCentre = hovered === null ? 0 : ((hovered + 0.5) / n) * 100;
  // Show the details on whichever side of the bar has more room.
  const tooltipStyle: React.CSSProperties =
    hoveredCentre < 50 ? { left: `calc(${hoveredCentre}% + 14px)` } : { right: `calc(${100 - hoveredCentre}% + 14px)` };

  return (
    <div className="flex gap-2">
      <div className="relative w-16 shrink-0 h-48 text-[11px] font-medium text-slate-500 tabular-nums" aria-hidden>
        {ticks.map((t) => (
          <span key={t} className="absolute right-1 -translate-y-1/2 whitespace-nowrap" style={{ top: `${(1 - t / top) * 100}%` }}>
            {formatTaka(t)}
          </span>
        ))}
      </div>

      <div className="relative flex-1 min-w-0">
        <div className="absolute inset-x-0 top-0 h-48 pointer-events-none">
          {ticks.map((t) => (
            <div
              key={t}
              className={`absolute inset-x-0 border-t ${t === 0 ? "border-slate-300" : "border-dashed border-slate-200"}`}
              style={{ top: `${(1 - t / top) * 100}%` }}
            />
          ))}
        </div>

        <div className="relative h-48 flex items-end" onMouseLeave={() => setHovered(null)}>
          {points.map((pt, idx) => {
            const operating = pt.courier_charges + pt.expenses;
            return (
              <div
                key={pt.period}
                onMouseEnter={() => setHovered(idx)}
                className={`flex-1 min-w-0 h-full flex items-end justify-center gap-px px-px rounded-t ${
                  hovered === idx ? "bg-slate-100/80" : ""
                }`}
              >
                <div style={{ height: height(pt.revenue) }} className="flex-1 max-w-2.5 rounded-t-[2px] bg-sky-500" />
                <div style={{ height: height(pt.cost_of_goods) }} className="flex-1 max-w-2.5 rounded-t-[2px] bg-amber-500" />
                <div style={{ height: height(operating) }} className="flex-1 max-w-2.5 rounded-t-[2px] bg-rose-400" />
                <div
                  style={{ height: height(pt.net_profit) }}
                  className={`flex-1 max-w-2.5 rounded-t-[2px] ${pt.net_profit >= 0 ? "bg-emerald-500" : "bg-rose-600"}`}
                />
              </div>
            );
          })}
        </div>

        <div className="relative h-4 mt-2 text-[11px] font-medium text-slate-600" aria-hidden>
          {points.map((pt, idx) =>
            idx % labelEvery === 0 ? (
              <span key={pt.period} className="absolute whitespace-nowrap" style={labelStyle(idx)}>
                {axisLabel(pt.period, timeline.group)}
              </span>
            ) : null
          )}
        </div>

        {hoveredPoint && (
          <div
            className="absolute top-0 z-10 w-56 rounded-xl bg-slate-900 text-white p-3 text-xs shadow-xl space-y-1 pointer-events-none"
            style={tooltipStyle}
          >
            <div className="font-bold border-b border-white/10 pb-1.5 mb-1">
              {hoveredPoint.label}
              <span className="font-normal text-white/60">
                {" "}
                · {formatNumber(hoveredPoint.orders)} {hoveredPoint.orders === 1 ? "order" : "orders"}
              </span>
            </div>
            <TooltipRow tone="text-sky-300" label="Revenue" value={hoveredPoint.revenue} />
            <TooltipRow tone="text-amber-300" label="Cost of goods" value={hoveredPoint.cost_of_goods} />
            <TooltipRow
              tone="text-rose-300"
              label="Operating costs"
              value={hoveredPoint.courier_charges + hoveredPoint.expenses}
            />
            <div className="border-t border-white/10 pt-1 font-bold">
              <TooltipRow
                tone={hoveredPoint.net_profit >= 0 ? "text-emerald-300" : "text-rose-300"}
                label="Net profit"
                value={hoveredPoint.net_profit}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function TooltipRow({ tone, label, value }: { tone: string; label: string; value: number }) {
  return (
    <div className="flex justify-between gap-2">
      <span className={tone}>{label}</span>
      <span className="font-mono">{formatTaka(value)}</span>
    </div>
  );
}

function TotalCell({ label, value, className = "text-slate-900" }: { label: string; value: string; className?: string }) {
  return (
    <div>
      <span className="text-slate-500 block">{label}</span>
      <strong className={`text-sm tabular-nums ${className}`}>{value}</strong>
    </div>
  );
}

function BreakdownTable({ data, loading }: { data: AccountingBreakdownResponse | null; loading: boolean }) {
  if (loading && !data) {
    return (
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px]">
          <TBody>
            <LoadingRows cols={8} rows={5} />
          </TBody>
        </table>
      </div>
    );
  }

  if (!data || data.rows.length === 0) {
    return <EmptyState icon={Layers} title="Nothing to break down for this period" />;
  }

  if (data.by === "expense_category") {
    return (
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px]">
          <THead>
            <th className={`${th} w-12 text-center`}>#</th>
            <th className={th}>Expense category</th>
            <th className={`${th} text-right`}>Entries</th>
            <th className={`${th} text-right`}>Amount</th>
            <th className={`${th} text-right`}>Share</th>
          </THead>
          <TBody>
            {data.rows.map((r, idx) => (
              <tr key={`${r.key ?? "none"}-${idx}`} className="hover:bg-slate-50/70">
                <td className={`${td} text-center text-xs font-semibold text-slate-400 tabular-nums`}>{idx + 1}</td>
                <td className={`${td} font-semibold text-slate-900`}>{r.label}</td>
                <td className={`${td} text-right tabular-nums`}>{formatNumber(r.count)}</td>
                <td className={`${td} text-right font-semibold text-slate-900 tabular-nums`}>{formatTaka(r.amount)}</td>
                <td className={`${td} text-right tabular-nums`}>{formatPercent(r.share_percent)}</td>
              </tr>
            ))}
            {data.others && (
              <tr className="bg-slate-50/60 text-slate-500 italic">
                <td className={`${td} text-center text-xs`}>—</td>
                <td className={td}>Others ({data.others.rows})</td>
                <td className={`${td} text-right tabular-nums`}>{formatNumber(data.others.count)}</td>
                <td className={`${td} text-right tabular-nums`}>{formatTaka(data.others.amount)}</td>
                <td className={`${td} text-right tabular-nums`}>{formatPercent(data.others.share_percent)}</td>
              </tr>
            )}
            <tr className="bg-slate-100/80 font-bold text-slate-900 border-t border-slate-200">
              <td className={td} />
              <td className={td}>Total</td>
              <td className={`${td} text-right tabular-nums`}>{formatNumber(data.totals.count)}</td>
              <td className={`${td} text-right tabular-nums`}>{formatTaka(data.totals.amount)}</td>
              <td className={`${td} text-right tabular-nums`}>100%</td>
            </tr>
          </TBody>
        </table>
      </div>
    );
  }

  const salesLabel = data.measure === "revenue" ? "Revenue" : "Sales";
  const totalMargin = data.totals.sales > 0 ? (data.totals.profit / data.totals.sales) * 100 : null;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px]">
        <THead>
          <th className={`${th} w-12 text-center`}>#</th>
          <th className={th}>Name</th>
          <th className={`${th} text-right`}>Orders</th>
          <th className={`${th} text-right`}>Qty</th>
          <th className={`${th} text-right`}>{salesLabel}</th>
          <th className={`${th} text-right`}>Cost</th>
          <th className={`${th} text-right`}>Profit</th>
          <th className={`${th} text-right`}>Margin</th>
          <th className={`${th} text-right`}>Share</th>
        </THead>
        <TBody>
          {data.rows.map((r, idx) => (
            <tr key={`${r.key ?? "none"}-${idx}`} className="hover:bg-slate-50/70">
              <td className={`${td} text-center text-xs font-semibold text-slate-400 tabular-nums`}>{idx + 1}</td>
              <td className={`${td} font-semibold text-slate-900`}>{r.label}</td>
              <td className={`${td} text-right tabular-nums`}>{r.orders === undefined ? "—" : formatNumber(r.orders)}</td>
              <td className={`${td} text-right tabular-nums`}>{r.quantity === undefined ? "—" : formatNumber(r.quantity)}</td>
              <td className={`${td} text-right font-semibold text-slate-900 tabular-nums`}>{formatTaka(r.sales)}</td>
              <td className={`${td} text-right text-amber-700 tabular-nums`}>{formatTaka(r.cost)}</td>
              <td className={`${td} text-right font-bold tabular-nums ${r.profit >= 0 ? "text-emerald-700" : "text-rose-600"}`}>
                {formatTaka(r.profit)}
              </td>
              <td className={`${td} text-right tabular-nums`}>{formatPercent(r.margin_percent)}</td>
              <td className={`${td} text-right tabular-nums`}>{formatPercent(r.share_percent)}</td>
            </tr>
          ))}
          {data.others && (
            <tr className="bg-slate-50/60 text-slate-500 italic">
              <td className={`${td} text-center text-xs`}>—</td>
              <td className={td}>Others ({data.others.rows})</td>
              <td className={`${td} text-right tabular-nums`}>
                {data.others.orders === undefined ? "—" : formatNumber(data.others.orders)}
              </td>
              <td className={`${td} text-right tabular-nums`}>
                {data.others.quantity === undefined ? "—" : formatNumber(data.others.quantity)}
              </td>
              <td className={`${td} text-right tabular-nums`}>{formatTaka(data.others.sales)}</td>
              <td className={`${td} text-right tabular-nums`}>{formatTaka(data.others.cost)}</td>
              <td className={`${td} text-right tabular-nums`}>{formatTaka(data.others.profit)}</td>
              <td className={`${td} text-right tabular-nums`}>{formatPercent(data.others.margin_percent)}</td>
              <td className={`${td} text-right tabular-nums`}>{formatPercent(data.others.share_percent)}</td>
            </tr>
          )}
          <tr className="bg-slate-100/80 font-bold text-slate-900 border-t border-slate-200">
            <td className={td} />
            <td className={td}>Total</td>
            <td className={`${td} text-right tabular-nums`}>{formatNumber(data.totals.orders)}</td>
            <td className={`${td} text-right tabular-nums`}>{formatNumber(data.totals.quantity)}</td>
            <td className={`${td} text-right tabular-nums`}>{formatTaka(data.totals.sales)}</td>
            <td className={`${td} text-right tabular-nums`}>{formatTaka(data.totals.cost)}</td>
            <td className={`${td} text-right tabular-nums`}>{formatTaka(data.totals.profit)}</td>
            <td className={`${td} text-right tabular-nums`}>{formatPercent(totalMargin)}</td>
            <td className={`${td} text-right tabular-nums`}>100%</td>
          </tr>
        </TBody>
      </table>
    </div>
  );
}

function CashPanel({ cash, loading }: { cash: AccountingCashResponse | null; loading: boolean }) {
  const collectedShare = cash && cash.sales.billed > 0 ? (cash.sales.collected / cash.sales.billed) * 100 : null;

  return (
    <Card className="space-y-5">
      <div>
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Wallet className="w-4 h-4 text-primary" />
          Cash
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">What customers were billed for this period’s sales, and how much came in.</p>
      </div>

      {loading && !cash ? (
        <div className="h-40 flex items-center justify-center">
          <Spinner />
        </div>
      ) : !cash ? (
        <p className="text-sm text-slate-500">The cash figures could not be loaded.</p>
      ) : (
        <>
          <div className="space-y-2">
            <div className="flex items-baseline justify-between text-sm">
              <span className="text-slate-600">
                Collected <strong className="text-slate-900">{formatTaka(cash.sales.collected)}</strong> of{" "}
                {formatTaka(cash.sales.billed)}
              </span>
              <span className="text-xs font-semibold text-slate-500">{formatPercent(collectedShare)}</span>
            </div>
            <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full bg-emerald-500" style={{ width: `${Math.min(100, collectedShare ?? 0)}%` }} />
            </div>
            {cash.sales.due > 0 && <p className="text-xs text-amber-700">Still due: {formatTaka(cash.sales.due)}</p>}
          </div>

          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-xs">
              <THead>
                <th className={th}>Payment method</th>
                <th className={`${th} text-right`}>Orders</th>
                <th className={`${th} text-right`}>Billed</th>
                <th className={`${th} text-right`}>Collected</th>
                <th className={`${th} text-right`}>Due</th>
              </THead>
              <TBody>
                {cash.sales.by_payment_method.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-xs text-slate-400">
                      No sales in this period.
                    </td>
                  </tr>
                ) : (
                  cash.sales.by_payment_method.map((m) => (
                    <tr key={m.method} className="hover:bg-slate-50/70">
                      <td className={`${td} font-semibold text-slate-900`}>{m.label}</td>
                      <td className={`${td} text-right tabular-nums`}>{formatNumber(m.orders)}</td>
                      <td className={`${td} text-right tabular-nums`}>{formatTaka(m.billed)}</td>
                      <td className={`${td} text-right text-emerald-700 font-semibold tabular-nums`}>{formatTaka(m.collected)}</td>
                      <td className={`${td} text-right text-amber-700 tabular-nums`}>{formatTaka(m.due)}</td>
                    </tr>
                  ))
                )}
              </TBody>
            </table>
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700 uppercase tracking-wider">Owed right now (any period)</span>
              <span className="font-bold text-amber-700 tabular-nums">{formatTaka(cash.outstanding.total)}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <OwedTile label="Not shipped yet" part={cash.outstanding.not_shipped} />
              <OwedTile label="With the courier" part={cash.outstanding.with_courier} />
              <OwedTile label="Delivered, not paid" part={cash.outstanding.delivered} urgent />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 p-3">
              <span className="text-slate-500 block">Refunds paid</span>
              <strong className="text-sm text-rose-600 tabular-nums">{formatTaka(cash.refunds_paid.amount)}</strong>
              <span className="text-slate-400"> · {formatNumber(cash.refunds_paid.count)}</span>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <span className="text-slate-500 block">Online payments received</span>
              <strong className="text-sm text-slate-900 tabular-nums">{formatTaka(cash.online_payments_received.amount)}</strong>
              <span className="text-slate-400"> · {formatNumber(cash.online_payments_received.count)}</span>
            </div>
          </div>
        </>
      )}
    </Card>
  );
}

function OwedTile({ label, part, urgent }: { label: string; part: { orders: number; due: number }; urgent?: boolean }) {
  const highlight = urgent && part.due > 0;
  return (
    <div className={`rounded-lg px-3 py-2 ring-1 ${highlight ? "bg-rose-50 ring-rose-200" : "bg-amber-50/60 ring-amber-200"}`}>
      <div className={`text-[11px] font-semibold ${highlight ? "text-rose-800" : "text-amber-900"}`}>{label}</div>
      <div className={`text-sm font-bold tabular-nums ${highlight ? "text-rose-700" : "text-amber-800"}`}>{formatTaka(part.due)}</div>
      <div className="text-[11px] text-slate-500">{formatNumber(part.orders)} orders</div>
    </div>
  );
}

function StockPanel({ stock, loading }: { stock: AccountingStockResponse | null; loading: boolean }) {
  const margin =
    stock && stock.on_hand.retail_value > 0 ? (stock.on_hand.potential_profit / stock.on_hand.retail_value) * 100 : null;

  return (
    <Card className="space-y-5">
      <div>
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Boxes className="w-4 h-4 text-primary" />
          Stock
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Buying stock is not an expense: it becomes cost of goods when it is sold.
        </p>
      </div>

      {loading && !stock ? (
        <div className="h-40 flex items-center justify-center">
          <Spinner />
        </div>
      ) : !stock ? (
        <p className="text-sm text-slate-500">The stock figures could not be loaded.</p>
      ) : (
        <>
          <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200/70">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Bought in this period</span>
            <div className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">{formatTaka(stock.purchases.cost)}</div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {formatNumber(stock.purchases.units)} units in {formatNumber(stock.purchases.entries)} purchase entries
            </p>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">On the shelf now</span>
              <Badge tone="slate">
                {formatNumber(stock.on_hand.units)} units · {formatNumber(stock.on_hand.variants)} variants
              </Badge>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
                <span className="text-[11px] font-semibold text-slate-500">At cost</span>
                <div className="text-base font-bold text-slate-900 tabular-nums">{formatTaka(stock.on_hand.cost_value)}</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
                <span className="text-[11px] font-semibold text-slate-500">At selling price</span>
                <div className="text-base font-bold text-sky-700 tabular-nums">{formatTaka(stock.on_hand.retail_value)}</div>
              </div>
              <div className="rounded-xl bg-emerald-50/60 p-3 ring-1 ring-emerald-200">
                <span className="text-[11px] font-semibold text-emerald-700">Potential profit</span>
                <div className="text-base font-bold text-emerald-800 tabular-nums">{formatTaka(stock.on_hand.potential_profit)}</div>
                <span className="text-[11px] text-emerald-700">{formatPercent(margin)} of selling price</span>
              </div>
            </div>
            {stock.on_hand.variants_without_cost > 0 && (
              <p className="mt-3 text-xs text-amber-700 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                {stock.on_hand.variants_without_cost === 1
                  ? "1 variant in stock has no cost price, so it counts as ৳0 at cost."
                  : `${formatNumber(stock.on_hand.variants_without_cost)} variants in stock have no cost price, so they count as ৳0 at cost.`}
              </p>
            )}
          </div>
        </>
      )}
    </Card>
  );
}

function ProfitAndLossTable({ pnl }: { pnl: ProfitAndLossResponse }) {
  const showPrevious = pnl.previous_period !== null;
  const statement = pnl.lines.filter((l) => l.kind !== "memo");
  const memos = pnl.lines.filter((l) => l.kind === "memo");

  const money = (amount: number | null, kind: string) => {
    if (amount === null) return "—";
    return kind === "deduction" ? `(${formatTaka(Math.abs(amount))})` : formatTaka(amount);
  };

  return (
    <div className="p-5 sm:p-6 space-y-5">
      <div className="rounded-xl border border-slate-200 overflow-hidden overflow-x-auto">
        <table className="w-full text-sm min-w-[480px]">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className={th}>Line</th>
              <th className={`${th} text-right`}>This period</th>
              {showPrevious && <th className={`${th} text-right`}>{formatRange(pnl.previous_period)}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {statement.map((line) => {
              const isTotal = line.kind === "total";
              const isSubtotal = line.kind === "subtotal";
              const isDeduction = line.kind === "deduction";
              const rowClass = isTotal
                ? "bg-brand-50/50 font-bold text-slate-900 border-t-2 border-double border-slate-300"
                : isSubtotal
                  ? "bg-slate-50/90 font-bold text-slate-900 border-t border-slate-300"
                  : "hover:bg-slate-50/50";
              const amountClass = isTotal
                ? line.amount >= 0
                  ? "text-emerald-700 font-extrabold text-base"
                  : "text-rose-700 font-extrabold text-base"
                : isDeduction
                  ? "text-rose-600"
                  : "text-slate-900";
              return (
                <tr key={line.key} className={rowClass}>
                  <td className={`px-4 py-3 ${isDeduction ? "pl-8 text-slate-600" : ""}`}>{line.label}</td>
                  <td className={`px-4 py-3 text-right tabular-nums ${amountClass}`}>{money(line.amount, line.kind)}</td>
                  {showPrevious && (
                    <td className="px-4 py-3 text-right tabular-nums text-slate-500">{money(line.previous, line.kind)}</td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-3 text-xs">
        <span className="rounded-lg bg-slate-50 ring-1 ring-slate-200 px-3 py-2">
          Gross margin <strong className="text-slate-900">{formatPercent(pnl.gross_margin_percent)}</strong>
        </span>
        <span className="rounded-lg bg-slate-50 ring-1 ring-slate-200 px-3 py-2">
          Net margin <strong className="text-slate-900">{formatPercent(pnl.net_margin_percent)}</strong>
        </span>
        {memos.map((m) => (
          <span key={m.key} className="rounded-lg bg-slate-50 ring-1 ring-slate-200 px-3 py-2 text-slate-500">
            {m.label}: <strong className="text-slate-700">{formatTaka(m.amount)}</strong>
          </span>
        ))}
      </div>

      {pnl.missing_costs.lines > 0 && (
        <p className="text-xs text-amber-700 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5" />
          {formatTaka(pnl.missing_costs.sales)} of sales had no cost price, so profit is shown higher than it really is.
        </p>
      )}
    </div>
  );
}
