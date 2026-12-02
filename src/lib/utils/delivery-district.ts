/**
 * The district the shopper last chose at checkout (typed address or saved one), kept in the
 * browser so the cart drawer can show that zone's delivery charge. Until they choose one the
 * drawer shows the Inside Dhaka charge.
 */
const KEY = "nogod_bazar_delivery_district";

export function rememberedDeliveryDistrict(): number | null {
  try {
    const value = Number(localStorage.getItem(KEY));
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function rememberDeliveryDistrict(districtId: number | null | undefined): void {
  if (!districtId) return;
  try {
    localStorage.setItem(KEY, String(districtId));
    window.dispatchEvent(new Event(KEY));
  } catch {
    // storage unavailable: the drawer keeps showing the Inside Dhaka charge
  }
}

/** Fired in this tab when the remembered district changes. */
export const DELIVERY_DISTRICT_EVENT = KEY;

/** For useSyncExternalStore: calls back when the remembered district changes, in this tab or another. */
export function subscribeDeliveryDistrict(onChange: () => void): () => void {
  window.addEventListener(KEY, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(KEY, onChange);
    window.removeEventListener("storage", onChange);
  };
}
