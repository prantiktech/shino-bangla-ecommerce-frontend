/**
 * Back-office order, shipment and courier shapes, as returned by the API (see api.md and COURIERS.md).
 * Money is integer poisha; weights are grams unless the field name says otherwise.
 */

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "processing"
  | "packed"
  | "on_hold"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "returned"
  | "refunded";

export type PaymentStatus =
  | "unpaid"
  | "pending"
  | "partially_paid"
  | "paid"
  | "failed"
  | "partially_refunded"
  | "refunded";

export type PaymentMethod = "cod" | "bank_transfer" | "sslcommerz";

/** `staff` = placed by staff from the admin panel (Create Order); `placed_by` says who. */
export type OrderSource = "cart" | "buy_now" | "staff";

/** The staff member who placed an order for the customer; null when the customer ordered themselves. */
export type OrderPlacedBy = { id: number; name: string } | null;

/** The last staff member who changed the order's status or payment; null until one has. */
export type OrderHandledBy = { id: number; name: string; at: string } | null;

export type CourierKey = "steadfast" | "pathao" | "redx";

/** The shop's own word for where a parcel is. */
export type ShipmentState = "booked" | "in_transit" | "delivered" | "partly_delivered" | "returned" | "cancelled";

export interface Shipment {
  id: number;
  courier: CourierKey;
  courier_label: string;
  is_sandbox: boolean;
  consignment_id: string | null;
  tracking_code: string | null;
  tracking_url: string | null;
  state: ShipmentState;
  /** The courier's own status word, e.g. `Assigned_for_Delivery`. */
  courier_status: string | null;
  cod_amount: number;
  weight_grams: number | null;
  /** Poisha; null until the courier reports it. */
  delivery_charge: number | null;
  delivery_area: { city_id?: number; zone_id?: number; area_id?: number } | null;
  note: string | null;
  booked_by: { id: number; name: string } | null;
  synced_at: string | null;
  finished_at: string | null;
  created_at: string;
}

export interface OrderAddress {
  name: string;
  phone: string;
  line1: string;
  line2: string | null;
  area: string | null;
  district: string | null;
  division: string | null;
  postcode: string | null;
  district_id: number | null;
  division_id: number | null;
}

/** PATCH /admin/orders/{id}/address: the receiver and the whole address, sent in full. */
export interface OrderAddressUpdate {
  name: string;
  phone: string;
  address: {
    line1: string;
    line2: string | null;
    area: string | null;
    district_id: number;
    postcode: string | null;
  };
  /** Keep the current delivery charge even if the new district is in another zone. */
  keep_delivery_charge?: boolean;
}

export interface AdminOrderRow {
  id: number;
  number: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_method: PaymentMethod;
  source: OrderSource;
  placed_by?: OrderPlacedBy;
  handled_by?: OrderHandledBy;
  customer: { id: number | null; is_guest: boolean; name: string; phone: string };
  district: string | null;
  item_count: number;
  grand_total: number;
  amount_paid?: number;
  amount_due?: number;
  shipment: Shipment | null;
  placed_at: string;
}

export interface AdminOrderItem {
  id: number;
  product_id: number | null;
  variant_id: number | null;
  name: string;
  label: string | null;
  sku: string | null;
  image: string | null;
  quantity: number;
  unit_price: number;
  unit_cost?: number | null;
  price_source?: string;
  discount: number;
  vat_rate_bp?: number;
  vat: number;
  line_total: number;
}

export interface AdminOrderPayment {
  id?: number;
  method?: string;
  status?: string;
  amount?: number;
  reference?: string | null;
  note?: string | null;
  paid_at?: string | null;
  created_at?: string;
}

export interface AdminOrderDetail {
  id: number;
  number: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_method: PaymentMethod;
  payment_method_label: string;
  source: OrderSource;
  placed_by?: OrderPlacedBy;
  handled_by?: OrderHandledBy;
  customer: {
    id: number | null;
    is_guest: boolean;
    name: string;
    phone: string;
    email: string | null;
    account_type?: string;
    group?: string;
  };
  shipping_address: OrderAddress | null;
  billing_address: OrderAddress | null;
  delivery: {
    zone_id: number | null;
    zone: string | null;
    days_min: number | null;
    days_max: number | null;
    weight_grams: number | null;
    /** True when changing the address leaves the delivery charge as it is: booked with a courier, shipped or over, or paid. */
    charge_locked?: boolean;
  } | null;
  items: AdminOrderItem[];
  totals: {
    subtotal: number;
    discount: number;
    vat: number;
    shipping: number;
    shipping_vat?: number;
    grand_total: number;
    amount_paid?: number;
    amount_due?: number;
    cost?: number;
  };
  coupon_code: string | null;
  currency: string;
  customer_note: string | null;
  payments: AdminOrderPayment[];
  shipment: Shipment | null;
  allowed_transitions: { status: OrderStatus; permission: string }[];
  payment_expires_at: string | null;
  stock_released_at: string | null;
  ip_address: string | null;
  customer_ip: string | null;
  placed_at: string;
  confirmed_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  history: { from: OrderStatus | null; to: OrderStatus; note: string | null; by: string | null; at: string }[];
}

