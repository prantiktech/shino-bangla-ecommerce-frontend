"use server";

import { adminList, adminRequest, QueryParams } from "./_request";
import type {
  AdminOrderDetail,
  AdminOrderRow,
  OrderableVariant,
  OrderAddressUpdate,
  OrdersSummary,
  ShipmentBookingPayload,
  ShipmentScanPayload,
  ShipmentScanResult,
  StaffOrderPayload,
  StaffOrderQuote,
  StaffOrderQuoteInput,
} from "@/types/admin-orders";

/** Couriers can take a few seconds to answer; never resend a booking automatically. */
const COURIER_CALL = { timeout: 60000, retries: 0 } as const;

/**
 * GET /admin/orders — paginated; filters: status, payment_status, payment_method, source,
 * courier, q, product, customer_id, zone_id, from, to (YYYY-MM-DD), page, per_page.
 */
export async function getAdminOrdersAction(params?: QueryParams) {
  return adminList<AdminOrderRow>("GET_ADMIN_ORDERS", "Failed to load orders", params);
}

/** GET /admin/orders/summary — counts per step and payment status, sales total and average for a period. */
export async function getAdminOrdersSummaryAction(params?: { from?: string; to?: string }) {
  return adminRequest<OrdersSummary>("GET", "GET_ADMIN_ORDERS_SUMMARY", "Failed to load the order summary", { params });
}

/** GET /admin/orders/variants — Create Order product search (needs orders.create). */
export async function searchOrderableVariantsAction(q: string) {
  return adminRequest<OrderableVariant[]>("GET", "GET_ADMIN_ORDERABLE_VARIANTS", "Failed to search products", {
    params: { q: q.trim() },
  });
}

/** POST /admin/orders/quote — totals so far, and whose account the order will go to. */
export async function quoteAdminOrderAction(input: StaffOrderQuoteInput) {
  return adminRequest<StaffOrderQuote>("POST", "QUOTE_ADMIN_ORDER", "Failed to work out the totals", { body: input });
}

/**
 * POST /admin/orders — staff place an order for a customer. Never retried automatically;
 * the Idempotency-Key makes a repeated click return the same order.
 */
export async function createAdminOrderAction(payload: StaffOrderPayload, idempotencyKey: string) {
  return adminRequest<AdminOrderDetail>("POST", "CREATE_ADMIN_ORDER", "Failed to place the order", {
    body: payload,
    retries: 0,
    timeout: 30000,
    headers: { "Idempotency-Key": idempotencyKey },
  });
}

export async function getAdminOrderAction(id: number | string) {
  return adminRequest<AdminOrderDetail>("GET", "GET_ADMIN_ORDER", "Order not found", { pathParams: { id } });
}

export async function updateAdminOrderStatusAction(id: number | string, status: string, note?: string) {
  return adminRequest<AdminOrderDetail>("POST", "UPDATE_ADMIN_ORDER_STATUS", "Failed to update the order status", {
    pathParams: { id },
    body: { status, note: note?.trim() || null },
  });
}

/**
 * PATCH /admin/orders/{id}/address — change the receiver's name, phone and delivery address.
 * A district in another zone recalculates the delivery charge unless `keep_delivery_charge`
 * is sent or `delivery.charge_locked` is true.
 */
export async function updateAdminOrderAddressAction(id: number | string, payload: OrderAddressUpdate) {
  return adminRequest<AdminOrderDetail>("PATCH", "UPDATE_ADMIN_ORDER_ADDRESS", "Failed to update the delivery address", {
    pathParams: { id },
    body: payload,
  });
}

/**
 * POST /admin/orders/{id}/payment — mark paid, partially_paid, or unpaid.
 * When `payment_status` is `partially_paid`, `amount` (integer poisha) is required (`1` to `grand_total - 1`);
 * omit `amount` for `paid` or `unpaid`.
 */
export async function setAdminOrderPaymentAction(
  id: number | string,
  paymentStatus: "paid" | "unpaid" | "partially_paid",
  note?: string,
  amount?: number
) {
  const body: Record<string, unknown> = {
    payment_status: paymentStatus,
    note: note?.trim() || null,
  };
  if (paymentStatus === "partially_paid" && typeof amount === "number") {
    body.amount = Math.round(amount);
  }
  return adminRequest<AdminOrderDetail>("POST", "UPDATE_ADMIN_ORDER_PAYMENT", "Failed to update the payment", {
    pathParams: { id },
    body,
  });
}

/* ------------------------------------------------------------------ */
/* Shipping with a courier                                            */
/* ------------------------------------------------------------------ */

/** POST /admin/orders/{id}/shipment — book a packed order; answers with the whole order, now Shipped. */
export async function bookAdminOrderShipmentAction(id: number, payload: ShipmentBookingPayload) {
  return adminRequest<AdminOrderDetail>("POST", "BOOK_ADMIN_ORDER_SHIPMENT", "The courier booking failed", {
    pathParams: { id },
    body: payload,
    ...COURIER_CALL,
  });
}

/** POST /admin/orders/{id}/shipment/sync — ask the courier where the parcel is now. */
export async function syncAdminOrderShipmentAction(id: number) {
  return adminRequest<AdminOrderDetail>("POST", "SYNC_ADMIN_ORDER_SHIPMENT", "Could not get an update from the courier", {
    pathParams: { id },
    ...COURIER_CALL,
  });
}

/**
 * POST /admin/shipments/scan — ship a packed order from its invoice barcode.
 * Leave `courier` out to ship by hand. Pathao/RedX may answer `needs_area`.
 */
export async function scanAdminShipmentAction(payload: ShipmentScanPayload) {
  return adminRequest<ShipmentScanResult>("POST", "SCAN_ADMIN_SHIPMENT", "The scan could not be processed", {
    body: payload,
    ...COURIER_CALL,
  });
}

/** POST /admin/returns/scan — a shipped or delivered order becomes Returned. */
export async function scanAdminReturnAction(payload: { number: string; note?: string }) {
  return adminRequest<AdminOrderDetail>("POST", "SCAN_ADMIN_RETURN", "The return could not be recorded", {
    body: { number: payload.number, note: payload.note?.trim() || null },
    retries: 0,
  });
}
