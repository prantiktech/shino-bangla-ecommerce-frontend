import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";

import { API_BASE_URL } from "@/lib/api/config";
import { ApiEndpoints } from "@/lib/api-client/endpoints";

const MAX_ORDERS = 100;
const UPSTREAM_TIMEOUT_MS = 90_000;

function fallbackFilename(count: number): string {
  const today = new Date().toISOString().slice(0, 10);
  return `invoices-${today}-${count}-orders.pdf`;
}

/**
 * POST /api/admin/orders/invoices
 * Proxies `{ ids: number[] }` to `POST /api/v1/admin/orders/invoices` using the
 * signed-in staff member's `admin_token` cookie and streams the combined A4 PDF back.
 */
export async function POST(request: NextRequest) {
  const cookieStore = await cookies();
  const token = cookieStore.get("admin_token")?.value;
  if (!token) {
    return NextResponse.json(
      { message: "Please sign in to the admin panel again.", code: "UNAUTHENTICATED" },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: "Invalid JSON request body.", code: "BAD_REQUEST" },
      { status: 400 }
    );
  }

  const rawIds =
    body && typeof body === "object" && "ids" in body
      ? (body as { ids: unknown }).ids
      : undefined;

  if (!Array.isArray(rawIds)) {
    return NextResponse.json(
      {
        message: "Send the order ids as a list.",
        code: "VALIDATION_FAILED",
        errors: { ids: ["Send the order ids as a list."] },
      },
      { status: 422 }
    );
  }

  if (rawIds.length === 0) {
    return NextResponse.json(
      {
        message: "Select at least one order.",
        code: "VALIDATION_FAILED",
        errors: { ids: ["Select at least one order."] },
      },
      { status: 422 }
    );
  }

  if (rawIds.length > MAX_ORDERS) {
    return NextResponse.json(
      {
        message: `Print at most ${MAX_ORDERS} orders at a time.`,
        code: "VALIDATION_FAILED",
        errors: { ids: [`Print at most ${MAX_ORDERS} orders at a time.`] },
      },
      { status: 422 }
    );
  }

  const ids: number[] = [];
  const seen = new Set<number>();
  const errors: Record<string, string[]> = {};

  rawIds.forEach((value, idx) => {
    if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
      errors[`ids.${idx}`] = ["Each order id must be a number."];
      return;
    }
    if (seen.has(value)) {
      errors[`ids.${idx}`] = ["An order is listed more than once."];
      return;
    }
    seen.add(value);
    ids.push(value);
  });

  if (Object.keys(errors).length > 0) {
    const firstMsg = Object.values(errors)[0][0];
    return NextResponse.json(
      { message: firstMsg, code: "VALIDATION_FAILED", errors },
      { status: 422 }
    );
  }

  const upstreamUrl = `${API_BASE_URL}${ApiEndpoints.BULK_ADMIN_ORDER_INVOICES}`;

  try {
    const upstreamRes = await fetch(upstreamUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        // Put application/json first so Laravel's expectsJson() returns JSON on 4xx/5xx errors.
        Accept: "application/json, application/pdf, */*",
      },
      body: JSON.stringify({ ids }),
      cache: "no-store",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (!upstreamRes.ok) {
      const contentType = upstreamRes.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        try {
          const errorJson = await upstreamRes.json();
          console.error(
            `[bulk-invoices] POST ${upstreamUrl} -> ${upstreamRes.status}`,
            errorJson?.message || errorJson
          );
          return NextResponse.json(errorJson, { status: upstreamRes.status });
        } catch {
          /* fall through to generic message */
        }
      }

      const textSnippet = (await upstreamRes.text().catch(() => "")).slice(0, 200);
      console.error(
        `[bulk-invoices] POST ${upstreamUrl} -> ${upstreamRes.status} (${contentType})`,
        textSnippet
      );

      const message =
        upstreamRes.status === 404
          ? `Bulk invoice endpoint (${ApiEndpoints.BULK_ADMIN_ORDER_INVOICES}) was not found on the API server (404). Make sure the latest backend is deployed.`
          : `Failed to generate invoices (HTTP ${upstreamRes.status}).`;

      return NextResponse.json(
        { message, code: upstreamRes.status === 404 ? "NOT_FOUND" : "UPSTREAM_ERROR" },
        { status: upstreamRes.status }
      );
    }

    const pdfBuffer = await upstreamRes.arrayBuffer();
    if (pdfBuffer.byteLength === 0) {
      return NextResponse.json(
        { message: "The API returned an empty PDF file.", code: "EMPTY_RESPONSE" },
        { status: 502 }
      );
    }

    const headers = new Headers();
    headers.set(
      "Content-Type",
      upstreamRes.headers.get("content-type") || "application/pdf"
    );
    headers.set(
      "Content-Disposition",
      upstreamRes.headers.get("content-disposition") ||
        `attachment; filename="${fallbackFilename(ids.length)}"`
    );
    headers.set("Content-Length", String(pdfBuffer.byteLength));
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Cache-Control", "no-store");

    return new NextResponse(pdfBuffer, { status: 200, headers });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      return NextResponse.json(
        {
          message:
            "Invoice generation timed out. Try selecting fewer orders at a time.",
          code: "TIMEOUT",
        },
        { status: 504 }
      );
    }
    const message =
      error instanceof Error ? error.message : "Failed to generate invoices.";
    return NextResponse.json(
      { message, code: "UPSTREAM_ERROR" },
      { status: 502 }
    );
  }
}
