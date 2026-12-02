"use client";

import React, { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import {
  AdminProductDetail,
  AdminProductPayload,
  ProductStatus,
  createAdminProductAction,
  getAdminProductAction,
  updateAdminProductAction,
  updateAdminProductLinksAction,
} from "@/app/(admin)/actions/products";
import type { OptionType } from "@/app/(admin)/actions/option-types";
import { ShippingZone, getAdminShippingZonesAction } from "@/app/(admin)/actions/shipping";
import {
  Button,
  Field,
  GalleryUpload,
  HtmlEditor,
  IconButton,
  ImageUpload,
  InlineError,
  Input,
  MediaValue,
  Modal,
  MoneyInput,
  Select,
  Spinner,
  Tabs,
  Textarea,
  Toggle,
} from "@/app/(admin)/components/ui";
import { ProductPicker, ProductRef } from "@/app/(admin)/components/pickers";
import { poishaToTaka, slugify, takaToPoisha } from "@/app/(admin)/components/format";

type Option = { id: number; name: string; depth?: number };

/** The backend's limit (ProductRules::MAX_ADDITIONAL_CATEGORIES). */
const MAX_EXTRA_CATEGORIES = 10;
type Tab = "details" | "media" | "variants" | "specs" | "seo" | "links";

/** One value of an option as typed: "6" + "mm", "Red". Only the first option's values have a picture. */
interface ValueDraft {
  value: string;
  unit: string;
  image: MediaValue | null;
}

/** An option the product varies by (Color, Size...), with its values. */
interface OptionDraft {
  option_type_id: string;
  values: ValueDraft[];
}

/** The backend's limits (ProductRules::MAX_OPTIONS / MAX_OPTION_VALUES). */
const MAX_OPTIONS = 3;
const MAX_OPTION_VALUES = 50;

interface VariantRow {
  id?: number;
  sku: string;
  /** One value per option, in option order. Empty for a product sold in one form. */
  values: { value: string; unit: string }[];
  price: string;
  discount_price: string;
  cost_price: string;
  stock: string;
  low_stock_threshold: string;
  min_order_qty: string;
  max_order_qty: string;
  weight: string; // grams
  is_active: boolean;
  image: MediaValue | null;
}

interface FormState {
  name: string;
  slug: string;
  category_id: string;
  additional_category_ids: number[];
  brand_id: string;
  status: ProductStatus;
  short_description: string;
  description: string;
  is_featured: boolean;
  is_trending: boolean;
  is_new_arrival: boolean;
  is_best_seller: boolean;
  /** Zone id → the product's own delivery charge in taka; blank = the zone's normal rate. */
  shipping_charges: Record<number, string>;
  shipping_charge_per_piece: boolean;
  main_image: MediaValue | null;
  gallery: MediaValue[];
  video_url: string;
  options: OptionDraft[];
  variants: VariantRow[];
  specifications: { key: string; value: string }[];
  tags: string[];
  seo_title: string;
  seo_description: string;
  seo_keywords: string;
  related: ProductRef[];
  cross_sell: ProductRef[];
  upsell: ProductRef[];
}

const blankVariant = (): VariantRow => ({
  sku: "",
  values: [],
  price: "",
  discount_price: "",
  cost_price: "",
  stock: "0",
  low_stock_threshold: "",
  min_order_qty: "1",
  max_order_qty: "",
  weight: "",
  is_active: true,
  image: null,
});

const blankForm = (): FormState => ({
  name: "",
  slug: "",
  category_id: "",
  additional_category_ids: [],
  brand_id: "",
  status: "draft",
  short_description: "",
  description: "",
  is_featured: false,
  is_trending: false,
  is_new_arrival: true,
  is_best_seller: false,
  shipping_charges: {},
  shipping_charge_per_piece: true,
  main_image: null,
  gallery: [],
  video_url: "",
  options: [],
  variants: [blankVariant()],
  specifications: [],
  tags: [],
  seo_title: "",
  seo_description: "",
  seo_keywords: "",
  related: [],
  cross_sell: [],
  upsell: [],
});

const str = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));
const intOrNull = (v: string) => (v.trim() === "" ? null : Math.round(Number(v)));

/** "6 mm", "6MM" and "6mm" are one value, as the API sees them. */
const norm = (value: string, unit: string) => `${value}${unit}`.toLowerCase().replace(/\s+/g, "");
const valueLabel = (v: { value: string; unit: string }) => `${v.value.trim()}${v.unit.trim() ? ` ${v.unit.trim()}` : ""}`;
const comboKey = (values: { value: string; unit: string }[]) => values.map((v) => norm(v.value, v.unit)).join("|");

function optionsFromDetail(p: AdminProductDetail): OptionDraft[] {
  if (p.options) {
    return p.options.map((o) => ({
      option_type_id: String(o.option_type_id),
      values: o.values.map((v) => ({
        value: v.value,
        unit: v.unit ?? "",
        image: v.image ? { id: v.image.id, url: v.image.url } : null,
      })),
    }));
  }
  // An older API: one option, its values taken from the variants.
  if (!p.option_type_id) return [];
  const values: ValueDraft[] = [];
  for (const v of p.variants) {
    const draft = { value: v.value ?? "", unit: v.unit ?? "", image: null };
    if (!values.some((x) => norm(x.value, x.unit) === norm(draft.value, draft.unit))) values.push(draft);
  }
  return [{ option_type_id: String(p.option_type_id), values }];
}

