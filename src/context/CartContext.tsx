"use client";

import React, { createContext, useContext, useEffect, useState, useCallback, useSyncExternalStore, ReactNode } from "react";
import { Product, CartItem } from "@/types";
import {
  getCartAction,
  apiAddCartItemAction,
  apiUpdateCartItemAction,
  apiRemoveCartItemAction,
} from "@/app/(user)/actions/cart";
import { getProductBySlugAction } from "@/app/(user)/actions/products";
import { getDefaultDeliveryDistrictAction, saveIncompleteOrderAction } from "@/app/(user)/actions/checkout";
import { rememberedDeliveryDistrict, subscribeDeliveryDistrict } from "@/lib/utils/delivery-district";
import { poishaToTaka } from "@/lib/utils/money";
import { imageSrc } from "@/lib/utils/image";

/** The server's figures for the cart, in taka, for the district the drawer shows. */
export interface CartTotals {
  subtotal: number;
  vat: number;
  delivery: number;
  total: number;
  /** The zone the delivery charge is for, e.g. "Inside Dhaka". */
  zoneName: string | null;
  /** The normal charge was waived by the zone's "free delivery above". */
  freeApplied: boolean;
}

interface CartContextType {
  cart: CartItem[];
  addToCart: (product: Product, quantity?: number) => void;
  removeFromCart: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  totalItems: number;
  subtotal: number;
  /** null until the server has answered (or when it cannot); the drawer then shows the local subtotal. */
  totals: CartTotals | null;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  quickViewProduct: Product | null;
  setQuickViewProduct: (product: Product | null) => void;
  toastMessage: string | null;
  showToast: (message: string) => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

/** Inside Dhaka's district id, looked up once per page load. */
let defaultDistrictLookup: Promise<number | null> | null = null;
function defaultDistrict(): Promise<number | null> {
  defaultDistrictLookup ??= getDefaultDeliveryDistrictAction().catch(() => null);
  return defaultDistrictLookup;
}

const LOCAL_KEY = "nogod_bazar_cart";

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isInitialized, setIsInitialized] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [totals, setTotals] = useState<CartTotals | null>(null);
  /** Bumped after each change the server has confirmed, so the totals are fetched again. */
  const [serverVersion, setServerVersion] = useState(0);
  const synced = useCallback(() => setServerVersion((v) => v + 1), []);

  // Helper to map backend items to CartItem[]
  const mapApiCartToItems = (apiCart: any): CartItem[] => {
    const rawCart = apiCart?.data || apiCart;
    if (!rawCart || !Array.isArray(rawCart.items)) return [];
    return rawCart.items.map((item: any) => ({
      product: {
        id: `${item.product?.id || item.variant_id}-${item.variant_id}`,
        title: item.product?.name
          ? item.label
            ? `${item.product.name} (${item.label})`
            : item.product.name
          : "Product",
        slug: item.product?.slug || "",
        image: imageSrc(
          item.image ?? item.product?.image ?? item.product?.thumbnail_url,
          "thumb",
          "/placeholder.svg"
        ),
        price: poishaToTaka(item.unit_price),
        originalPrice: item.compare_at ? poishaToTaka(item.compare_at) : undefined,
        rating: 5,
        reviewCount: 0,
        soldCount: 0,
        category: "General",
        inStock: item.available ?? true,
        variantId: item.variant_id,
      },
      quantity: item.quantity,
      apiCartItemId: item.id,
    }));
  };

  // ─── Delivery and totals for the drawer ───────────────────────────────────
  // The district last chosen at checkout, else Inside Dhaka's. Resolved once per page load.
  const rememberedDistrict = useSyncExternalStore(subscribeDeliveryDistrict, rememberedDeliveryDistrict, () => null);

  useEffect(() => {
    if (!isCartOpen) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const districtId = rememberedDistrict ?? (await defaultDistrict());
      const res = await getCartAction(districtId ?? undefined);
      if (cancelled || !res.success) return;
      const data = res.data?.data ?? res.data;
      const t = data?.totals;
      if (!t) return;
      setTotals({
        subtotal: poishaToTaka(t.subtotal ?? 0),
        vat: poishaToTaka(t.vat ?? 0),
        delivery: poishaToTaka(t.shipping ?? 0),
        total: poishaToTaka(t.grand_total ?? 0),
        zoneName: data?.shipping?.zone_name ?? null,
        freeApplied: Boolean(data?.shipping?.free_applied),
      });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isCartOpen, serverVersion, rememberedDistrict]);

  // ─── Hydrate from localStorage and API on mount ───────────────────────────
  useEffect(() => {
    let localItems: CartItem[] = [];
    try {
      const stored = localStorage.getItem(LOCAL_KEY);
      if (stored) {
        localItems = JSON.parse(stored);
        if (Array.isArray(localItems) && localItems.length > 0) {
          setCart(localItems);
        }
      }
    } catch {
      // ignore
    }
    setIsInitialized(true);

    // Fetch live cart from backend API (works for both guests via X-Cart-Token and logged-in customers)
    getCartAction()
      .then((res) => {
        if (!res.success) return;
        const serverItems = mapApiCartToItems(res.data);
        if (serverItems.length > 0) {
          setCart(serverItems);
          try {
            localStorage.setItem(LOCAL_KEY, JSON.stringify(serverItems));
          } catch {}
        }
      })
      .catch(() => {
        // Backend unavailable or network error, keep localItems
      });
  }, []);

  // ─── Persist to localStorage on change only after initialization ──────────
  useEffect(() => {
    if (!isInitialized) return;
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(cart));
    } catch {
      // ignore
    }
  }, [cart, isInitialized]);

  // ─── Toast ────────────────────────────────────────────────────────────────
  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 3000);
  }, []);

  // ─── Add to cart ──────────────────────────────────────────────────────────
  const addToCart = useCallback(
    async (product: Product, quantity: number = 1) => {
      // 1. Optimistic local update
      setCart((prev) => {
        const existing = prev.find((item) => item.product.id === product.id);
        if (existing) {
          return prev.map((item) =>
            item.product.id === product.id
              ? { ...item, quantity: item.quantity + quantity }
              : item
          );
        }
        return [...prev, { product, quantity }];
      });

      showToast(`Added "${product.title.slice(0, 24)}..." to cart!`);

      // 2. Resolve variant ID if not present on product card
      let variantId = product.variantId;
      if (!variantId && product.slug) {
        try {
          const detail = await getProductBySlugAction(product.slug);
          const variants = (detail.success ? detail.data.variants : []) as { id: number; is_default?: boolean }[];
          const defaultVar = variants.find((v) => v.is_default) || variants[0];
          if (defaultVar?.id) {
            variantId = defaultVar.id;
          }
        } catch {
          // ignore
        }
      }

      // 3. API sync with resolved variantId
      if (variantId) {
        try {
          const added = await apiAddCartItemAction(variantId, quantity);
          if (!added.success) {
            showToast(added.error || "Could not add this item. Please try again.");
            return;
          }
          const apiCart = added.data;
          synced();

          // Sync whole cart from server response if available
          const serverItems = mapApiCartToItems(apiCart);
          if (serverItems.length > 0) {
            setCart(serverItems);
            try {
              localStorage.setItem(LOCAL_KEY, JSON.stringify(serverItems));
            } catch {}
            saveIncompleteOrderAction({
              source: "cart",
              items: serverItems
                .filter((i) => i.product.variantId)
                .map((i) => ({ variant_id: Number(i.product.variantId), quantity: i.quantity })),
            }).catch(() => {});
          } else {
            saveIncompleteOrderAction({
              source: "cart",
              items: [{ variant_id: Number(variantId), quantity }],
            }).catch(() => {});
            const apiItemId =
              apiCart?.item?.id ||
              apiCart?.data?.item?.id ||
              apiCart?.items?.find((i: any) => i.variant_id === variantId)?.id ||
              apiCart?.data?.items?.find((i: any) => i.variant_id === variantId)?.id;

            if (apiItemId) {
              setCart((prev) =>
                prev.map((item) =>
                  item.product.id === product.id
                    ? {
                        ...item,
                        apiCartItemId: apiItemId,
                        product: { ...item.product, variantId }
                      }
                    : item
                )
              );
            }
          }
        } catch {
          // local cart still works even if network hiccup
        }
      }
    },
    [showToast, synced]
  );

  // ─── Remove from cart ─────────────────────────────────────────────────────
  const removeFromCart = useCallback(
    (productId: string) => {
      setCart((prev) => {
        const item = prev.find((i) => i.product.id === productId);
        if (item?.apiCartItemId) {
          apiRemoveCartItemAction(item.apiCartItemId).then(synced).catch(() => {});
        }
        return prev.filter((i) => i.product.id !== productId);
      });
      showToast("Item removed from cart");
    },
    [showToast, synced]
  );

  // ─── Update quantity ──────────────────────────────────────────────────────
  const updateQuantity = useCallback(
    (productId: string, quantity: number) => {
      if (quantity <= 0) {
        removeFromCart(productId);
        return;
      }
      setCart((prev) => {
        const updated = prev.map((item) => {
          if (item.product.id !== productId) return item;
          if (item.apiCartItemId) {
            apiUpdateCartItemAction(item.apiCartItemId, quantity).then(synced).catch(() => {});
          }
          return { ...item, quantity };
        });
        return updated;
      });
    },
    [removeFromCart, synced]
  );

  const clearCart = useCallback(() => {
    setCart([]);
    setTotals(null);
    try {
      localStorage.removeItem(LOCAL_KEY);
    } catch {}
  }, []);

  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = cart.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0
  );

  return (
    <CartContext.Provider
      value={{
        cart,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        totalItems,
        subtotal,
        totals,
        isCartOpen,
        setIsCartOpen,
        quickViewProduct,
        setQuickViewProduct,
        toastMessage,
        showToast,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextType {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
}