/* ------------------------------------------------------------------ */
/* Create Order (staff place an order for a customer)                  */
/* ------------------------------------------------------------------ */

/** GET /admin/orders/variants — a product option that can be ordered, at today's price. */
export interface OrderableVariant {
  variant_id: number;
  product_id: number;
  name: string;
  label: string | null;
  sku: string;
  image: string | null;
  price: number;
  compare_at: number | null;
  stock: number;
  min_order_qty: number;
  max_order_qty: number | null;
}

export interface StaffOrderItemInput {
  variant_id: number;
  quantity: number;
}

export interface StaffOrderQuoteInput {
  items: StaffOrderItemInput[];
  phone?: string;
  email?: string;
  district_id?: number | null;
  coupon_code?: string;
  /** Poisha; replaces the zone's delivery charge (0 = free). */
  shipping_charge?: number | null;
}

export interface StaffOrderQuoteItem {
  variant_id: number;
  product_id: number | null;
  name: string;
  slug: string | null;
  label: string | null;
  sku: string;
  quantity: number;
  unit_price: number;
  compare_at: number | null;
  discount: number;
  vat_rate_bp: number;
  vat: number;
  line_total: number;
  image: string | null;
  stock: number;
  min_order_qty: number;
  max_order_qty: number | null;
}

/** POST /admin/orders/quote */
export interface StaffOrderQuote {
  items: StaffOrderQuoteItem[];
  coupon: { code: string; discount: number } | null;
  coupon_error: string | null;
  shipping: {
    zone_id: number | null;
    zone_name: string | null;
    charge: number;
    free_applied: boolean;
    delivery_days_min: number | null;
    delivery_days_max: number | null;
    overridden?: boolean;
  } | null;
  totals: { subtotal: number; discount: number; vat: number; shipping: number; grand_total: number };
  weight_grams: number;
  payment_methods: { method: PaymentMethod; label: string; is_online: boolean; instructions: string | null }[];
  /** The registered customer the phone (or email) belongs to; null = guest order. */
  customer: { id: number; name: string; phone: string | null; email: string | null; is_active: boolean } | null;
}

/** POST /admin/orders */
export interface StaffOrderPayload {
  items: StaffOrderItemInput[];
  name: string;
  phone: string;
  email?: string;
  address: { line1: string; line2?: string; area?: string; district_id: number | null; postcode?: string };
  coupon_code?: string;
  shipping_charge?: number | null;
  payment_method: "cod" | "bank_transfer";
  payment_status?: "unpaid" | "paid" | "partially_paid";
  /** Poisha received so far; only with partially_paid. */
  amount?: number;
  note?: string;
}

export interface OrdersSummary {
  range: { from: string | null; to: string | null };
  total_orders: number;
  by_status: Partial<Record<OrderStatus, number>>;
  by_payment_status: Partial<Record<PaymentStatus, number>>;
  sales: { orders: number; amount: number; average: number };
}

/* ------------------------------------------------------------------ */
/* Couriers                                                           */
/* ------------------------------------------------------------------ */

export interface CourierCredential {
  key: string;
  label: string;
  is_secret: boolean;
  is_set: boolean;
  /** Masked (`••••3f9a`) for secrets, in full for plain values. */
  preview: string | null;
}

export interface CourierOption {
  key: string;
  label: string;
  is_required: boolean;
  value: number | string | null;
}

export interface CourierAccount {
  courier: CourierKey;
  label: string;
  is_enabled: boolean;
  is_sandbox: boolean;
  supports_sandbox: boolean;
  is_configured: boolean;
  credentials: CourierCredential[];
  options: CourierOption[];
  webhook: { url: string; secret: string } | null;
  updated_at: string | null;
}

export interface CourierUpdatePayload {
  is_enabled?: boolean;
  is_sandbox?: boolean;
  /** Write-only: send only keys the owner typed; missing or empty keeps the saved one. */
  credentials?: Record<string, string>;
  options?: Record<string, number | string | null>;
}

export interface CourierStore {
  id: number;
  name: string;
  address?: string | null;
}

export type CourierAreaField = "city_id" | "zone_id" | "area_id";

export interface AvailableCourier {
  courier: CourierKey;
  label: string;
  is_sandbox: boolean;
  area_fields: CourierAreaField[];
}

export interface CourierArea {
  id: number;
  name: string;
  post_code?: string | null;
  district?: string | null;
}

export interface ShipmentBookingPayload {
  courier: CourierKey;
  city_id?: number;
  zone_id?: number;
  area_id?: number;
  weight_kg?: number;
  /** Poisha. */
  cod_amount?: number;
  note?: string;
}

export interface ShipmentScanPayload extends Partial<ShipmentBookingPayload> {
  number: string;
}

export type ShipmentScanResult =
  | { result: "shipped"; order: AdminOrderDetail }
  | { result: "needs_area"; missing: CourierAreaField[]; order: AdminOrderDetail };

/* ------------------------------------------------------------------ */
/* Fraud protection                                                   */
/* ------------------------------------------------------------------ */

export type ContactRuleType = "phone" | "ip";
export type ContactRuleKind = "blocked" | "trusted";