/** Every combination of the options' values, in order: Red/6, Red/8, Black/6, Black/8. */
function combinations(options: OptionDraft[]): { value: string; unit: string }[][] {
  return options.reduce<{ value: string; unit: string }[][]>(
    (acc, option) => acc.flatMap((combo) => option.values.map((v) => [...combo, { value: v.value.trim(), unit: v.unit.trim() }])),
    [[]],
  );
}

/** Variants whose values no longer match the options (Generate has not been pressed since). */
function outOfStep(f: FormState): boolean {
  if (f.options.length === 0) return f.variants.some((v) => v.values.length > 0);
  const possible = new Set(combinations(f.options).map(comboKey));
  return f.variants.some((v) => v.values.length !== f.options.length || !possible.has(comboKey(v.values)));
}

function fromDetail(p: AdminProductDetail): FormState {
  return {
    name: p.name,
    slug: p.slug,
    category_id: str(p.category_id),
    additional_category_ids: p.additional_category_ids ?? [],
    brand_id: str(p.brand_id),
    status: p.status,
    short_description: p.short_description ?? "",
    description: p.description ?? "",
    is_featured: p.is_featured,
    is_trending: p.is_trending,
    is_new_arrival: p.is_new_arrival,
    is_best_seller: p.is_best_seller,
    shipping_charges: Object.fromEntries((p.shipping_charges ?? []).map((c) => [c.zone_id, poishaToTaka(c.charge)])),
    shipping_charge_per_piece: p.shipping_charge_per_piece ?? true,
    main_image: p.main_image ? { id: p.main_image.id, url: p.main_image.url } : null,
    gallery: (p.gallery ?? []).map((g) => ({ id: g.id, url: g.url })),
    video_url: p.video_url ?? "",
    options: optionsFromDetail(p),
    variants: p.variants.length
      ? p.variants.map((v) => ({
          id: v.id,
          sku: v.sku,
          values: (v.values ?? (p.option_type_id ? [{ value: v.value ?? "", unit: v.unit }] : [])).map((x) => ({
            value: x.value ?? "",
            unit: x.unit ?? "",
          })),
          price: poishaToTaka(v.price),
          discount_price: poishaToTaka(v.discount_price),
          cost_price: poishaToTaka(v.cost_price),
          stock: str(v.stock),
          low_stock_threshold: str(v.low_stock_threshold),
          min_order_qty: str(v.min_order_qty ?? 1),
          max_order_qty: str(v.max_order_qty),
          weight: str(v.weight_grams),
          is_active: v.is_active ?? true,
          image: v.image ? { id: v.image.id, url: v.image.url } : null,
        }))
      : [blankVariant()],
    specifications: p.specifications ?? [],
    tags: p.tags ?? [],
    seo_title: p.seo_title ?? "",
    seo_description: p.seo_description ?? "",
    seo_keywords: p.seo_keywords ?? "",
    related: p.links?.related ?? [],
    cross_sell: p.links?.cross_sell ?? [],
    upsell: p.links?.upsell ?? [],
  };
}

