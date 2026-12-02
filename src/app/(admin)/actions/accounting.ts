"use server";

/**
 * Accounting page server actions. Shapes and parameters follow the backend's ACCOUNTING_API.md:
 * every figure endpoint takes `preset` (or `from` + `to`) and `basis`.
 */

import { adminList, adminRequest, adminVoid, type PaginationMeta } from "./_request";
import type { ActionResponse } from "@/lib/api-client/status-handler";
import type {
  AccountingBasis,
  AccountingBreakdownBy,
  AccountingBreakdownResponse,
  AccountingBreakdownSort,
  AccountingCashResponse,
  AccountingGroup,
  AccountingPreset,
  AccountingStockResponse,
  AccountingSummaryResponse,
  AccountingTimelineResponse,
  ExpenseCategory,
  ExpenseInput,
  ExpenseRecord,
  ProfitAndLossResponse,
} from "@/types/accounting";

/** The period every figure endpoint takes: a preset, or a custom `from`/`to` range. */
export interface AccountingPeriodQuery {
  preset?: AccountingPreset;
  from?: string;
  to?: string;
  basis?: AccountingBasis;
}

function periodParams(q: AccountingPeriodQuery) {
  return q.preset
    ? { preset: q.preset, basis: q.basis }
    : { from: q.from, to: q.to, basis: q.basis };
}

export async function getAccountingSummaryAction(
  q: AccountingPeriodQuery
): Promise<ActionResponse<AccountingSummaryResponse>> {
  return adminRequest("GET", "GET_ADMIN_ACCOUNTING_SUMMARY", "Failed to load the accounting summary", {
    params: periodParams(q),
  });
}

/** `group` left out lets the server choose: days up to 62 days, weeks up to a year, then months. */
export async function getAccountingTimelineAction(
  q: AccountingPeriodQuery & { group?: AccountingGroup }
): Promise<ActionResponse<AccountingTimelineResponse>> {
  return adminRequest("GET", "GET_ADMIN_ACCOUNTING_TIMELINE", "Failed to load the chart", {
    params: { ...periodParams(q), group: q.group },
  });
}

export async function getAccountingBreakdownAction(
  q: AccountingPeriodQuery & { by: AccountingBreakdownBy; sort?: AccountingBreakdownSort; limit?: number }
): Promise<ActionResponse<AccountingBreakdownResponse>> {
  return adminRequest("GET", "GET_ADMIN_ACCOUNTING_BREAKDOWN", "Failed to load the breakdown", {
    params: {
      ...periodParams(q),
      by: q.by,
      sort: q.by === "expense_category" ? undefined : q.sort,
      limit: q.limit ?? 10,
    },
  });
}

export async function getAccountingCashAction(
  q: AccountingPeriodQuery
): Promise<ActionResponse<AccountingCashResponse>> {
  return adminRequest("GET", "GET_ADMIN_ACCOUNTING_CASH", "Failed to load the cash figures", {
    params: periodParams(q),
  });
}

export async function getAccountingStockAction(
  q: AccountingPeriodQuery
): Promise<ActionResponse<AccountingStockResponse>> {
  return adminRequest("GET", "GET_ADMIN_ACCOUNTING_STOCK", "Failed to load the stock figures", {
    params: periodParams(q),
  });
}

export async function getAccountingProfitAndLossAction(
  q: AccountingPeriodQuery
): Promise<ActionResponse<ProfitAndLossResponse>> {
  return adminRequest("GET", "GET_ADMIN_ACCOUNTING_PROFIT_AND_LOSS", "Failed to load the profit and loss statement", {
    params: periodParams(q),
  });
}

/** Expense categories, alphabetical. One page of 100 fills a dropdown. */
export async function getExpenseCategoriesAction(): Promise<ActionResponse<ExpenseCategory[]>> {
  const res = await adminList<ExpenseCategory>(
    "GET_ADMIN_EXPENSE_CATEGORIES",
    "Failed to load expense categories",
    { per_page: 100 }
  );
  if (!res.success) return res;
  return { success: true, data: res.data.data };
}

export async function createExpenseCategoryAction(body: {
  name: string;
  description?: string | null;
}): Promise<ActionResponse<ExpenseCategory>> {
  return adminRequest("POST", "CREATE_ADMIN_EXPENSE_CATEGORY", "Failed to add the category", { body, retries: 0 });
}

export async function updateExpenseCategoryAction(
  id: number,
  body: { name?: string; description?: string | null }
): Promise<ActionResponse<ExpenseCategory>> {
  return adminRequest("PUT", "UPDATE_ADMIN_EXPENSE_CATEGORY", "Failed to update the category", {
    pathParams: { id },
    body,
  });
}

export async function deleteExpenseCategoryAction(id: number): Promise<ActionResponse<true>> {
  return adminVoid("DELETE", "DELETE_ADMIN_EXPENSE_CATEGORY", "Failed to delete the category", {
    pathParams: { id },
  });
}

/** Expenses, newest first. `totalAmount` adds up everything the filters match, not just this page. */
export async function getExpensesAction(params: {
  from?: string;
  to?: string;
  category_id?: number | string;
  q?: string;
  page?: number;
  per_page?: number;
}): Promise<ActionResponse<{ items: ExpenseRecord[]; meta: PaginationMeta; totalAmount: number }>> {
  const res = await adminList<ExpenseRecord>("GET_ADMIN_EXPENSES", "Failed to load expenses", {
    from: params.from,
    to: params.to,
    category_id: params.category_id,
    q: params.q,
    page: params.page ?? 1,
    per_page: params.per_page ?? 25,
  });
  if (!res.success) return res;
  return {
    success: true,
    data: {
      items: res.data.data,
      meta: res.data.meta,
      totalAmount: res.data.meta.counts?.total_amount ?? 0,
    },
  };
}

export async function createExpenseAction(body: ExpenseInput): Promise<ActionResponse<ExpenseRecord>> {
  return adminRequest("POST", "CREATE_ADMIN_EXPENSE", "Failed to save the expense", { body, retries: 0 });
}

export async function updateExpenseAction(
  id: number,
  body: Partial<ExpenseInput>
): Promise<ActionResponse<ExpenseRecord>> {
  return adminRequest("PUT", "UPDATE_ADMIN_EXPENSE", "Failed to update the expense", {
    pathParams: { id },
    body,
  });
}

export async function deleteExpenseAction(id: number): Promise<ActionResponse<true>> {
  return adminVoid("DELETE", "DELETE_ADMIN_EXPENSE", "Failed to delete the expense", {
    pathParams: { id },
  });
}
