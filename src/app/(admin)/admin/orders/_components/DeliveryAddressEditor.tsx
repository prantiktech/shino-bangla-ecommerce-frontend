"use client";

import React, { useState } from "react";
import { AlertTriangle, Info } from "lucide-react";
import { updateAdminOrderAddressAction } from "@/app/(admin)/actions/orders";
import type { AdminOrderDetail, OrderAddressUpdate } from "@/types/admin-orders";
import { Button, Field, InlineError, Input, Select } from "@/app/(admin)/components/ui";
import { formatTaka } from "@/app/(admin)/components/format";
import type { DistrictOption } from "./CreateOrderModal";

interface AddressForm {
  name: string;
  phone: string;
  line1: string;
  line2: string;
  area: string;
  district_id: string;
  postcode: string;
}

function formFrom(order: AdminOrderDetail): AddressForm {
  const a = order.shipping_address;
  return {
    name: a?.name ?? order.customer.name ?? "",
    phone: a?.phone ?? order.customer.phone ?? "",
    line1: a?.line1 ?? "",
    line2: a?.line2 ?? "",
    area: a?.area ?? "",
    district_id: a?.district_id ? String(a.district_id) : "",
    postcode: a?.postcode ?? "",
  };
}

const orNull = (v: string) => (v.trim() === "" ? null : v.trim());

/**
 * The order popup's Delivery Address box in edit mode: the receiver's name and phone and the
 * whole address, saved with PATCH /admin/orders/{id}/address. A district in another delivery
 * zone recalculates the delivery charge unless the charge is locked or staff keep it.
 */
export function DeliveryAddressEditor({
  order,
  districts,
  onSaved,
  onCancel,
}: {
  order: AdminOrderDetail;
  districts: DistrictOption[];
  /** Called with the saved order and a one-line summary of what changed. */
  onSaved: (updated: AdminOrderDetail, message: string) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<AddressForm>(() => formFrom(order));
  const [keepCharge, setKeepCharge] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const set = (key: keyof AddressForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));
  const fieldError = (key: string) => fieldErrors[key]?.[0];

  const originalDistrict = order.shipping_address?.district_id ? String(order.shipping_address.district_id) : "";
  const districtChanged = form.district_id !== "" && form.district_id !== originalDistrict;
  const chargeLocked = !!order.delivery?.charge_locked;
  const currentCharge = order.totals?.shipping ?? 0;
  // A district list built from the API can miss the order's own district (e.g. a renamed one).
  const districtMissing =
    form.district_id !== "" && !districts.some((d) => String(d.id) === form.district_id);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setFieldErrors({});
    if (!form.name.trim() || !form.phone.trim() || !form.line1.trim() || !form.district_id) {
      setErr("Name, phone, address and district are required.");
      return;
    }

    const payload: OrderAddressUpdate = {
      name: form.name.trim(),
      phone: form.phone.trim(),
      address: {
        line1: form.line1.trim(),
        line2: orNull(form.line2),
        area: orNull(form.area),
        district_id: Number(form.district_id),
        postcode: orNull(form.postcode),
      },
    };
    if (districtChanged && !chargeLocked && keepCharge) payload.keep_delivery_charge = true;

    setSaving(true);
    const res = await updateAdminOrderAddressAction(order.id, payload);
    setSaving(false);
    if (!res.success) {
      setErr(res.error.message);
      setFieldErrors(res.error.fields ?? {});
      return;
    }

    const before = order.totals?.shipping ?? 0;
    const after = res.data.totals?.shipping ?? 0;
    let message = "Delivery address updated.";
    if (before !== after) {
      message += ` Delivery charge ${formatTaka(before)} → ${formatTaka(after)}, total now ${formatTaka(res.data.totals?.grand_total ?? 0)}.`;
    }
    if (res.data.shipment) {
      message += ` Already booked with ${res.data.shipment.courier_label}: update the address with them too.`;
    }
    onSaved(res.data, message);
  };

  return (
    <form onSubmit={save} className="space-y-3 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Receiver name" required className="col-span-2">
          <Input value={form.name} onChange={set("name")} maxLength={255} />
          <FieldError message={fieldError("name")} />
        </Field>
        <Field label="Phone" required className="col-span-2">
          <Input value={form.phone} onChange={set("phone")} inputMode="tel" placeholder="01XXXXXXXXX" />
          <FieldError message={fieldError("phone")} />
        </Field>
        <Field label="Address" required className="col-span-2">
          <Input value={form.line1} onChange={set("line1")} maxLength={255} placeholder="House, road" />
          <FieldError message={fieldError("address.line1")} />
        </Field>
        <Field label="Address line 2">
          <Input value={form.line2} onChange={set("line2")} maxLength={255} />
          <FieldError message={fieldError("address.line2")} />
        </Field>
        <Field label="Area">
          <Input value={form.area} onChange={set("area")} maxLength={255} />
          <FieldError message={fieldError("address.area")} />
        </Field>
        <Field label="District" required>
          <Select value={form.district_id} onChange={set("district_id")}>
            <option value="">Choose a district</option>
            {districtMissing && (
              <option value={form.district_id}>{order.shipping_address?.district ?? "Current district"}</option>
            )}
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
          <FieldError message={fieldError("address.district_id")} />
        </Field>
        <Field label="Postcode">
          <Input value={form.postcode} onChange={set("postcode")} maxLength={16} />
          <FieldError message={fieldError("address.postcode")} />
        </Field>
      </div>

      {districtChanged &&
        (chargeLocked ? (
          <p className="flex items-start gap-1.5 text-xs text-slate-600">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              The delivery charge stays {formatTaka(currentCharge)}: this order is already booked with a courier,
              shipped or paid.
            </span>
          </p>
        ) : (
          <div className="space-y-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
            <p className="flex items-start gap-1.5">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                If the new district is in another delivery zone, the delivery charge and the order total are
                recalculated.
              </span>
            </p>
            <label className="flex cursor-pointer items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={keepCharge}
                onChange={(e) => setKeepCharge(e.target.checked)}
                className="h-4 w-4 accent-[#FF5B00]"
              />
              Keep current charge ({formatTaka(currentCharge)})
            </label>
          </div>
        ))}

      {order.shipment && (
        <p className="flex items-start gap-1.5 text-xs text-amber-700">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Already booked with {order.shipment.courier_label}. Changing it here does not reach the courier: update the
            address with them too.
          </span>
        </p>
      )}

      <InlineError message={err} />

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" size="sm" loading={saving}>
          Save address
        </Button>
      </div>
    </form>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs text-rose-600">{message}</p>;
}
