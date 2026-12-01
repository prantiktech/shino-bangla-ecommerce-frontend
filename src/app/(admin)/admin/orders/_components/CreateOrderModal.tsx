"use client";

/**
 * "Create Order" on /admin/orders: staff take an order by phone, Facebook or WhatsApp and place it for the
 * customer. Products are searched and added with quantities, the customer's details typed as on the checkout
 * page, and the totals come from POST /admin/orders/quote (same arithmetic as the website). The order goes on
 * the customer's account when the phone/email is registered, otherwise it is a guest order; the API records
 * which staff member placed it (`placed_by`).
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Package, Plus, Search, ShoppingBag, Tag, Trash2, Truck, UserCheck, UserRound, X } from "lucide-react";
import {
  createAdminOrderAction,
  quoteAdminOrderAction,
  searchOrderableVariantsAction,
} from "@/app/(admin)/actions/orders";
import type { AdminOrderDetail, OrderableVariant, StaffOrderPayload, StaffOrderQuote } from "@/types/admin-orders";
import {
  Badge,
  Button,
  ConfirmDialog,
  Field,
  IconButton,
  InlineError,
  Input,
  Modal,
  MoneyInput,
  Select,
  Spinner,
  Textarea,
  useDebouncedCallback,
} from "@/app/(admin)/components/ui";
import { formatTaka, poishaToTaka, takaToPoisha } from "@/app/(admin)/components/format";
import { isBdMobile, normaliseBdMobile } from "@/app/(admin)/components/order-meta";
import { cn } from "@/lib/utils";

export interface DistrictOption {
  id: number;
  name: string;
}

type Line = Pick<
  OrderableVariant,
  "variant_id" | "name" | "label" | "sku" | "image" | "price" | "stock" | "min_order_qty" | "max_order_qty"
> & { quantity: number };

type PaidState = "unpaid" | "paid" | "partially_paid";

interface CustomerForm {
  name: string;
  phone: string;
  email: string;
  line1: string;
  line2: string;
  area: string;
  district_id: string;
  postcode: string;
  note: string;
}

const EMPTY_FORM: CustomerForm = {
  name: "",
  phone: "",
  email: "",
  line1: "",
  line2: "",
  area: "",
  district_id: "",
  postcode: "",
  note: "",
};

const PAID_OPTIONS: { value: PaidState; label: string }[] = [
  { value: "unpaid", label: "Not paid yet" },
  { value: "paid", label: "Paid in full" },
  { value: "partially_paid", label: "Partially paid" },
];

function newKey(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `staff_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-xs text-rose-600 mt-1">{message}</p>;
}

function SectionTitle({ icon: Icon, children }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
      <Icon className="w-4 h-4 text-[#FF5B00]" /> {children}
    </h3>
  );
}

function Thumb({ src, alt }: { src: string | null; alt: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className="w-10 h-10 rounded-lg object-cover bg-slate-100 shrink-0" />
  ) : (
    <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
      <Package className="w-4 h-4 text-slate-400" />
    </div>
  );
}

export function CreateOrderModal({
  districts,
  onClose,
  onCreated,
}: {
  districts: DistrictOption[];
  onClose: () => void;
  onCreated: (order: AdminOrderDetail) => void;
}) {
  // One key per popup: a double click or a retried request returns the same order instead of a second one.
  const [idempotencyKey] = useState(newKey);

  const [lines, setLines] = useState<Line[]>([]);
  const [form, setForm] = useState<CustomerForm>(EMPTY_FORM);
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState("");
  const [shippingOverride, setShippingOverride] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"cod" | "bank_transfer">("cod");
  const [paid, setPaid] = useState<PaidState>("unpaid");
  const [paidAmount, setPaidAmount] = useState("");

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<OrderableVariant[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [lastQuote, setQuote] = useState<StaffOrderQuote | null>(null);
  const [quotingRaw, setQuoting] = useState(false);
  const [quoteErrorRaw, setQuoteError] = useState<string | null>(null);
  const quoteSeq = useRef(0);

  const [fields, setFields] = useState<Record<string, string[]>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);

  const dirty =
    lines.length > 0 || Object.entries(form).some(([k, v]) => v !== EMPTY_FORM[k as keyof CustomerForm]);

  const requestClose = () => {
    if (submitting) return;
    if (dirty) setConfirmClose(true);
    else onClose();
  };

  const fieldError = (key: string) => fields[key]?.[0];

  const set =
    (key: keyof CustomerForm) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const value = e.target.value;
      setForm((f) => ({ ...f, [key]: value }));
    };

  /* ---------------------------- product search ---------------------------- */

  const runSearch = useDebouncedCallback(async (q: string) => {
    setSearching(true);
    const res = await searchOrderableVariantsAction(q);
    setSearching(false);
    if (res.success) {
      setResults(res.data ?? []);
      setSearchError(null);
    } else {
      setResults([]);
      setSearchError(res.error.message);
    }
  }, 300);

  const onQuery = (value: string) => {
    setQuery(value);
    if (value.trim() === "") {
      setResults([]);
      return;
    }
    runSearch(value);
  };

  const addVariant = (v: OrderableVariant) => {
    setLines((current) => {
      const existing = current.find((l) => l.variant_id === v.variant_id);
      if (existing) {
        return current.map((l) => (l.variant_id === v.variant_id ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [...current, { ...v, quantity: Math.max(1, v.min_order_qty) }];
    });
    setQuery("");
    setResults([]);
    setFields((f) => ({ ...f, items: [] }));
  };

  const setQuantity = (variantId: number, quantity: number) => {
    if (!Number.isFinite(quantity)) return;
    setLines((current) =>
      current.map((l) => (l.variant_id === variantId ? { ...l, quantity: Math.min(10000, Math.max(1, Math.round(quantity))) } : l))
    );
  };

  const removeLine = (variantId: number) => setLines((current) => current.filter((l) => l.variant_id !== variantId));

  /* --------------------------------- quote -------------------------------- */

  const overridePoisha = shippingOverride === null ? null : takaToPoisha(shippingOverride) ?? 0;
  const itemsKey = lines.map((l) => `${l.variant_id}x${l.quantity}`).join(",");

  const fetchQuote = useDebouncedCallback(async () => {
    const seq = ++quoteSeq.current;
    setQuoting(true);
    const res = await quoteAdminOrderAction({
      items: lines.map((l) => ({ variant_id: l.variant_id, quantity: l.quantity })),
      phone: form.phone.trim() || undefined,
      email: form.email.trim() || undefined,
      district_id: form.district_id ? Number(form.district_id) : undefined,
      coupon_code: coupon || undefined,
      shipping_charge: overridePoisha,
    });
    // A newer request has been sent since; its answer wins.
    if (seq !== quoteSeq.current) return;
    setQuoting(false);
    if (res.success) {
      const found = res.data.customer;
      // A registered customer was found: fill in what staff have not typed yet, never overwrite.
      if (found && found.id !== lastQuote?.customer?.id) {
        setForm((f) => ({
          ...f,
          name: f.name.trim() ? f.name : found.name ?? "",
          email: f.email.trim() ? f.email : found.email ?? "",
        }));
      }
      setQuote(res.data);
      setQuoteError(null);
    } else {
      setQuoteError(res.error.message);
    }
  }, 400);

  useEffect(() => {
    if (lines.length === 0) {
      // Nothing to price; any answer still on its way is stale.
      quoteSeq.current++;
      return;
    }
    fetchQuote();
    // Re-quote when anything that changes the totals or the account changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsKey, form.phone, form.email, form.district_id, coupon, overridePoisha]);

  // With no products there is no quote, whatever the last answer was.
  const quote = lines.length ? lastQuote : null;
  const quoting = lines.length > 0 && quotingRaw;
  const quoteError = lines.length ? quoteErrorRaw : null;
  const matched = quote?.customer ?? null;

  const methods = useMemo(
    () => (quote?.payment_methods ?? []).filter((m) => m.method === "cod" || m.method === "bank_transfer"),
    [quote]
  );
  // A method switched off in Settings is never sent: fall back to the first one on offer.
  const method: "cod" | "bank_transfer" =
    methods.length && !methods.some((m) => m.method === paymentMethod)
      ? (methods[0].method as "cod" | "bank_transfer")
      : paymentMethod;

  const quoteItem = (variantId: number) => quote?.items.find((i) => i.variant_id === variantId);
  const stockShort = (l: Line) => l.quantity > l.stock;
  const outsideLimits = (l: Line) => l.quantity < l.min_order_qty || (l.max_order_qty !== null && l.quantity > l.max_order_qty);

  const total = quote?.totals.grand_total ?? 0;
  const partialPoisha = paid === "partially_paid" ? takaToPoisha(paidAmount) ?? 0 : 0;

  /* -------------------------------- submit -------------------------------- */

  const validate = (): Record<string, string[]> => {
    const errs: Record<string, string[]> = {};
    if (lines.length === 0) errs.items = ["Add at least one product."];
    if (!form.name.trim()) errs.name = ["Enter the customer's name."];
    if (!isBdMobile(form.phone)) errs.phone = ["Enter a valid mobile number (01XXXXXXXXX)."];
    if (form.email.trim() && !/^\S+@\S+\.\S+$/.test(form.email.trim())) errs.email = ["Enter a valid email address."];
    if (!form.line1.trim()) errs["address.line1"] = ["Enter the delivery address."];
    if (!form.district_id) errs["address.district_id"] = ["Choose the district, which sets the delivery charge."];
    if (paid === "partially_paid" && (partialPoisha <= 0 || (total > 0 && partialPoisha >= total))) {
      errs.amount = ["Enter an amount more than 0 and less than the total."];
    }
    return errs;
  };

  const submit = async () => {
    const errs = validate();
    setFields(errs);
    setSubmitError(null);
    if (Object.keys(errs).length) {
      setSubmitError("Please fix the highlighted fields.");
      return;
    }

    const payload: StaffOrderPayload = {
      items: lines.map((l) => ({ variant_id: l.variant_id, quantity: l.quantity })),
      name: form.name.trim(),
      phone: normaliseBdMobile(form.phone.trim()),
      email: form.email.trim() || undefined,
      address: {
        line1: form.line1.trim(),
        line2: form.line2.trim() || undefined,
        area: form.area.trim() || undefined,
        district_id: Number(form.district_id),
        postcode: form.postcode.trim() || undefined,
      },
      // Only a coupon the quote accepted; one that does not apply is shown, not sent.
      coupon_code: quote?.coupon?.code || undefined,
      shipping_charge: overridePoisha,
      payment_method: method,
      payment_status: paid,
      amount: paid === "partially_paid" ? partialPoisha : undefined,
      note: form.note.trim() || undefined,
    };

    setSubmitting(true);
    const res = await createAdminOrderAction(payload, idempotencyKey);
    setSubmitting(false);

    if (res.success) {
      onCreated(res.data);
      return;
    }
    setFields(res.error.fields ?? {});
    setSubmitError(res.error.message);
  };

  /* -------------------------------- render -------------------------------- */

  const districtName = districts.find((d) => String(d.id) === form.district_id)?.name;

  return (
    <>
      <Modal
        open
        onClose={requestClose}
        size="xl"
        title="Create Order"
        description="Place an order for a customer who ordered by phone, Facebook or WhatsApp."
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between w-full gap-2">
            <div className="text-xs text-slate-500">
              {quote ? (
                <span>
                  Total <span className="font-bold text-slate-900 tabular-nums">{formatTaka(total)}</span>
                  {" · "}
                  {matched ? `on ${matched.name}'s account` : "guest order"}
                </span>
              ) : (
                <span>Add products to see the total.</span>
              )}
            </div>
            <div className="flex flex-col-reverse sm:flex-row gap-2">
              <Button variant="secondary" onClick={requestClose} disabled={submitting}>
                Cancel
              </Button>
              <Button icon={ShoppingBag} onClick={submit} loading={submitting} disabled={lines.length === 0}>
                Place order
              </Button>
            </div>
          </div>
        }
      >
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* ------------------------------ left ------------------------------ */}
          <div className="lg:col-span-3 space-y-6">
            <section>
              <SectionTitle icon={Package}>Products</SectionTitle>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                <Input
                  value={query}
                  onChange={(e) => onQuery(e.target.value)}
                  placeholder="Search by product name or SKU…"
                  className="pl-9 pr-9"
                  aria-label="Search products"
                />
                {searching ? (
                  <span className="absolute right-3 top-1/2 -translate-y-1/2">
                    <Spinner className="w-4 h-4" />
                  </span>
                ) : query ? (
                  <button
                    type="button"
                    onClick={() => onQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : null}
              </div>
              <InlineError message={searchError} />

              {query.trim() !== "" && !searching && results.length === 0 && !searchError && (
                <p className="text-xs text-slate-500 mt-2">No products on sale match “{query.trim()}”.</p>
              )}

              {results.length > 0 && (
                <ul className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 bg-white shadow-sm">
                  {results.map((v) => {
                    const added = lines.find((l) => l.variant_id === v.variant_id);
                    return (
                      <li key={v.variant_id}>
                        <button
                          type="button"
                          onClick={() => addVariant(v)}
                          disabled={v.stock <= 0}
                          className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Thumb src={v.image} alt={v.name} />
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-slate-900 truncate">
                              {v.name}
                              {v.label ? <span className="font-normal text-slate-500"> · {v.label}</span> : null}
                            </div>
                            <div className="text-xs text-slate-500 font-mono">{v.sku}</div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-sm font-bold tabular-nums text-slate-900">{formatTaka(v.price)}</div>
                            <div className={cn("text-[11px]", v.stock <= 0 ? "text-rose-600" : "text-slate-500")}>
                              {v.stock <= 0 ? "Out of stock" : `${v.stock} in stock`}
                              {added ? ` · ${added.quantity} added` : ""}
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              <FieldError message={fieldError("items")} />

              {lines.length === 0 ? (
                <div className="mt-3 rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
                  No products yet. Search above and click a product to add it.
                </div>
              ) : (
                <ul className="mt-3 space-y-2">
                  {lines.map((l) => {
                    const q = quoteItem(l.variant_id);
                    const unit = q?.unit_price ?? l.price;
                    const stockError = fieldError(`stock.${l.variant_id}`);
                    return (
                      <li key={l.variant_id} className="rounded-xl border border-slate-200 px-3 py-2.5">
                        <div className="flex items-center gap-3">
                          <Thumb src={q?.image ?? l.image} alt={l.name} />
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-slate-900 truncate">
                              {l.name}
                              {l.label ? <span className="font-normal text-slate-500"> · {l.label}</span> : null}
                            </div>
                            <div className="text-xs text-slate-500">
                              <span className="font-mono">{l.sku}</span> · {formatTaka(unit)} each
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <IconButton
                              label="One less"
                              icon={Minus}
                              onClick={() => setQuantity(l.variant_id, l.quantity - 1)}
                              disabled={l.quantity <= 1}
                            />
                            <Input
                              type="number"
                              min={1}
                              max={10000}
                              value={l.quantity}
                              onChange={(e) => setQuantity(l.variant_id, Number(e.target.value))}
                              className="w-16 h-9 text-center tabular-nums px-1"
                              aria-label={`Quantity of ${l.name}`}
                            />
                            <IconButton label="One more" icon={Plus} onClick={() => setQuantity(l.variant_id, l.quantity + 1)} />
                          </div>
                          <div className="w-24 text-right text-sm font-bold tabular-nums text-slate-900 shrink-0">
                            {formatTaka(q?.line_total ?? unit * l.quantity)}
                          </div>
                          <IconButton label="Remove" icon={Trash2} tone="danger" onClick={() => removeLine(l.variant_id)} />
                        </div>
                        {(stockShort(l) || outsideLimits(l) || stockError) && (
                          <p className="text-xs text-rose-600 mt-1.5 pl-[52px]">
                            {stockError ??
                              (stockShort(l)
                                ? `Only ${l.stock} in stock.`
                                : `Order between ${l.min_order_qty} and ${l.max_order_qty ?? "any"} of this.`)}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section>
              <SectionTitle icon={UserRound}>Customer</SectionTitle>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Mobile number" required>
                  <Input value={form.phone} onChange={set("phone")} inputMode="tel" placeholder="01XXXXXXXXX" autoComplete="off" />
                  <FieldError message={fieldError("phone")} />
                </Field>
                <Field label="Name" required>
                  <Input value={form.name} onChange={set("name")} autoComplete="off" />
                  <FieldError message={fieldError("name")} />
                </Field>
                <Field label="Email" className="sm:col-span-2">
                  <Input value={form.email} onChange={set("email")} type="email" placeholder="Optional" autoComplete="off" />
                  <FieldError message={fieldError("email")} />
                </Field>

                <div className="sm:col-span-2">
                  {matched ? (
                    <div
                      className={cn(
                        "flex items-start gap-2 rounded-xl px-3 py-2 text-xs ring-1 ring-inset",
                        matched.is_active
                          ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                          : "bg-rose-50 text-rose-800 ring-rose-200"
                      )}
                    >
                      <UserCheck className="w-4 h-4 shrink-0 mt-px" />
                      <span>
                        <strong>Registered customer: {matched.name}</strong>
                        {matched.phone ? ` (${matched.phone})` : ""}.{" "}
                        {matched.is_active
                          ? "The order will be added to their account."
                          : "This customer is blocked, so the order will be refused."}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Badge tone="slate">Guest order</Badge>
                      <span>No account has this mobile number or email; it will be placed as a guest order.</span>
                    </div>
                  )}
                </div>

                <Field label="District" required hint="Sets the delivery charge.">
                  <Select value={form.district_id} onChange={set("district_id")}>
                    <option value="">Choose a district…</option>
                    {districts.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </Select>
                  <FieldError message={fieldError("address.district_id")} />
                </Field>
                <Field label="Area">
                  <Input value={form.area} onChange={set("area")} placeholder="e.g. Dhanmondi" />
                  <FieldError message={fieldError("address.area")} />
                </Field>
                <Field label="Address" required className="sm:col-span-2">
                  <Input value={form.line1} onChange={set("line1")} placeholder="House, road, village" />
                  <FieldError message={fieldError("address.line1")} />
                </Field>
                <Field label="Address line 2">
                  <Input value={form.line2} onChange={set("line2")} placeholder="Optional" />
                  <FieldError message={fieldError("address.line2")} />
                </Field>
                <Field label="Postcode">
                  <Input value={form.postcode} onChange={set("postcode")} placeholder="Optional" />
                  <FieldError message={fieldError("address.postcode")} />
                </Field>
                <Field label="Order note" className="sm:col-span-2" hint="Shown on the order, e.g. “Ordered on WhatsApp, call before delivery”.">
                  <Textarea value={form.note} onChange={set("note")} rows={2} maxLength={1000} />
                  <FieldError message={fieldError("note")} />
                </Field>
              </div>
            </section>
          </div>

          {/* ------------------------------ right ----------------------------- */}
          <div className="lg:col-span-2">
            <div className="lg:sticky lg:top-0 space-y-5">
              <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
                <div className="flex items-center justify-between mb-3">
                  <SectionTitle icon={ShoppingBag}>Summary</SectionTitle>
                  {quoting && <Spinner className="w-4 h-4 -mt-3" />}
                </div>

                <Field label="Coupon">
                  {coupon ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-white border border-slate-200 px-3 h-10">
                      <span className="inline-flex items-center gap-1.5 text-sm font-mono font-semibold text-slate-800">
                        <Tag className="w-3.5 h-3.5 text-[#FF5B00]" /> {coupon}
                      </span>
                      <button
                        type="button"
                        className="text-xs font-semibold text-slate-500 hover:text-rose-600"
                        onClick={() => {
                          setCoupon("");
                          setCouponInput("");
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <Input
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && couponInput.trim()) setCoupon(couponInput.trim());
                        }}
                        placeholder="Code"
                        className="font-mono uppercase"
                      />
                      <Button variant="secondary" onClick={() => setCoupon(couponInput.trim())} disabled={!couponInput.trim()}>
                        Apply
                      </Button>
                    </div>
                  )}
                  {quote?.coupon_error ? <p className="text-xs text-rose-600 mt-1">{quote.coupon_error}</p> : null}
                  <FieldError message={fieldError("coupon_code")} />
                </Field>

                <dl className="mt-4 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Subtotal</dt>
                    <dd className="tabular-nums font-medium text-slate-900">{formatTaka(quote?.totals.subtotal ?? 0)}</dd>
                  </div>
                  {(quote?.totals.discount ?? 0) > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <dt>Coupon discount</dt>
                      <dd className="tabular-nums font-medium">−{formatTaka(quote?.totals.discount ?? 0)}</dd>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <dt className="text-slate-500">VAT</dt>
                    <dd className="tabular-nums font-medium text-slate-900">{formatTaka(quote?.totals.vat ?? 0)}</dd>
                  </div>
                  <div className="flex justify-between items-start gap-2">
                    <dt className="text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Truck className="w-3.5 h-3.5" /> Delivery
                      </span>
                      <span className="block text-[11px]">
                        {shippingOverride !== null
                          ? "Agreed with the customer"
                          : quote?.shipping
                          ? `${quote.shipping.zone_name ?? "Zone rate"}${
                              quote.shipping.delivery_days_min
                                ? ` · ${quote.shipping.delivery_days_min}–${quote.shipping.delivery_days_max ?? quote.shipping.delivery_days_min} days`
                                : ""
                            }`
                          : form.district_id
                          ? "No delivery zone"
                          : "Choose a district"}
                      </span>
                    </dt>
                    <dd className="tabular-nums font-medium text-slate-900 text-right">
                      {formatTaka(quote?.totals.shipping ?? 0)}
                      <button
                        type="button"
                        className="block ml-auto text-[11px] font-semibold text-[#FF5B00] hover:underline"
                        onClick={() =>
                          setShippingOverride((o) => (o === null ? poishaToTaka(quote?.shipping?.charge ?? 0) || "0" : null))
                        }
                      >
                        {shippingOverride === null ? "Change" : "Use zone rate"}
                      </button>
                    </dd>
                  </div>
                  {shippingOverride !== null && (
                    <div>
                      <MoneyInput value={shippingOverride} onChange={setShippingOverride} aria-label="Delivery charge" />
                      <p className="text-[11px] text-slate-500 mt-1">Enter 0 for free delivery{districtName ? ` to ${districtName}` : ""}.</p>
                      <FieldError message={fieldError("shipping_charge")} />
                    </div>
                  )}
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-base">
                    <dt className="font-bold text-slate-900">Total</dt>
                    <dd className="tabular-nums font-black text-slate-900">{formatTaka(total)}</dd>
                  </div>
                </dl>
                <InlineError message={quoteError} />
              </section>

              <section>
                <SectionTitle icon={Tag}>Payment</SectionTitle>
                <div className="space-y-4">
                  <Field label="Payment method">
                    <Select
                      value={method}
                      onChange={(e) => setPaymentMethod(e.target.value as "cod" | "bank_transfer")}
                    >
                      {(methods.length
                        ? methods
                        : [{ method: "cod" as const, label: "Cash on delivery" }]
                      ).map((m) => (
                        <option key={m.method} value={m.method}>
                          {m.label}
                        </option>
                      ))}
                    </Select>
                    <FieldError message={fieldError("payment_method")} />
                  </Field>

                  <Field label="Has the customer paid?">
                    <div className="grid grid-cols-3 gap-1.5">
                      {PAID_OPTIONS.map((o) => (
                        <button
                          key={o.value}
                          type="button"
                          onClick={() => setPaid(o.value)}
                          className={cn(
                            "h-9 rounded-lg text-xs font-semibold ring-1 ring-inset transition-colors",
                            paid === o.value
                              ? "bg-[#FF5B00] text-white ring-[#FF5B00]"
                              : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50"
                          )}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </Field>

                  {paid === "partially_paid" && (
                    <Field label="Amount received so far" required>
                      <MoneyInput value={paidAmount} onChange={setPaidAmount} />
                      <FieldError message={fieldError("amount")} />
                      {partialPoisha > 0 && total > partialPoisha && (
                        <p className="text-xs text-slate-500 mt-1">
                          Still due: <span className="font-semibold tabular-nums">{formatTaka(total - partialPoisha)}</span>
                        </p>
                      )}
                    </Field>
                  )}

                  {paid !== "unpaid" && (
                    <p className="text-xs text-amber-700 bg-amber-50 ring-1 ring-inset ring-amber-200 rounded-lg px-3 py-2">
                      A paid or partly paid order is confirmed straight away, the same as marking it paid on the order.
                    </p>
                  )}
                </div>
              </section>

              {submitError && (
                <div className="rounded-xl bg-rose-50 ring-1 ring-inset ring-rose-200 px-3 py-2 text-sm text-rose-700">
                  {submitError}
                </div>
              )}
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmClose}
        title="Discard this order?"
        message="The products and customer details you entered will be lost."
        confirmLabel="Discard"
        onConfirm={() => {
          setConfirmClose(false);
          onClose();
        }}
        onClose={() => setConfirmClose(false)}
      />
    </>
  );
}
