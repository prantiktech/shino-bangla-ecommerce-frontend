export const MAX_BULK_INVOICE_ORDERS = 100;

export type BulkInvoicesResult =
  | { ok: true; blob: Blob; filename: string }
  | { ok: false; message: string; status: number };

function defaultFilename(count: number): string {
  const today = new Date().toISOString().slice(0, 10);
  return `invoices-${today}-${count}-orders.pdf`;
}

/**
 * Extracts a safe filename from an HTTP `Content-Disposition` header,
 * supporting both RFC 5987 (`filename*=UTF-8''...`) and quoted/unquoted `filename=`.
 */
export function parseContentDispositionFilename(
  header: string | null,
  fallback: string
): string {
  if (!header) return fallback;

  const utf8Match = header.match(/filename\*\s*=\s*UTF-8''([^;\n]+)/i);
  if (utf8Match?.[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].trim()).replace(/[/\\]/g, "_");
      if (decoded) return decoded;
    } catch {
      /* fall through */
    }
  }

  const quotedMatch = header.match(/filename\s*=\s*"([^"]+)"/i);
  if (quotedMatch?.[1]) {
    const clean = quotedMatch[1].trim().replace(/[/\\]/g, "_");
    if (clean) return clean;
  }

  const plainMatch = header.match(/filename\s*=\s*([^;\n]+)/i);
  if (plainMatch?.[1]) {
    const clean = plainMatch[1].trim().replace(/^["']|["']$/g, "").replace(/[/\\]/g, "_");
    if (clean) return clean;
  }

  return fallback;
}

/**
 * Extracts a clear, human-readable error message from a backend JSON error response.
 */
function extractErrorMessage(body: unknown, status: number): string {
  if (body && typeof body === "object") {
    const record = body as {
      message?: unknown;
      error?: unknown;
      errors?: Record<string, unknown>;
    };

    if (record.errors && typeof record.errors === "object") {
      const uniqueMessages: string[] = [];
      for (const value of Object.values(record.errors)) {
        if (Array.isArray(value)) {
          for (const msg of value) {
            if (typeof msg === "string" && msg.trim() && !uniqueMessages.includes(msg.trim())) {
              uniqueMessages.push(msg.trim());
            }
          }
        }
      }
      if (uniqueMessages.length === 1) return uniqueMessages[0];
      if (uniqueMessages.length > 1) return uniqueMessages.slice(0, 3).join(" ");
    }

    if (typeof record.message === "string" && record.message.trim()) {
      return record.message.trim();
    }
    if (typeof record.error === "string" && record.error.trim()) {
      return record.error.trim();
    }
  }

  if (status === 401) return "Please sign in to the admin panel again.";
  if (status === 403) return "You do not have permission to download order invoices.";
  return `Failed to generate invoices (HTTP ${status}).`;
}

/**
 * Requests a single combined A4 PDF containing invoices for the given order IDs
 * (in the exact order supplied, up to 100 orders).
 */
export async function fetchBulkInvoicesPdf(ids: number[]): Promise<BulkInvoicesResult> {
  if (ids.length === 0) {
    return { ok: false, message: "Select at least one order.", status: 422 };
  }
  if (ids.length > MAX_BULK_INVOICE_ORDERS) {
    return {
      ok: false,
      message: `Print at most ${MAX_BULK_INVOICE_ORDERS} orders at a time.`,
      status: 422,
    };
  }

  try {
    const res = await fetch("/api/admin/orders/invoices", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/pdf, application/json",
      },
      body: JSON.stringify({ ids }),
    });

    if (!res.ok) {
      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        /* non-JSON response */
      }
      return {
        ok: false,
        message: extractErrorMessage(body, res.status),
        status: res.status,
      };
    }

    const blob = await res.blob();
    const filename = parseContentDispositionFilename(
      res.headers.get("content-disposition"),
      defaultFilename(ids.length)
    );

    return { ok: true, blob, filename };
  } catch (err) {
    const message =
      err instanceof Error && err.message
        ? err.message
        : "Network error while generating invoices. Please try again.";
    return { ok: false, message, status: 0 };
  }
}

/** Triggers a browser file download for a PDF blob and revokes the object URL afterwards. */
export function downloadPdfBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Defer revocation so the browser has time to initiate the download stream.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Loads a PDF blob into a pre-opened browser tab for viewing/printing.
 * Falls back to direct download if the browser blocked the popup tab.
 */
export function openPdfBlobInTab(
  blob: Blob,
  preOpenedTab: Window | null,
  filename: string
): "opened" | "downloaded" {
  const url = URL.createObjectURL(blob);
  if (preOpenedTab && !preOpenedTab.closed) {
    preOpenedTab.location.href = url;
    // Keep the object URL alive long enough for the built-in PDF viewer to read & print it.
    window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
    return "opened";
  }

  const fallbackTab = window.open(url, "_blank", "noopener,noreferrer");
  if (fallbackTab) {
    window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
    return "opened";
  }

  URL.revokeObjectURL(url);
  downloadPdfBlob(blob, filename);
  return "downloaded";
}
