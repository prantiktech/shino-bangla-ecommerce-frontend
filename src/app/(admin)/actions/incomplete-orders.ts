"use server";

import { adminList, adminRequest, QueryParams } from "./_request";
import type { IncompleteOrder, IncompleteOrderUpdate } from "@/types/admin-orders";

/**
 * GET /admin/incomplete-orders — most recently active first.
 * Filters: status ('open' | 'contacted' | 'converted'), source ('cart' | 'buy_now'),
 * logged_in (1 | 0), from, to (last activity), q (name/phone/email), page, per_page.
 * `meta.statuses` counts each status.
 */
export async function getAdminIncompleteOrdersAction(params?: QueryParams) {
  return adminList<IncompleteOrder>(
    "GET_ADMIN_INCOMPLETE_ORDERS",
    "Failed to load incomplete orders",
    params
  );
}

/**
 * GET /admin/incomplete-orders/{id}
 */
export async function getAdminIncompleteOrderAction(id: number | string) {
  return adminRequest<IncompleteOrder>(
    "GET",
    "GET_ADMIN_INCOMPLETE_ORDER",
    "Incomplete order not found",
    { pathParams: { id } }
  );
}

/**
 * PATCH /admin/incomplete-orders/{id}
 * `status` ('open' | 'contacted'), `admin_note`, and the customer's details
 * (name, phone, email, address, note). Only fields sent change. Details are refused once converted.
 */
export async function updateAdminIncompleteOrderAction(id: number | string, payload: IncompleteOrderUpdate) {
  return adminRequest<IncompleteOrder>(
    "PATCH",
    "UPDATE_ADMIN_INCOMPLETE_ORDER",
    "Failed to update incomplete order",
    {
      pathParams: { id },
      body: payload,
    }
  );
}

/**
 * POST /admin/incomplete-orders/{id}/complete — place it as a cash-on-delivery order at today's prices.
 * Answers the record, now `converted`, with `order` {id, number}. Needs name, phone, address line 1 and district.
 */
export async function completeAdminIncompleteOrderAction(id: number | string) {
  return adminRequest<IncompleteOrder>(
    "POST",
    "COMPLETE_ADMIN_INCOMPLETE_ORDER",
    "Failed to complete the order",
    { pathParams: { id } }
  );
}