export interface ContactRule {
  id: number;
  type: ContactRuleType;
  value: string;
  rule: ContactRuleKind;
  reason: string | null;
  created_by: string | null;
  created_at: string;
}

/** One courier's parcels for a number, as the fraud-check provider counts them. */
export interface FraudProviderCourier {
  name: string;
  total: number;
  delivered: number;
  returned: number;
}

export interface FraudCheckResult {
  phone: string;
  rule: ContactRule | { rule: ContactRuleKind; reason?: string | null } | null;
  shop: {
    orders: number;
    delivered: number;
    returned: number;
    cancelled: number;
    in_progress: number;
    finished: number;
    /** Percent (0–100), null until an order has finished. */
    success_rate: number | null;
  };
  checkout: {
    courier_protection: boolean;
    min_success_rate: number;
    min_parcels: number;
    would_block: boolean;
  };
  provider: {
    connected: boolean;
    checked: boolean;
    /** The rest is present once the provider has answered (`checked: true`). */
    name?: string;
    checked_at?: string;
    total?: number;
    delivered?: number;
    returned?: number;
    /** Percent (0–100), null when the number has no parcels. */
    success_rate?: number | null;
    /** The provider's own wording ("Low Risk"); not every provider sends one. */
    risk?: string | null;
    couriers?: FraudProviderCourier[];
  };
  order?: { id: number; number: string; ip_address: string | null; customer_ip: string | null };
}

export interface FraudProviderCredential extends CourierCredential {
  default?: string | null;
}

export interface FraudProvider {
  provider: string;
  label: string;
  is_enabled: boolean;
  is_configured: boolean;
  credentials: FraudProviderCredential[];
  updated_at: string | null;
}

/* ------------------------------------------------------------------ */
/* Business (wholesale) applications                                  */
/* ------------------------------------------------------------------ */

export type BusinessApplicationStatus = "new" | "contacted" | "approved" | "rejected";

export interface BusinessApplicationDocument {
  id: number;
  type: string;
  label: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  url: string;
}

/**
 * A B2B request (quotation) from the storefront's B2B Request form. Requests sent before
 * 2026-11-30 came from the old wholesale form and also carry type, licence, address and NID files;
 * new ones leave those null.
 */
export interface BusinessApplication {
  id: number;
  status: BusinessApplicationStatus;
  business: {
    /** Company; null when the buyer left it empty. */
    name: string | null;
    type: string | null;
    type_label: string | null;
    trade_license_number: string | null;
    bin_tin: string | null;
    address: string | null;
    district_id: number | null;
    district: string | null;
    /** Interested products. */
    interested_in: string | null;
    brand_id: number | null;
    /** Preferred brand's name; null = any suitable brand. */
    brand_preference: string | null;
  };
  contact: {
    name: string;
    designation: string | null;
    phone: string;
    email: string | null;
    alternate_phone: string | null;
  };
  /** In the list. */
  products_count?: number;
  /** Picked from the shop (detail only). `slug` is null once the product is deleted; `name` is as it was when requested. */
  products?: { id: number | null; name: string; slug: string | null }[];
  message: string | null;
  documents_count?: number;
  documents?: BusinessApplicationDocument[];
  admin_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  customer_id: number | null;
  created_at: string;
}

/* ------------------------------------------------------------------ */
/* Incomplete orders (abandoned carts & buy-now drafts)               */
/* ------------------------------------------------------------------ */

/** `converted` is set by the order being placed (by the customer, or staff via Complete order). */
export type IncompleteOrderStatus = "open" | "contacted" | "converted";

export interface IncompleteOrderItem {
  product_id: number | null;
  variant_id: number | null;
  product_name: string;
  variant_label: string | null;
  sku: string;
  image_url: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface IncompleteOrderAddress {
  line1: string | null;
  line2: string | null;
  area: string | null;
  district_id: number | null;
  district?: string | null;
  postcode: string | null;
}

/** GET /admin/incomplete-orders(/{id}). Money in poisha. */
export interface IncompleteOrder {
  id: number;
  status: IncompleteOrderStatus;
  source: OrderSource;
  is_logged_in: boolean;
  /** Who to call: what they typed, else their account's details. */
  contact: { name: string | null; phone: string | null; email: string | null };
  /** The account (null for a visitor). */
  customer?: { id: number; name: string; phone: string | null; email: string | null; is_active: boolean; deleted: boolean } | null;
  address: IncompleteOrderAddress;
  /** The customer's own note. */
  note: string | null;
  items: IncompleteOrderItem[];
  items_count: number;
  subtotal: number;
  /** Staff's internal note. */
  admin_note: string | null;
  contacted_by: { id: number; name: string } | null;
  contacted_at: string | null;
  order: { id: number; number: string } | null;
  converted_at: string | null;
  created_at: string;
  last_activity_at: string;
}

/** PATCH /admin/incomplete-orders/{id}: every field optional; null clears one. */
export interface IncompleteOrderUpdate {
  status?: "open" | "contacted";
  admin_note?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: Partial<Omit<IncompleteOrderAddress, "district">>;
  note?: string | null;
}
