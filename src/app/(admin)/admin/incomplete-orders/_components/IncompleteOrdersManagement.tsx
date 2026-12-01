"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  Package,
  PhoneCall,
  ShoppingBag,
  ShoppingCart,
  User,
  X,
} from "lucide-react";
import {
  completeAdminIncompleteOrderAction,
  getAdminIncompleteOrdersAction,
  updateAdminIncompleteOrderAction,
} from "@/app/(admin)/actions/incomplete-orders";
import type { Paginated } from "@/app/(admin)/actions/_request";
import type {
  IncompleteOrder,
  IncompleteOrderStatus,
  IncompleteOrderUpdate,
} from "@/types/admin-orders";
import {
  AutoPollToggle,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  InlineError,
  Input,
  LoadingRows,
  Modal,
  NoticeBanner,
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  syncUrlParams,
  TableShell,
  Tabs,
  TBody,
  Textarea,
  THead,
  td,
  th,
  useAutoPoll,
  useDebouncedCallback,
  useNotice,
} from "@/app/(admin)/components/ui";
import { formatDateTime, formatTaka } from "@/app/(admin)/components/format";
import { INCOMPLETE_ORDER_STATUS_META, metaFor, timeAgo } from "@/app/(admin)/components/order-meta";
import { useCan } from "@/app/(admin)/components/permissions";

export interface DistrictOption {
  id: number;
  name: string;
}

interface Filters {
  status: IncompleteOrderStatus | "";
  source: "" | "cart" | "buy_now";
  logged_in: "" | "1" | "0";
  q: string;
}

/** One line of the address, for the list and read-only views. */
function addressLine(item: IncompleteOrder): string {
  const a = item.address;
  return [a?.line1, a?.line2, a?.area, a?.district, a?.postcode].filter(Boolean).join(", ");
}

