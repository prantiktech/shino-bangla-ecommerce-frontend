/**
 * Accounting page types, matching the backend's ACCOUNTING_API.md.
 * Money is integer poisha (100 = ৳1). Fields ending in `_percent` are ready-to-show
 * percentages with one decimal (57.4 = 57.4%), or null when there is nothing to divide by.
 */

export type AccountingPreset =
  | "today"
  | "yesterday"
  | "this_week"
  | "last_week"
  | "last_7_days"
  | "this_month"
  | "last_month"
  | "last_30_days"
  | "this_year"
  | "last_year"
  | "all_time";

/** When an order counts as a sale: the day it was delivered (default) or the day it was placed. */
export type AccountingBasis = "delivered" | "placed";

export type AccountingGroup = "day" | "week" | "month" | "year";

export type AccountingBreakdownBy =
  | "product"
  | "category"
  | "payment_method"
  | "source"
  | "district"
  | "expense_category";

export type AccountingBreakdownSort = "sales" | "profit" | "cost" | "quantity" | "orders";

export interface AccountingPeriod {
  from: string;
  to: string;
  days: number;
  basis: AccountingBasis;
  preset: AccountingPreset | null;
}

export interface AccountingFigure {
  value: number | null;
  previous: number | null;
  change: number | null;
  change_percent: number | null;
}

export type AccountingFigureKey =
  | "orders"
  | "items_sold"
  | "gross_sales"
  | "discounts"
  | "net_sales"
  | "delivery_income"
  | "refunds"
  | "revenue"
  | "vat_collected"
  | "customers_paid"
  | "cost_of_goods"
  | "gross_profit"
  | "gross_margin_percent"
  | "courier_charges"
  | "expenses"
  | "operating_costs"
  | "net_profit"
  | "net_margin_percent"
  | "average_order_value"
  | "average_profit_per_order"
  | "average_net_profit_per_order";

export interface AccountingMissingCosts {
  lines: number;
  sales: number;
  share_percent?: number | null;
}

export interface AccountingSummaryResponse {
  period: AccountingPeriod;
  previous_period: AccountingPeriod | null;
  figures: Record<AccountingFigureKey, AccountingFigure>;
  missing_costs: AccountingMissingCosts;
}

export interface AccountingTimelineValues {
  orders: number;
  net_sales: number;
  revenue: number;
  cost_of_goods: number;
  gross_profit: number;
  courier_charges: number;
  expenses: number;
  net_profit: number;
}

export interface AccountingTimelinePoint extends AccountingTimelineValues {
  /** The bucket's start date; unique, use it as the key. */
  period: string;
  label: string;
  from: string;
  to: string;
}

export interface AccountingTimelineResponse {
  period: AccountingPeriod;
  group: AccountingGroup;
  points: AccountingTimelinePoint[];
  totals: AccountingTimelineValues;
}

/** A row of a sales breakdown (by product, category, payment method, source or district). */
export interface AccountingSalesRow {
  key: string | number | null;
  label: string;
  orders?: number;
  quantity?: number;
  sales: number;
  cost: number;
  profit: number;
  margin_percent: number | null;
  share_percent: number | null;
}

/** A row of the expense-category breakdown. */
export interface AccountingExpenseRow {
  key: number | null;
  label: string;
  count: number;
  amount: number;
  share_percent: number | null;
}

export interface AccountingSalesBreakdown {
  period: AccountingPeriod;
  by: Exclude<AccountingBreakdownBy, "expense_category">;
  /** `goods_sales` (product, category) or `revenue` (payment method, source, district). */
  measure: "goods_sales" | "revenue";
  sort: AccountingBreakdownSort;
  rows: AccountingSalesRow[];
  others: (Omit<AccountingSalesRow, "key" | "label"> & { rows: number }) | null;
  totals: { orders: number; quantity: number; sales: number; cost: number; profit: number };
}

export interface AccountingExpenseBreakdown {
  period: AccountingPeriod;
  by: "expense_category";
  measure: "expenses";
  rows: AccountingExpenseRow[];
  others: (Omit<AccountingExpenseRow, "key" | "label"> & { rows: number }) | null;
  totals: { count: number; amount: number };
}

export type AccountingBreakdownResponse = AccountingSalesBreakdown | AccountingExpenseBreakdown;

export interface AccountingCashResponse {
  period: AccountingPeriod;
  sales: {
    billed: number;
    collected: number;
    due: number;
    by_payment_method: Array<{
      method: string;
      label: string;
      orders: number;
      billed: number;
      collected: number;
      due: number;
    }>;
  };
  /** Right now, whatever the period. */
  outstanding: {
    not_shipped: { orders: number; due: number };
    with_courier: { orders: number; due: number };
    delivered: { orders: number; due: number };
    total: number;
  };
  refunds_paid: { count: number; amount: number };
  online_payments_received: { count: number; amount: number };
}

export interface AccountingStockResponse {
  period: AccountingPeriod;
  purchases: { entries: number; units: number; cost: number };
  /** Right now: what is on the shelf. */
  on_hand: {
    variants: number;
    units: number;
    cost_value: number;
    retail_value: number;
    potential_profit: number;
    variants_without_cost: number;
  };
}

export interface ProfitAndLossLine {
  key: string;
  label: string;
  kind: "amount" | "deduction" | "subtotal" | "total" | "memo";
  amount: number;
  previous: number | null;
}

export interface ProfitAndLossResponse {
  period: AccountingPeriod;
  previous_period: AccountingPeriod | null;
  lines: ProfitAndLossLine[];
  gross_margin_percent: number | null;
  net_margin_percent: number | null;
  missing_costs: AccountingMissingCosts;
}

export interface ExpenseCategory {
  id: number;
  name: string;
  description: string | null;
  /** All time. */
  expenses_count?: number;
  /** All time, poisha. */
  expenses_total?: number;
  created_at?: string;
  updated_at?: string;
}

export interface ExpenseRecord {
  id: number;
  category: { id: number; name: string; deleted: boolean } | null;
  amount: number; // poisha
  spent_on: string; // YYYY-MM-DD
  description: string;
  paid_via: string | null;
  reference: string | null;
  note: string | null;
  recorded_by: { id: number; name: string } | null;
  created_at: string;
  updated_at: string;
}

export interface ExpenseInput {
  expense_category_id: number;
  amount: number; // poisha
  spent_on: string;
  description: string;
  paid_via?: string | null;
  reference?: string | null;
  note?: string | null;
}