/** Client-side checks that mirror the API rules, so most mistakes are caught before saving. */
function validate(f: FormState): { tab: Tab; message: string } | null {
  if (!f.name.trim()) return { tab: "details", message: "Product name is required." };
  if (!f.category_id) return { tab: "details", message: "Choose the main category." };
  if (f.video_url && !/^https:\/\//.test(f.video_url)) return { tab: "media", message: "The video link must start with https://." };
  if (f.variants.length === 0) return { tab: "variants", message: "Add at least one variant." };
  const types = new Set<string>();
  for (const [i, o] of f.options.entries()) {
    if (!o.option_type_id) return { tab: "variants", message: `Choose what option ${i + 1} is (Color, Size...).` };
    if (types.has(o.option_type_id)) return { tab: "variants", message: "The same option is chosen twice." };
    types.add(o.option_type_id);
    if (o.values.length === 0) return { tab: "variants", message: `Add at least one value to option ${i + 1}.` };
  }
  if (outOfStep(f)) return { tab: "variants", message: "The options changed: press “Generate variants” to update the list." };
  if (f.options.length === 0 && f.variants.length !== 1) return { tab: "variants", message: "A product without options has exactly one variant." };
  const skus = new Set<string>();
  for (const [i, v] of f.variants.entries()) {
    const n = f.variants.length > 1 ? ` (variant ${i + 1})` : "";
    if (!v.sku.trim()) return { tab: "variants", message: `SKU is required${n}.` };
    if (skus.has(v.sku.trim().toUpperCase())) return { tab: "variants", message: `SKU ${v.sku} is used twice.` };
    skus.add(v.sku.trim().toUpperCase());
    const price = takaToPoisha(v.price);
    if (price === null || price < 0) return { tab: "variants", message: `Enter a price${n}.` };
    const disc = takaToPoisha(v.discount_price);
    if (disc !== null && disc >= price) return { tab: "variants", message: `The discount price must be lower than the price${n}.` };
    const min = intOrNull(v.min_order_qty);
    const max = intOrNull(v.max_order_qty);
    if (min !== null && max !== null && max < min) return { tab: "variants", message: `Maximum order quantity is below the minimum${n}.` };
  }
  for (const v of Object.values(f.shipping_charges)) {
    if (v.trim() === "") continue;
    const charge = takaToPoisha(v);
    if (charge === null || charge < 0) return { tab: "variants", message: "A delivery charge must be 0 or more taka." };
  }
  if (f.specifications.some((s) => !s.key.trim() || !s.value.trim()))
    return { tab: "specs", message: "Every specification needs a name and a value, or remove the empty row." };
  return null;
}

/**
 * @param zones the zones the form showed; without them (not loaded, or no `shipping.view`)
 * the product's delivery charges are left as they are.
 */
function toPayload(f: FormState, zones: ShippingZone[] | null): AdminProductPayload {
  const hasOptions = f.options.length > 0;
  return {
    name: f.name.trim(),
    slug: f.slug.trim() || null,
    category_id: Number(f.category_id),
    // The main category is never sent as an extra one too.
    additional_category_ids: f.additional_category_ids.filter((id) => id !== Number(f.category_id)),
    brand_id: f.brand_id ? Number(f.brand_id) : null,
    status: f.status,
    short_description: f.short_description.trim() || null,
    description: f.description.trim() || null,
    is_featured: f.is_featured,
    is_trending: f.is_trending,
    is_new_arrival: f.is_new_arrival,
    is_best_seller: f.is_best_seller,
    shipping_charge_per_piece: f.shipping_charge_per_piece,
    ...(zones
      ? {
          shipping_charges: zones.flatMap((z) => {
            const charge = takaToPoisha(f.shipping_charges[z.id] ?? "");
            return charge === null ? [] : [{ zone_id: z.id, charge }];
          }),
        }
      : {}),
    main_image_id: f.main_image?.id ?? null,
    gallery_image_ids: f.gallery.map((g) => g.id),
    video_url: f.video_url.trim() || null,
    // With options, the newer form (every option and each variant's values); without, as before.
    ...(hasOptions
      ? {
          options: f.options.map((o, i) => ({
            option_type_id: Number(o.option_type_id),
            values: o.values.map((v) => ({
              value: v.value.trim(),
              unit: v.unit.trim() || null,
              // Pictures go with the first option's values (one per colour).
              ...(i === 0 ? { image_id: v.image?.id ?? null } : {}),
            })),
          })),
        }
      : { option_type_id: null }),
    variants: f.variants.map((v) => ({
      ...(v.id ? { id: v.id } : {}),
      sku: v.sku.trim(),
      ...(hasOptions ? { values: v.values.map((x) => ({ value: x.value.trim(), unit: x.unit.trim() || null })) } : {}),
      price: takaToPoisha(v.price) ?? 0,
      discount_price: takaToPoisha(v.discount_price),
      cost_price: takaToPoisha(v.cost_price),
      stock: Math.max(0, intOrNull(v.stock) ?? 0),
      low_stock_threshold: intOrNull(v.low_stock_threshold),
      min_order_qty: Math.max(1, intOrNull(v.min_order_qty) ?? 1),
      max_order_qty: intOrNull(v.max_order_qty),
      weight_grams: intOrNull(v.weight),
      image_id: v.image?.id ?? null,
      is_active: v.is_active,
    })),
    specifications: f.specifications.length ? f.specifications.map((s) => ({ key: s.key.trim(), value: s.value.trim() })) : null,
    tags: f.tags,
    seo_title: f.seo_title.trim() || null,
    seo_description: f.seo_description.trim() || null,
    seo_keywords: f.seo_keywords.trim() || null,
  };
}

export function ProductFormModal({
  open,
  productId,
  categories,
  brands,
  optionTypes,
  onClose,
  onSaved,
}: {
  open: boolean;
  productId: number | null;
  categories: Option[];
  brands: Option[];
  optionTypes: OptionType[];
  onClose: () => void;
  onSaved: (name: string, created: boolean) => void;
}) {
  const [form, setForm] = useState<FormState>(blankForm);
  const [original, setOriginal] = useState<AdminProductDetail | null>(null);
  const [tab, setTab] = useState<Tab>("details");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [tagInput, setTagInput] = useState("");
  const [loadedFor, setLoadedFor] = useState<number | null | undefined>(undefined);
  const [zones, setZones] = useState<ShippingZone[] | null>(null);
  const [zonesError, setZonesError] = useState<string | null>(null);

  // Reset or load whenever the modal opens for a different product (adjusted during render).
  const key = open ? productId : undefined;
  if (key !== loadedFor) {
    setLoadedFor(key);
    if (open) {
      setTab("details");
      setFormError(null);
      setTagInput("");
      setOriginal(null);
      setForm(blankForm());
      setLoading(!!productId);
    }
  }

  // Delivery zones, for the product's own delivery charges. Loaded once.
  useEffect(() => {
    if (!open || zones) return;
    let cancelled = false;
    getAdminShippingZonesAction().then((res) => {
      if (cancelled) return;
      if (res.success) setZones(res.data);
      else setZonesError(res.error.message);
    });
    return () => {
      cancelled = true;
    };
  }, [open, zones]);

  // Fetch the product being edited; state is only set from the async callback.
  useEffect(() => {
    if (!open || !productId) return;
    let cancelled = false;
    getAdminProductAction(productId).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (res.success) {
        setOriginal(res.data);
        setForm(fromDetail(res.data));
      } else setFormError(res.error.message);
    });
    return () => {
      cancelled = true;
    };
  }, [open, productId]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setVariant = (i: number, patch: Partial<VariantRow>) =>
    setForm((f) => ({ ...f, variants: f.variants.map((v, j) => (j === i ? { ...v, ...patch } : v)) }));

  const addTag = () => {
    const t = tagInput.trim();
    if (t && !form.tags.includes(t) && form.tags.length < 30) set("tags", [...form.tags, t.slice(0, 64)]);
    setTagInput("");
  };

  const save = async () => {
    const problem = validate(form);
    if (problem) {
      setTab(problem.tab);
      setFormError(problem.message);
      return;
    }
    setSaving(true);
    setFormError(null);
    const payload = toPayload(form, zones);
    const res = productId ? await updateAdminProductAction(productId, payload) : await createAdminProductAction(payload);
    if (!res.success) {
      setSaving(false);
      setFormError(res.error.message);
      return;
    }

    // Linked products are saved through their own endpoint.
    const ids = (l: ProductRef[]) => l.map((p) => p.id);
    const links = { related: ids(form.related), cross_sell: ids(form.cross_sell), upsell: ids(form.upsell) };
    const before = original?.links;
    const changed =
      !before
        ? links.related.length + links.cross_sell.length + links.upsell.length > 0
        : JSON.stringify(links) !==
          JSON.stringify({ related: ids(before.related), cross_sell: ids(before.cross_sell), upsell: ids(before.upsell) });
    if (changed) {
      const lr = await updateAdminProductLinksAction(res.data.id, links);
      if (!lr.success) {
        setSaving(false);
        setFormError(`Product saved, but linked products failed: ${lr.error.message}`);
        return;
      }
    }
    setSaving(false);
    onSaved(res.data.name, !productId);
  };


  return (
    <Modal
      open={open}
      onClose={onClose}
      title={productId ? (original ? `Edit ${original.name}` : "Edit product") : "New product"}
      description={original ? `Sold ${original.sold_count} · viewed ${original.view_count} · rating ${original.rating_avg || "—"}` : undefined}
      size="xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button loading={saving} disabled={loading} onClick={save}>
            {productId ? "Save product" : "Create product"}
          </Button>
        </>
      }
    >
      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : (
        <div className="space-y-5">
          <Tabs<Tab>
            tabs={[
              { value: "details", label: "Details" },
              { value: "media", label: "Images" },
              { value: "variants", label: "Price & stock", count: form.variants.length },
              { value: "specs", label: "Specifications" },
              { value: "seo", label: "SEO & tags" },
              { value: "links", label: "Linked products" },
            ]}
            value={tab}
            onChange={setTab}
          />
          <InlineError message={formError} />

          {tab === "details" && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Product name" required className="sm:col-span-2">
                  <Input
                    value={form.name}
                    maxLength={255}
                    onChange={(e) => {
                      const name = e.target.value;
                      setForm((f) => ({ ...f, name, slug: productId || f.slug !== slugify(f.name) ? f.slug : slugify(name) }));
                    }}
                    autoFocus
                  />
                </Field>
                <Field label="Main category" required hint="Decides VAT and the breadcrumb on the product page.">
                  <Select
                    value={form.category_id}
                    onChange={(e) => {
                      const main = e.target.value;
                      // A category can't be the main one and an extra one at once.
                      setForm((f) => ({
                        ...f,
                        category_id: main,
                        additional_category_ids: f.additional_category_ids.filter((id) => String(id) !== main),
                      }));
                    }}
                  >
                    <option value="">Choose a category</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {"— ".repeat(c.depth ?? 0)}
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Brand">
                  <Select value={form.brand_id} onChange={(e) => set("brand_id", e.target.value)}>
                    <option value="">No brand</option>
                    {brands.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  label="Also show in"
                  className="sm:col-span-2"
                  hint={`Optional. The product is also listed on these category pages (up to ${MAX_EXTRA_CATEGORIES}).`}
                >
                  <AlsoShowIn
                    categories={categories}
                    mainId={form.category_id ? Number(form.category_id) : null}
                    value={form.additional_category_ids}
                    onChange={(ids) => set("additional_category_ids", ids)}
                  />
                </Field>
                <Field label="URL slug" hint="Leave blank to generate from the name.">
                  <Input value={form.slug} onChange={(e) => set("slug", e.target.value)} maxLength={180} />
                </Field>
                <Field label="Status">
                  <Select value={form.status} onChange={(e) => set("status", e.target.value as ProductStatus)}>
                    <option value="active">Active (on sale)</option>
                    <option value="draft">Draft (not published)</option>
                    <option value="hidden">Hidden (off sale)</option>
                  </Select>
                </Field>
              </div>
              <Field label="Short description" hint="Shown near the price. Up to 1000 characters.">
                <Textarea value={form.short_description} onChange={(e) => set("short_description", e.target.value)} rows={2} maxLength={1000} />
              </Field>
              <Field label="Full description">
                <HtmlEditor value={form.description} onChange={(v) => set("description", v)} rows={10} allowImages />
              </Field>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl ring-1 ring-slate-200 p-4">
                <Toggle checked={form.is_featured} onChange={(v) => set("is_featured", v)} label="Featured" description="Home page featured section" />
                <Toggle checked={form.is_trending} onChange={(v) => set("is_trending", v)} label="Trending" />
                <Toggle checked={form.is_new_arrival} onChange={(v) => set("is_new_arrival", v)} label="New arrival" />
                <Toggle checked={form.is_best_seller} onChange={(v) => set("is_best_seller", v)} label="Best seller" />
              </div>
            </div>
          )}

          {tab === "media" && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                <Field label="Main image" hint="Square images look best.">
                  <ImageUpload value={form.main_image} onChange={(v) => set("main_image", v)} />
                </Field>
                <Field label="Gallery" className="sm:col-span-2" hint="Up to 50 extra images.">
                  <GalleryUpload value={form.gallery} onChange={(v) => set("gallery", v)} max={50} />
                </Field>
              </div>
              <Field label="Video link" hint="An https link, e.g. a YouTube video.">
                <Input type="url" value={form.video_url} onChange={(e) => set("video_url", e.target.value)} placeholder="https://" />
              </Field>
            </div>
          )}

          {tab === "variants" && (
            <div className="space-y-5">
              <VariantsEditor form={form} setForm={setForm} setVariant={setVariant} optionTypes={optionTypes} editing={!!productId} />
              <DeliveryCharges
                zones={zones}
                error={zonesError}
                value={form.shipping_charges}
                perPiece={form.shipping_charge_per_piece}
                onChange={(charges) => set("shipping_charges", charges)}
                onPerPieceChange={(v) => set("shipping_charge_per_piece", v)}
              />
            </div>
          )}

          {tab === "specs" && (
            <div className="space-y-3">
              <p className="text-sm text-slate-500">Technical details shown in a table on the product page.</p>
              {form.specifications.map((s, i) => (
                <div key={i} className="grid grid-cols-[1fr_2fr_auto] gap-2 items-center">
                  <Input
                    value={s.key}
                    placeholder="Name, e.g. Capacity"
                    maxLength={100}
                    aria-label="Specification name"
                    onChange={(e) => set("specifications", form.specifications.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))}
                  />
                  <Input
                    value={s.value}
                    placeholder="Value, e.g. 4.5 kg"
                    maxLength={1000}
                    aria-label="Specification value"
                    onChange={(e) => set("specifications", form.specifications.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
                  />
                  <IconButton label="Remove" icon={X} tone="danger" onClick={() => set("specifications", form.specifications.filter((_, j) => j !== i))} />
                </div>
              ))}
              <Button
                variant="secondary"
                icon={Plus}
                disabled={form.specifications.length >= 100}
                onClick={() => set("specifications", [...form.specifications, { key: "", value: "" }])}
              >
                Add specification
              </Button>
            </div>
          )}

          {tab === "seo" && (
            <div className="space-y-4">
              <Field label="Tags" hint="Press Enter to add. Helps search.">
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {form.tags.map((t) => (
                    <span key={t} className="inline-flex items-center gap-1 rounded-md bg-slate-100 pl-2 pr-1 py-0.5 text-xs font-medium text-slate-700">
                      {t}
                      <button type="button" aria-label={`Remove ${t}`} onClick={() => set("tags", form.tags.filter((x) => x !== t))} className="p-0.5 rounded hover:bg-slate-200">
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <Input
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                  onBlur={addTag}
                  placeholder="Add a tag"
                />
              </Field>
              <Field label="SEO title">
                <Input value={form.seo_title} onChange={(e) => set("seo_title", e.target.value)} maxLength={255} placeholder={form.name} />
              </Field>
              <Field label="SEO description" hint={`${form.seo_description.length}/500`}>
                <Textarea value={form.seo_description} onChange={(e) => set("seo_description", e.target.value)} rows={3} maxLength={500} />
              </Field>
              <Field label="SEO keywords" hint="Comma separated.">
                <Input value={form.seo_keywords} onChange={(e) => set("seo_keywords", e.target.value)} maxLength={500} />
              </Field>
            </div>
          )}

          {tab === "links" && (
            <div className="space-y-5">
              <Field label="Related products" hint="Shown as “You may also like”.">
                <ProductPicker value={form.related} onChange={(v) => set("related", v)} excludeIds={productId ? [productId] : []} />
              </Field>
              <Field label="Frequently bought together" hint="Cross-sells shown in the cart.">
                <ProductPicker value={form.cross_sell} onChange={(v) => set("cross_sell", v)} excludeIds={productId ? [productId] : []} />
              </Field>
              <Field label="Upgrades" hint="Better or bigger alternatives (upsells).">
                <ProductPicker value={form.upsell} onChange={(v) => set("upsell", v)} excludeIds={productId ? [productId] : []} />
              </Field>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

/**
 * "Also show in": the extra categories a product is listed under, as removable chips plus a
 * dropdown to add one. The main category isn't offered (it already lists the product).
 */
function AlsoShowIn({
  categories,
  mainId,
  value,
  onChange,
}: {
  categories: Option[];
  mainId: number | null;
  value: number[];
  onChange: (ids: number[]) => void;
}) {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const chosen = value.filter((id) => id !== mainId);
  const full = chosen.length >= MAX_EXTRA_CATEGORIES;

  return (
    <div className="space-y-2">
      {chosen.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Also shown in">
          {chosen.map((id) => (
            <li
              key={id}
              className="inline-flex items-center gap-1 rounded-full bg-brand-50 ring-1 ring-brand-200 pl-2.5 pr-1 py-0.5 text-xs font-semibold text-brand-700"
            >
              {byId.get(id)?.name ?? `Category #${id}`}
              <button
                type="button"
                aria-label={`Stop showing in ${byId.get(id)?.name ?? "this category"}`}
                onClick={() => onChange(chosen.filter((x) => x !== id))}
                className="p-0.5 rounded-full hover:bg-brand-100 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Select
        value=""
        disabled={full}
        aria-label="Add a category to also show the product in"
        onChange={(e) => {
          const id = Number(e.target.value);
          if (id && !chosen.includes(id)) onChange([...chosen, id]);
        }}
      >
        <option value="">{full ? `Up to ${MAX_EXTRA_CATEGORIES} categories` : "Add a category…"}</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id} disabled={c.id === mainId || chosen.includes(c.id)}>
            {"— ".repeat(c.depth ?? 0)}
            {c.name}
            {c.id === mainId ? " (main)" : ""}
          </option>
        ))}
      </Select>
    </div>
  );
}

/**
 * The "Price & stock" tab.
 *
 * With no options the product is sold in one form: one card of price and stock, as before. With
 * options (up to 3, e.g. Color and Size) staff list each option's values, press "Generate variants"
 * to get every combination, then set each one's SKU, price and stock. Regenerating keeps the rows
 * that still exist (id, SKU, price, stock) and can be undone if it dropped any.
 */
function VariantsEditor({
  form,
  setForm,
  setVariant,
  optionTypes,
  editing,
}: {
  form: FormState;
  setForm: React.Dispatch<React.SetStateAction<FormState>>;
  setVariant: (i: number, patch: Partial<VariantRow>) => void;
  optionTypes: OptionType[];
  editing: boolean;
}) {
  const [drafts, setDrafts] = useState<Record<number, { value: string; unit: string }>>({});
  const [undo, setUndo] = useState<{ variants: VariantRow[]; removed: string[] } | null>(null);
  const [bulk, setBulk] = useState({ price: "", discount_price: "", cost_price: "", stock: "" });

  const hasOptions = form.options.length > 0;
  const stale = outOfStep(form);
  const comboCount = hasOptions ? combinations(form.options).length : 1;
  const typeName = (id: string) => optionTypes.find((o) => String(o.id) === id)?.name ?? "Option";

  const setOptions = (options: OptionDraft[]) => setForm((f) => ({ ...f, options }));
  const updateOption = (i: number, patch: Partial<OptionDraft>) => setOptions(form.options.map((o, j) => (j === i ? { ...o, ...patch } : o)));

  const addValue = (i: number) => {
    const draft = drafts[i] ?? { value: "", unit: "" };
    const value = draft.value.trim().slice(0, 64);
    const unit = draft.unit.trim().slice(0, 16);
    const option = form.options[i];
    if (!value || !option || option.values.length >= MAX_OPTION_VALUES) return;
    if (!option.values.some((v) => norm(v.value, v.unit) === norm(value, unit))) {
      updateOption(i, { values: [...option.values, { value, unit, image: null }] });
    }
    setDrafts((d) => ({ ...d, [i]: { value: "", unit: d[i]?.unit ?? "" } }));
  };

  const skuBase = (form.slug || slugify(form.name) || "ITEM").toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24);
  const suggestSku = (values: { value: string; unit: string }[], taken: Set<string>) => {
    const part = values.map((v) => `${v.value}${v.unit}`.toUpperCase().replace(/[^A-Z0-9]+/g, "")).filter(Boolean).join("-");
    const base = `${skuBase}-${part}`.slice(0, 60);
    let sku = base;
    for (let n = 2; taken.has(sku); n++) sku = `${base}-${n}`;
    taken.add(sku);
    return sku;
  };

  /** Rebuild the variant list from the options, keeping every row that still exists. */
  const generate = () => {
    const current = form.variants;
    // A product that was sold in one form hands its row (and stock) to the first combination.
    const single = hasOptions && current.length === 1 && current[0].values.length === 0 ? current[0] : null;
    let next: VariantRow[];

    if (!hasOptions) {
      // Back to one form: keep the first row's SKU, price and stock.
      next = [{ ...(current[0] ?? blankVariant()), values: [] }];
    } else {
      const combos = combinations(form.options);
      const existing = new Map(current.filter((v) => v.values.length > 0).map((v) => [comboKey(v.values), v]));
      const template = current[0] ?? blankVariant();
      const taken = new Set(current.map((v) => v.sku.trim().toUpperCase()).filter(Boolean));

      next = combos.map((values, index) => {
        const kept = existing.get(comboKey(values)) ?? (index === 0 && single ? single : null);
        // A row carried over keeps its SKU; one that never had one (a new product's blank row) gets a suggestion.
        if (kept) return { ...kept, values, sku: kept.sku.trim() ? kept.sku : suggestSku(values, taken) };
        return {
          ...blankVariant(),
          values,
          sku: suggestSku(values, taken),
          price: template.price,
          cost_price: template.cost_price,
          weight: template.weight,
          min_order_qty: template.min_order_qty,
        };
      });
    }

    // Rows that did not make it into the new list (compared by combination; the old single row
    // carried over to the first combination is not "removed").
    const nextKeys = new Set(next.map((n) => comboKey(n.values)));
    const removed = hasOptions
      ? current.filter((v) => v !== single && (v.values.length === 0 || !nextKeys.has(comboKey(v.values))))
      : current.slice(1);
    setUndo(removed.length ? { variants: current, removed: removed.map((v) => v.values.map(valueLabel).join(" / ") || v.sku || "Unnamed") } : null);
    setForm((f) => ({ ...f, variants: next }));
  };

  const applyToAll = () => {
    setForm((f) => ({
      ...f,
      variants: f.variants.map((v) => ({
        ...v,
        ...(bulk.price !== "" ? { price: bulk.price } : {}),
        ...(bulk.discount_price !== "" ? { discount_price: bulk.discount_price } : {}),
        ...(bulk.cost_price !== "" ? { cost_price: bulk.cost_price } : {}),
        ...(bulk.stock !== "" ? { stock: bulk.stock } : {}),
      })),
    }));
  };

  return (
    <div className="space-y-5">
      {/* Options */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">Options</h3>
            <p className="text-xs text-slate-500">
              What the shopper chooses, e.g. Color and Size (up to {MAX_OPTIONS}). Leave empty for a product sold in one form.
            </p>
          </div>
          <Button
            variant="secondary"
            icon={Plus}
            disabled={form.options.length >= MAX_OPTIONS}
            onClick={() => setOptions([...form.options, { option_type_id: "", values: [] }])}
          >
            Add option
          </Button>
        </div>

        {form.options.map((option, i) => {
          const draft = drafts[i] ?? { value: "", unit: "" };
          return (
            <div key={i} className="rounded-xl ring-1 ring-slate-200 p-4 space-y-3">
              <div className="flex items-end gap-3">
                <Field label={`Option ${i + 1}`} required className="flex-1">
                  <Select value={option.option_type_id} onChange={(e) => updateOption(i, { option_type_id: e.target.value })}>
                    <option value="">Choose (Color, Size…)</option>
                    {optionTypes.map((t) => (
                      <option
                        key={t.id}
                        value={t.id}
                        disabled={form.options.some((o, j) => j !== i && o.option_type_id === String(t.id))}
                      >
                        {t.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <IconButton
                  label={`Remove option ${i + 1}`}
                  icon={X}
                  tone="danger"
                  onClick={() => setOptions(form.options.filter((_, j) => j !== i))}
                />
              </div>

              {option.values.length > 0 && (
                <ul className="flex flex-wrap gap-2" aria-label={`${typeName(option.option_type_id)} values`}>
                  {option.values.map((v, k) => (
                    <li key={`${norm(v.value, v.unit)}-${k}`} className="flex items-center gap-2 rounded-lg bg-slate-50 ring-1 ring-slate-200 pl-2 pr-1 py-1">
                      {i === 0 && (
                        <div className="w-12" title={`Picture for ${valueLabel(v)}`}>
                          <ImageUpload
                            value={v.image}
                            onChange={(img) =>
                              updateOption(0, { values: option.values.map((x, m) => (m === k ? { ...x, image: img } : x)) })
                            }
                            label=""
                          />
                        </div>
                      )}
                      <span className="text-sm font-medium text-slate-800">{valueLabel(v)}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${valueLabel(v)}`}
                        onClick={() => updateOption(i, { values: option.values.filter((_, m) => m !== k) })}
                        className="p-1 rounded hover:bg-slate-200 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap items-end gap-2">
                <Field label="Value" className="w-40">
                  <Input
                    value={draft.value}
                    maxLength={64}
                    placeholder={i === 0 ? "e.g. Red" : "e.g. 6"}
                    onChange={(e) => setDrafts((d) => ({ ...d, [i]: { ...draft, value: e.target.value } }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addValue(i);
                      }
                    }}
                  />
                </Field>
                <Field label="Unit" className="w-28">
                  <Input
                    value={draft.unit}
                    maxLength={16}
                    placeholder="mm, kg, GB"
                    onChange={(e) => setDrafts((d) => ({ ...d, [i]: { ...draft, unit: e.target.value } }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addValue(i);
                      }
                    }}
                  />
                </Field>
                <Button variant="secondary" icon={Plus} onClick={() => addValue(i)} disabled={!draft.value.trim()}>
                  Add value
                </Button>
              </div>
              {i === 0 && option.values.length > 0 && (
                <p className="text-[11px] text-slate-400">The picture next to a value is shown for all its variants (one per colour).</p>
              )}
            </div>
          );
        })}

        {(hasOptions || stale) && (
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 ring-1 ${
              stale ? "bg-amber-50 ring-amber-200" : "bg-slate-50 ring-slate-200"
            }`}
          >
            <p className={`text-sm ${stale ? "text-amber-900" : "text-slate-600"}`}>
              {stale
                ? "The options changed. Generate the variants to match them."
                : `${comboCount} ${comboCount === 1 ? "combination" : "combinations"}. Remove any you don't sell, or switch them off.`}
            </p>
            <Button variant={stale ? "primary" : "secondary"} onClick={generate} disabled={hasOptions && comboCount > 100}>
              Generate variants
            </Button>
            {hasOptions && comboCount > 100 && <p className="w-full text-xs text-rose-600">That is {comboCount} combinations; a product can have at most 100.</p>}
          </div>
        )}

        {undo && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sky-50 ring-1 ring-sky-200 px-4 py-2.5 text-xs text-sky-900">
            <span>
              Removed {undo.removed.length} {undo.removed.length === 1 ? "variant" : "variants"}: {undo.removed.join(", ")}.
              {editing ? " They are deleted when you save." : ""}
            </span>
            <button
              type="button"
              className="font-semibold underline cursor-pointer"
              onClick={() => {
                setForm((f) => ({ ...f, variants: undo.variants }));
                setUndo(null);
              }}
            >
              Undo
            </button>
          </div>
        )}
      </div>

      {editing && <p className="text-xs text-slate-500">Saving replaces the full set of variants. Removing a row deletes that variant.</p>}

      {/* Set the same price or stock on every variant at once. */}
      {hasOptions && form.variants.length > 1 && !stale && (
        <div className="rounded-xl bg-slate-50 ring-1 ring-slate-200 p-3 grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
          <Field label="Price for all">
            <MoneyInput value={bulk.price} onChange={(val) => setBulk((b) => ({ ...b, price: val }))} placeholder="—" />
          </Field>
          <Field label="Sale price for all">
            <MoneyInput value={bulk.discount_price} onChange={(val) => setBulk((b) => ({ ...b, discount_price: val }))} placeholder="—" />
          </Field>
          <Field label="Cost for all">
            <MoneyInput value={bulk.cost_price} onChange={(val) => setBulk((b) => ({ ...b, cost_price: val }))} placeholder="—" />
          </Field>
          <Field label="Stock for all">
            <Input type="number" min={0} value={bulk.stock} onChange={(e) => setBulk((b) => ({ ...b, stock: e.target.value }))} placeholder="—" />
          </Field>
          <Button variant="secondary" onClick={applyToAll} disabled={!bulk.price && !bulk.discount_price && !bulk.cost_price && !bulk.stock}>
            Apply to all
          </Button>
        </div>
      )}

      <div className="space-y-3">
        {form.variants.map((v, i) => (
          <div key={v.id ?? `new-${i}-${comboKey(v.values)}`} className="rounded-xl ring-1 ring-slate-200 p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-800">
                {v.values.length ? v.values.map(valueLabel).join(" / ") : "Price and stock"}
              </span>
              <span className="flex items-center gap-3">
                <Toggle checked={v.is_active} onChange={(val) => setVariant(i, { is_active: val })} label="On sale" />
                {form.variants.length > 1 && (
                  <IconButton
                    label="Remove variant"
                    icon={X}
                    tone="danger"
                    onClick={() => setForm((f) => ({ ...f, variants: f.variants.filter((_, j) => j !== i) }))}
                  />
                )}
              </span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Field label="SKU" required>
                <Input value={v.sku} onChange={(e) => setVariant(i, { sku: e.target.value.toUpperCase() })} maxLength={64} className="font-mono" />
              </Field>
              <Field label="Price" required>
                <MoneyInput value={v.price} onChange={(val) => setVariant(i, { price: val })} />
              </Field>
              <Field label="Sale price">
                <MoneyInput value={v.discount_price} onChange={(val) => setVariant(i, { discount_price: val })} placeholder="—" />
              </Field>
              <Field label="Cost price">
                <MoneyInput value={v.cost_price} onChange={(val) => setVariant(i, { cost_price: val })} placeholder="—" />
              </Field>
              <Field label="Stock">
                <Input type="number" min={0} value={v.stock} onChange={(e) => setVariant(i, { stock: e.target.value })} />
              </Field>
              <Field label="Low stock alert at">
                <Input type="number" min={0} value={v.low_stock_threshold} onChange={(e) => setVariant(i, { low_stock_threshold: e.target.value })} placeholder="Store default" />
              </Field>
              <Field label="Weight (g)">
                <Input type="number" min={0} value={v.weight} onChange={(e) => setVariant(i, { weight: e.target.value })} />
              </Field>
              <Field label="Min. order qty">
                <Input type="number" min={1} value={v.min_order_qty} onChange={(e) => setVariant(i, { min_order_qty: e.target.value })} />
              </Field>
              <Field label="Max. order qty">
                <Input type="number" min={1} value={v.max_order_qty} onChange={(e) => setVariant(i, { max_order_qty: e.target.value })} placeholder="No limit" />
              </Field>
            </div>
            {v.values.length > 0 && (
              <div className="flex items-center gap-3">
                <div className="w-20">
                  <ImageUpload value={v.image} onChange={(img) => setVariant(i, { image: img })} label="Own picture" />
                </div>
                <p className="text-[11px] text-slate-400">Optional. Without one, the colour&apos;s picture is shown.</p>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * The product's own delivery charge in each zone, for heavy or bulky items. A blank zone uses
 * its normal rate. The rest of the cart still pays the normal rate, and the two are added;
 * "free delivery above" waives only the normal part.
 */
function DeliveryCharges({
  zones,
  error,
  value,
  perPiece,
  onChange,
  onPerPieceChange,
}: {
  zones: ShippingZone[] | null;
  error: string | null;
  value: Record<number, string>;
  perPiece: boolean;
  onChange: (charges: Record<number, string>) => void;
  onPerPieceChange: (perPiece: boolean) => void;
}) {
  return (
    <div className="rounded-xl ring-1 ring-slate-200 p-4 space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">Delivery charge</h3>
        <p className="text-sm text-slate-500">
          Optional, for heavy or bulky items. Leave a zone blank to use its normal delivery charge. If the cart has other
          products too, they pay the normal charge and this is added on top. “Free delivery above” does not apply to it.
        </p>
      </div>
      {error ? (
        <p className="text-sm text-amber-700">Delivery zones could not be loaded ({error}). Saving keeps the current charges.</p>
      ) : !zones ? (
        <Spinner />
      ) : zones.length === 0 ? (
        <p className="text-sm text-slate-500">No delivery zones yet. Add them on the Shipping page first.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {zones.map((z) => (
              <Field key={z.id} label={z.is_active ? z.name : `${z.name} (off)`}>
                <MoneyInput
                  value={value[z.id] ?? ""}
                  onChange={(taka) => onChange({ ...value, [z.id]: taka })}
                  placeholder="Normal rate"
                />
              </Field>
            ))}
          </div>
          <Toggle
            checked={perPiece}
            onChange={onPerPieceChange}
            label="Charge for each piece"
            description={perPiece ? "2 pieces pay the charge twice." : "Charged once, however many pieces are bought."}
          />
        </>
      )}
    </div>
  );
}