export function IncompleteOrdersManagement({
  initial,
  initialError,
  initialStatus,
  districts,
}: {
  initial: Paginated<IncompleteOrder>;
  initialError: string | null;
  initialStatus: IncompleteOrderStatus | "";
  districts: DistrictOption[];
}) {
  const can = useCan();
  const [list, setList] = useState(initial);
  const [filters, setFilters] = useState<Filters>({ status: initialStatus, source: "", logged_in: "", q: "" });
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<IncompleteOrder | null>(null);
  const { notice, success, error, clear } = useNotice();

  const load = async (next: Filters, nextPage: number, nextPerPage = perPage, silent = false) => {
    if (!silent) setLoading(true);
    const res = await getAdminIncompleteOrdersAction({
      status: next.status || undefined,
      source: next.source || undefined,
      logged_in: next.logged_in || undefined,
      q: next.q || undefined,
      page: nextPage,
      per_page: nextPerPage,
    });
    if (!silent) setLoading(false);
    if (res.success) setList(res.data);
    else if (!silent) error(res.error.message);
  };

  const autoPoll = useAutoPoll(
    async () => {
      await load(filters, page, perPage, true);
    },
    { intervalMs: 60000, paused: selected !== null }
  );

  const update = (patch: Partial<Filters>) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    setPage(1);
    syncUrlParams({
      status: next.status || "all",
      source: next.source || null,
      logged_in: next.logged_in || null,
      q: next.q || null,
      page: null,
    });
    void load(next, 1, perPage);
  };

  const debouncedSearch = useDebouncedCallback((q: string, current: Filters) => {
    const next = { ...current, q };
    setPage(1);
    syncUrlParams({ q: q || null, page: null });
    void load(next, 1, perPage);
  });

  const handleUpdated = (updated: IncompleteOrder, message: string) => {
    setSelected(updated);
    setList((prev) => ({
      ...prev,
      data: prev.data.map((row) => (row.id === updated.id ? updated : row)),
    }));
    success(message);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={ShoppingCart}
        title="Incomplete Orders"
        description="Abandoned carts and Buy Now checkouts captured as shoppers enter their details. Call the customer, correct their details, then complete the order."
        actions={<AutoPollToggle controller={autoPoll} loading={loading} label="Live 1m" />}
      />

      <NoticeBanner
        notice={notice ?? (initialError ? { type: "error", message: initialError } : null)}
        onClose={clear}
      />

      <Tabs
        tabs={[
          { value: "open", label: "Open" },
          { value: "contacted", label: "Contacted" },
          { value: "converted", label: "Order created" },
          { value: "all", label: "All" },
        ]}
        value={filters.status || "all"}
        onChange={(v) => update({ status: v === "all" ? "" : (v as IncompleteOrderStatus) })}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <SearchInput
          value={filters.q}
          onChange={(v) => {
            setFilters((f) => ({ ...f, q: v }));
            debouncedSearch(v, filters);
          }}
          placeholder="Customer name, phone or email"
        />
        <Select
          value={filters.source}
          onChange={(e) => update({ source: e.target.value as Filters["source"] })}
          aria-label="Source"
        >
          <option value="">All sources (Cart & Buy Now)</option>
          <option value="cart">Cart checkout</option>
          <option value="buy_now">Buy now</option>
        </Select>
        <Select
          value={filters.logged_in}
          onChange={(e) => update({ logged_in: e.target.value as Filters["logged_in"] })}
          aria-label="Signed in filter"
        >
          <option value="">Signed in or visitor</option>
          <option value="1">Signed-in customers</option>
          <option value="0">Visitors (no account)</option>
        </Select>
        {(filters.q || filters.source || filters.logged_in) && (
          <div className="flex items-center">
            <Button variant="ghost" size="sm" icon={X} onClick={() => update({ q: "", source: "", logged_in: "" })}>
              Clear filters
            </Button>
          </div>
        )}
      </div>

      <TableShell>
        <THead>
          <th className={`${th} w-12`}>#</th>
          <th className={th}>Contact</th>
          <th className={th}>Source</th>
          <th className={th}>Items</th>
          <th className={th}>Subtotal</th>
          <th className={th}>Status</th>
          <th className={th}>Staff Note</th>
          <th className={th}>Last Activity</th>
          <th className={`${th} text-right`}>Actions</th>
        </THead>
        <TBody>
          {loading ? (
            <LoadingRows cols={9} />
          ) : list.data.length === 0 ? (
            <tr>
              <td colSpan={9}>
                <EmptyState
                  icon={ShoppingCart}
                  title="No incomplete orders found"
                  description="Abandoned carts and Buy Now drafts appear here automatically when shoppers start checking out."
                />
              </td>
            </tr>
          ) : (
            list.data.map((row, idx) => {
              const rowNum = ((list.meta?.current_page || page) - 1) * (list.meta?.per_page || 20) + idx + 1;
              const st = metaFor(INCOMPLETE_ORDER_STATUS_META, row.status);
              const firstItem = row.items?.[0];
              const address = addressLine(row);
              return (
                <tr key={row.id} className="hover:bg-slate-50/60 cursor-pointer" onClick={() => setSelected(row)}>
                  <td className={`${td} text-xs font-mono text-slate-400 tabular-nums`}>{rowNum}</td>
                  <td className={td}>
                    <div className="font-medium text-slate-900">
                      {row.contact?.name || <span className="text-slate-400 italic">Anonymous shopper</span>}
                    </div>
                    {row.contact?.phone ? (
                      <div className="text-xs font-mono text-slate-600">{row.contact.phone}</div>
                    ) : (
                      <div className="text-xs text-slate-400">No phone yet</div>
                    )}
                    {address && <div className="text-[11px] text-slate-500 truncate max-w-[220px]">{address}</div>}
                  </td>
                  <td className={td}>
                    <Badge tone={row.source === "buy_now" ? "orange" : "blue"}>
                      {row.source === "buy_now" ? "Buy now" : "Cart"}
                    </Badge>
                  </td>
                  <td className={td}>
                    <div className="flex items-center gap-2.5 max-w-[260px]">
                      {firstItem?.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={firstItem.image_url}
                          alt=""
                          className="w-9 h-9 rounded-lg object-cover ring-1 ring-slate-200 bg-white shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                          <Package className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 truncate">
                          {firstItem ? firstItem.product_name : "No items"}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.items_count} unit{row.items_count === 1 ? "" : "s"}
                          {row.items?.length > 1 ? ` (+${row.items.length - 1} more)` : ""}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className={`${td} tabular-nums font-semibold text-slate-900`}>{formatTaka(row.subtotal)}</td>
                  <td className={td}>
                    <Badge tone={st.tone}>{st.label}</Badge>
                    {row.order && (
                      <Link
                        href={`/admin/orders?order=${row.order.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="block text-[11px] font-mono font-semibold text-primary hover:underline mt-0.5"
                      >
                        {row.order.number}
                      </Link>
                    )}
                  </td>
                  <td className={`${td} max-w-[200px]`}>
                    {row.admin_note ? (
                      <span className="text-xs text-slate-700 line-clamp-2">{row.admin_note}</span>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                  <td className={`${td} text-xs text-slate-500 whitespace-nowrap`}>
                    <div>{timeAgo(row.last_activity_at)}</div>
                    <div className="text-[11px] text-slate-400">{formatDateTime(row.last_activity_at)}</div>
                  </td>
                  <td className={`${td} text-right`}>
                    <IconButton
                      label="Inspect incomplete order"
                      icon={Eye}
                      tone="primary"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelected(row);
                      }}
                    />
                  </td>
                </tr>
              );
            })
          )}
        </TBody>
      </TableShell>

      <Pagination
        meta={list.meta}
        disabled={loading}
        onPageChange={(p) => {
          setPage(p);
          void load(filters, p, perPage);
        }}
        onPerPageChange={(pp) => {
          setPerPage(pp);
          setPage(1);
          void load(filters, 1, pp);
        }}
      />

      {selected && (
        <IncompleteOrderModal
          key={selected.id}
          item={selected}
          districts={districts}
          canUpdate={can("incomplete-orders.update")}
          onClose={() => setSelected(null)}
          onSaved={handleUpdated}
        />
      )}
    </div>
  );
}

interface DetailsForm {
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

function formFrom(item: IncompleteOrder): DetailsForm {
  return {
    name: item.contact?.name ?? "",
    phone: item.contact?.phone ?? "",
    email: item.contact?.email ?? "",
    line1: item.address?.line1 ?? "",
    line2: item.address?.line2 ?? "",
    area: item.address?.area ?? "",
    district_id: item.address?.district_id ? String(item.address.district_id) : "",
    postcode: item.address?.postcode ?? "",
    note: item.note ?? "",
  };
}

/** Empty text means "clear it". */
const orNull = (v: string) => (v.trim() === "" ? null : v.trim());

/** The details staff changed, as the PATCH expects them; empty when nothing changed. */
function changedDetails(form: DetailsForm, original: DetailsForm): IncompleteOrderUpdate {
  const out: IncompleteOrderUpdate = {};
  if (form.name !== original.name) out.name = orNull(form.name);
  if (form.phone !== original.phone) out.phone = orNull(form.phone);
  if (form.email !== original.email) out.email = orNull(form.email);
  if (form.note !== original.note) out.note = orNull(form.note);

  const address: NonNullable<IncompleteOrderUpdate["address"]> = {};
  if (form.line1 !== original.line1) address.line1 = orNull(form.line1);
  if (form.line2 !== original.line2) address.line2 = orNull(form.line2);
  if (form.area !== original.area) address.area = orNull(form.area);
  if (form.postcode !== original.postcode) address.postcode = orNull(form.postcode);
  if (form.district_id !== original.district_id) address.district_id = form.district_id ? Number(form.district_id) : null;
  if (Object.keys(address).length > 0) out.address = address;

  return out;
}

function IncompleteOrderModal({
  item,
  districts,
  canUpdate,
  onClose,
  onSaved,
}: {
  item: IncompleteOrder;
  districts: DistrictOption[];
  canUpdate: boolean;
  onClose: () => void;
  onSaved: (updated: IncompleteOrder, message: string) => void;
}) {
  const converted = item.status === "converted";
  const editable = canUpdate && !converted;
  const [original, setOriginal] = useState<DetailsForm>(() => formFrom(item));
  const [form, setForm] = useState<DetailsForm>(() => formFrom(item));
  const [adminNote, setAdminNote] = useState(item.admin_note ?? "");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const stMeta = metaFor(INCOMPLETE_ORDER_STATUS_META, item.status);

  // Once the order is created, bring the status bar (with the order link) back into view.
  const statusBarRef = useRef<HTMLDivElement>(null);
  const orderId = item.order?.id ?? null;
  const orderIdOnOpen = useRef(orderId);
  useEffect(() => {
    if (orderId !== null && orderId !== orderIdOnOpen.current) {
      statusBarRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [orderId]);

  const set = (key: keyof DetailsForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));
  const fieldError = (...keys: string[]) => keys.map((k) => fieldErrors[k]?.[0]).find(Boolean);

  const noteChanged = (adminNote.trim() || null) !== (item.admin_note ?? null);
  const detailChanges = editable ? changedDetails(form, original) : {};
  const dirty = noteChanged || Object.keys(detailChanges).length > 0;

  /** Saves whatever changed (plus an optional status). Returns the saved record, or null on failure. */
  const save = async (status?: "open" | "contacted"): Promise<IncompleteOrder | null> => {
    const payload: IncompleteOrderUpdate = { ...detailChanges };
    if (noteChanged) payload.admin_note = adminNote.trim() || null;
    if (status) payload.status = status;
    if (Object.keys(payload).length === 0) return item;

    setErr(null);
    setFieldErrors({});
    const res = await updateAdminIncompleteOrderAction(item.id, payload);
    if (!res.success) {
      setErr(res.error.message);
      setFieldErrors(res.error.fields ?? {});
      return null;
    }
    const fresh = formFrom(res.data);
    setOriginal(fresh);
    setForm(fresh);
    setAdminNote(res.data.admin_note ?? "");
    return res.data;
  };

  const saveOnly = async (status?: "open" | "contacted") => {
    setBusy(true);
    const saved = await save(status);
    setBusy(false);
    if (saved) {
      onSaved(
        saved,
        status === "contacted" ? "Marked as contacted." : status === "open" ? "Moved back to open." : "Changes saved."
      );
    }
  };

  const complete = async () => {
    setBusy(true);
    // Edits go first, so the order is placed with what staff just typed.
    const saved = await save();
    if (!saved) {
      setBusy(false);
      setConfirming(false);
      return;
    }
    const res = await completeAdminIncompleteOrderAction(item.id);
    setBusy(false);
    setConfirming(false);
    if (!res.success) {
      setErr(res.error.message);
      setFieldErrors(res.error.fields ?? {});
      return;
    }
    onSaved(res.data, `Order ${res.data.order?.number ?? ""} created. It is now in the Orders list as Pending.`);
  };

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      size="lg"
      title={`Incomplete Order #${item.id}`}
      description={`Last active ${formatDateTime(item.last_activity_at)} · Created ${formatDateTime(item.created_at)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Close
          </Button>
          {canUpdate && (
            <Button variant="secondary" loading={busy && !confirming} disabled={!dirty || busy} onClick={() => saveOnly()}>
              Save changes
            </Button>
          )}
          {editable && (
            <Button icon={ShoppingBag} disabled={busy} onClick={() => setConfirming(true)}>
              Complete order
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-5">
        <InlineError message={err} />

        <div
          ref={statusBarRef}
          className="scroll-mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 ring-1 ring-slate-200 px-4 py-3"
        >
          <div className="flex items-center gap-2 flex-wrap">
            <Badge tone={stMeta.tone}>{stMeta.label}</Badge>
            <Badge tone={item.source === "buy_now" ? "orange" : "blue"}>
              {item.source === "buy_now" ? "Buy Now checkout" : "Cart checkout"}
            </Badge>
            <Badge tone="slate">{item.is_logged_in ? "Signed-in customer" : "Visitor"}</Badge>
            {item.order && (
              <Link
                href={`/admin/orders?order=${item.order.id}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                <span>Order {item.order.number}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
          {editable && (
            <div className="flex items-center gap-2">
              {item.status === "open" ? (
                <Button size="sm" variant="secondary" icon={PhoneCall} disabled={busy} onClick={() => saveOnly("contacted")}>
                  Mark contacted
                </Button>
              ) : (
                <Button size="sm" variant="secondary" icon={Clock} disabled={busy} onClick={() => saveOnly("open")}>
                  Back to open
                </Button>
              )}
            </div>
          )}
        </div>

        {item.contacted_by && (
          <p className="text-xs text-slate-500 -mt-2">
            {converted ? "Handled" : "Called"} by <strong className="text-slate-700">{item.contacted_by.name}</strong>
            {item.contacted_at ? ` · ${formatDateTime(item.contacted_at)}` : ""}
          </p>
        )}

        {/* Customer details */}
        <section className="rounded-xl ring-1 ring-slate-200 p-4 space-y-3 text-sm">
          <h3 className="font-semibold text-slate-900 flex items-center gap-1.5">
            <User className="w-4 h-4 text-slate-400" /> Customer details
            {editable && <span className="text-xs font-normal text-slate-500">· correct them after the call</span>}
          </h3>
          {editable ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Name" required>
                <Input value={form.name} onChange={set("name")} maxLength={255} />
                <FieldError message={fieldError("name")} />
              </Field>
              <Field label="Phone" required>
                <Input value={form.phone} onChange={set("phone")} inputMode="tel" placeholder="01XXXXXXXXX" />
                <FieldError message={fieldError("phone")} />
              </Field>
              <Field label="Email">
                <Input value={form.email} onChange={set("email")} type="email" maxLength={255} />
                <FieldError message={fieldError("email")} />
              </Field>
              <Field label="District" required hint="Sets the delivery charge.">
                <Select value={form.district_id} onChange={set("district_id")}>
                  <option value="">Choose a district</option>
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
                <FieldError message={fieldError("address.district_id")} />
              </Field>
              <Field label="Address" required className="sm:col-span-2">
                <Input value={form.line1} onChange={set("line1")} maxLength={255} placeholder="House, road" />
                <FieldError message={fieldError("address.line1")} />
              </Field>
              <Field label="Address line 2">
                <Input value={form.line2} onChange={set("line2")} maxLength={255} />
              </Field>
              <Field label="Area">
                <Input value={form.area} onChange={set("area")} maxLength={255} />
              </Field>
              <Field label="Postcode">
                <Input value={form.postcode} onChange={set("postcode")} maxLength={16} />
              </Field>
              <Field label="Customer note" className="sm:col-span-2">
                <Textarea rows={2} maxLength={1000} value={form.note} onChange={set("note")} />
                <FieldError message={fieldError("note")} />
              </Field>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <ReadOnly label="Name" value={item.contact?.name} />
              <ReadOnly label="Phone" value={item.contact?.phone} mono />
              <ReadOnly label="Email" value={item.contact?.email} />
              <ReadOnly label="Address" value={addressLine(item)} />
              {item.note && <ReadOnly label="Customer note" value={item.note} className="sm:col-span-2" />}
            </div>
          )}
        </section>

        {/* Items table */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <Package className="w-4 h-4 text-slate-400" /> Items ({item.items?.length || 0})
            </h3>
            <span className="text-sm font-bold text-slate-900 tabular-nums">Subtotal: {formatTaka(item.subtotal)}</span>
          </div>
          <div className="rounded-xl ring-1 ring-slate-200 overflow-x-auto">
            <table className="w-full min-w-[500px] text-sm">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold w-10">#</th>
                  <th className="px-3 py-2 text-left font-semibold">Product</th>
                  <th className="px-3 py-2 text-left font-semibold">SKU</th>
                  <th className="px-3 py-2 text-right font-semibold">Qty</th>
                  <th className="px-3 py-2 text-right font-semibold">Unit</th>
                  <th className="px-3 py-2 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(item.items || []).map((it, idx) => (
                  <tr key={`${it.variant_id}-${idx}`}>
                    <td className="px-3 py-2.5 text-xs font-mono text-slate-400 tabular-nums">{idx + 1}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2.5">
                        {it.image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={it.image_url}
                            alt=""
                            className="w-9 h-9 rounded-lg object-cover ring-1 ring-slate-200 bg-white shrink-0"
                          />
                        ) : null}
                        <div>
                          <div className="font-medium text-slate-900">{it.product_name}</div>
                          {it.variant_label && <div className="text-xs text-slate-500">{it.variant_label}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs text-slate-600">{it.sku || "—"}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{it.quantity}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatTaka(it.unit_price)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{formatTaka(it.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!converted && (
            <p className="text-xs text-slate-500">
              Prices as the customer saw them. The order uses today&apos;s prices and adds the delivery charge.
            </p>
          )}
        </section>

        {/* Staff note */}
        {canUpdate ? (
          <section className="space-y-3 pt-2 border-t border-slate-100">
            <Field label="Staff note" hint="Internal only: what the customer said on the call (up to 2,000 characters).">
              <Textarea
                rows={3}
                maxLength={2000}
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                placeholder="e.g. Called customer, confirmed delivery address."
              />
            </Field>
          </section>
        ) : (
          item.admin_note && (
            <section className="rounded-xl bg-slate-50 ring-1 ring-slate-200 p-3 text-sm">
              <div className="text-xs font-semibold text-slate-500 mb-1">Staff note</div>
              <p className="text-slate-800 whitespace-pre-line">{item.admin_note}</p>
            </section>
          )
        )}
      </div>

      <ConfirmDialog
        open={confirming}
        title="Complete this order?"
        tone="primary"
        confirmLabel="Complete order"
        loading={busy}
        onClose={() => !busy && setConfirming(false)}
        onConfirm={complete}
        message={
          <>
            This creates a <strong>Cash on delivery</strong> order for <strong>{form.name || "the customer"}</strong> at
            today&apos;s prices, with the delivery charge for their district. It then appears in the Orders list as
            Pending and the customer is notified, like any other order.
          </>
        }
      >
        {dirty && <p className="text-xs text-slate-500">Your unsaved changes are saved first.</p>}
        <p className="text-xs text-slate-500 flex items-center gap-1">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Stock is held as soon as the order is created.
        </p>
      </ConfirmDialog>
    </Modal>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-xs text-rose-600 mt-1">{message}</p>;
}

function ReadOnly({
  label,
  value,
  mono,
  className,
}: {
  label: string;
  value: string | null | undefined;
  mono?: boolean;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="text-xs text-slate-400">{label}</div>
      <div className={mono ? "font-mono font-semibold text-slate-900" : "text-slate-800"}>{value || "—"}</div>
    </div>
  );
}
