import { SITE_URL } from "@/lib/api/config";
import { formatTakaAmount } from "@/lib/utils/money";

export const STORE_PHONE_E164 = "+8801845664136";
export const STORE_PHONE_DISPLAY = "+880 1845-664136";
export const STORE_WHATSAPP_NUMBER = "8801845664136";

export interface ProductWhatsAppOrderParams {
  productName: string;
  productSlug: string;
  variantLabel?: string | null;
  sku?: string | null;
  unitPriceTaka: number;
  quantity: number;
  inStock?: boolean;
}

/**
 * Builds a pre-filled `wa.me` URL containing all selected product details
 * (name, variant/options, SKU, unit price, quantity, subtotal, and product link)
 * so customers can place an order on WhatsApp without retyping anything.
 */
export function buildProductWhatsAppOrderUrl({
  productName,
  productSlug,
  variantLabel,
  sku,
  unitPriceTaka,
  quantity,
  inStock = true,
}: ProductWhatsAppOrderParams): string {
  const safeQty = Math.max(1, quantity);
  const totalTaka = unitPriceTaka * safeQty;
  const productUrl = `${SITE_URL}/products/${productSlug}`;

  const lines: string[] = [
    inStock
      ? "Hello Nogod Bazar, I would like to order this product:"
      : "Hello Nogod Bazar, I would like to inquire about ordering this product:",
    "",
    `Product: ${productName}`,
  ];

  if (variantLabel) {
    lines.push(`Option: ${variantLabel}`);
  }
  if (sku) {
    lines.push(`SKU: ${sku}`);
  }

  lines.push(`Unit Price: ${formatTakaAmount(unitPriceTaka)}`);
  lines.push(`Quantity: ${safeQty}`);
  lines.push(`Total: ${formatTakaAmount(totalTaka)}`);
  lines.push(`Link: ${productUrl}`);
  lines.push("");
  lines.push("My Delivery Details:");
  lines.push("Name: ");
  lines.push("Phone: ");
  lines.push("Address: ");

  return `https://wa.me/${STORE_WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join("\n"))}`;
}

/** Builds a general WhatsApp contact link with an optional pre-filled message. */
export function buildWhatsAppUrl(message?: string): string {
  if (!message) return `https://wa.me/${STORE_WHATSAPP_NUMBER}`;
  return `https://wa.me/${STORE_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}
