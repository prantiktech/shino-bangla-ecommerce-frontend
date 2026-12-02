"use client";

import React, { useRef, useState } from "react";
import { CheckCircle2, FileText, Loader2, Paperclip, X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ProductPicker, type PickedProduct } from "./ProductPicker";

const EMAIL = /^\S+@\S+\.\S+$/;
const BD_MOBILE = /^01[3-9]\d{8}$/;
const MAX_FILES = 5;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const FILE_EXTENSIONS = ["pdf", "doc", "docx", "jpg", "jpeg", "png", "webp"];
const FILE_ACCEPT =
  ".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png,image/webp";

const input =
  "w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50/60 text-sm placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-4 focus:ring-primary/10 aria-[invalid=true]:border-rose-400";
const textarea =
  "w-full px-3.5 py-3 rounded-xl border border-slate-200 bg-slate-50/60 text-sm placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-4 focus:ring-primary/10 aria-[invalid=true]:border-rose-400";

type FieldErrors = Record<string, string>;

const cleanPhone = (v: string) => v.trim().replace(/[\s-]/g, "").replace(/^\+?88(?=01)/, "");

/** Checked by extension: Word files often arrive with an empty or generic type. */
function fileProblem(f: File): string | null {
  const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
  if (!FILE_EXTENSIONS.includes(ext)) return `${f.name}: use a PDF, Word (DOC, DOCX) or image (JPG, PNG, WebP) file.`;
  if (f.size > MAX_FILE_BYTES) return `${f.name}: each file must be 10 MB or smaller.`;
  return null;
}

function Label({ htmlFor, children, optional }: { htmlFor: string; children: React.ReactNode; optional?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="text-sm font-semibold text-slate-800">
      {children}
      {optional ? <span className="text-slate-400 font-normal"> (optional)</span> : <span className="text-rose-500"> *</span>}
    </label>
  );
}

function FieldError({ message }: { message?: string }) {
  return message ? <p className="text-xs text-rose-600">{message}</p> : null;
}

function FilePicker({ id, files, onChange, error }: { id: string; files: File[]; onChange: (files: File[]) => void; error?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const add = (list: FileList | null) => {
    if (!list?.length) return;
    const incoming = Array.from(list);
    const good = incoming.filter((f) => !fileProblem(f));
    const bad = incoming.map(fileProblem).find(Boolean);
    const room = MAX_FILES - files.length;
    setProblem(bad ?? (good.length > room ? `You can attach at most ${MAX_FILES} files.` : null));
    onChange([...files, ...good].slice(0, MAX_FILES));
    if (ref.current) ref.current.value = "";
  };

  return (
    <div className="space-y-2">
      {files.length > 0 && (
        <ul className="space-y-1.5">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-lg bg-slate-50 ring-1 ring-slate-200 px-3 py-2 text-sm">
              <FileText className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="flex-1 min-w-0 truncate text-slate-700">{f.name}</span>
              <span className="text-xs text-slate-400 shrink-0">{(f.size / 1024 / 1024).toFixed(1)} MB</span>
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                onClick={() => onChange(files.filter((_, j) => j !== i))}
                className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
              >
                <X className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {files.length < MAX_FILES && (
        <button
          type="button"
          onClick={() => ref.current?.click()}
          className={`w-full flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 min-h-11 py-2 rounded-xl border-2 border-dashed text-sm font-medium text-slate-500 hover:border-brand-300 hover:text-primary hover:bg-brand-50/40 transition-colors ${
            error || problem ? "border-rose-300" : "border-slate-200"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <Paperclip className="w-4 h-4" />
            {files.length ? "Add another file" : "Choose files"}
          </span>
          <span className="text-xs text-slate-400 font-normal">PDF, Word or images · up to {MAX_FILES} files, 10 MB each</span>
        </button>
      )}
      <input id={id} ref={ref} type="file" accept={FILE_ACCEPT} multiple className="hidden" onChange={(e) => add(e.target.files)} />
      <FieldError message={problem ?? error} />
    </div>
  );
}

export function BusinessApplicationForm() {
  const { user } = useAuth();
  const [products, setProducts] = useState<PickedProduct[]>([]);
  const [form, setForm] = useState({
    contact_name: "",
    business_name: "",
    email: "",
    phone: "",
    interested_in: "",
    message: "",
    website: "",
  });
  const [attachments, setAttachments] = useState<File[]>([]);
  const [prefilled, setPrefilled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [done, setDone] = useState<string | null>(null);

  // Prefill the contact from the signed-in account once (adjusted during render).
  if (user && !prefilled) {
    setPrefilled(true);
    setForm((f) => ({ ...f, contact_name: f.contact_name || user.name, email: f.email || user.email || "", phone: f.phone || user.phone || "" }));
  }

  type Key = keyof typeof form;
  const set = (k: Key) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const value = e.target.value;
    setForm((f) => ({ ...f, [k]: value }));
    if (errors[k]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[k];
        return next;
      });
    }
  };

  const validate = (): FieldErrors => {
    const e: FieldErrors = {};
    if (!form.contact_name.trim()) e.contact_name = "Enter your name.";
    if (!BD_MOBILE.test(cleanPhone(form.phone))) e.phone = "Enter a valid mobile number (01XXXXXXXXX).";
    if (form.email.trim() && !EMAIL.test(form.email.trim())) e.email = "Enter a valid email address.";
    if (products.length === 0 && !form.interested_in.trim()) e.interested_in = "Pick at least one product or describe what you need.";
    return e;
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) {
      setError("Please fix the highlighted fields.");
      return;
    }

    const fd = new FormData();
    fd.append("contact_name", form.contact_name.trim());
    if (form.business_name.trim()) fd.append("business_name", form.business_name.trim());
    if (form.email.trim()) fd.append("email", form.email.trim());
    fd.append("phone", cleanPhone(form.phone));
    products.forEach((p) => fd.append("product_ids[]", String(p.id)));
    if (form.interested_in.trim()) fd.append("interested_in", form.interested_in.trim());
    if (form.message.trim()) fd.append("message", form.message.trim());
    attachments.forEach((f) => fd.append("attachments[]", f));
    // Spam trap: real visitors never fill it in.
    if (form.website) fd.append("website", form.website);

    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/business-applications", { method: "POST", body: fd });
      const body = (await res.json().catch(() => null)) as
        | { data?: { message?: string }; message?: string; errors?: Record<string, string[]> }
        | null;
      if (!res.ok) {
        // `attachments.0` style keys belong to the file picker.
        const fieldErrors: FieldErrors = {};
        for (const [k, msgs] of Object.entries(body?.errors ?? {})) {
          const key = k.split(".")[0];
          if (!fieldErrors[key] && msgs?.[0]) fieldErrors[key] = msgs[0];
        }
        setErrors(fieldErrors);
        setError(body?.message || "We could not send your request. Please try again.");
        return;
      }
      setDone(body?.data?.message || "Thank you. We have received your request and will be in touch.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("We could not reach the server. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="text-center py-12">
        <CheckCircle2 className="w-14 h-14 text-emerald-500 mx-auto" />
        <h2 className="mt-4 text-xl font-bold text-slate-900">Request received</h2>
        <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto">{done}</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      {error && (
        <p role="alert" className="rounded-xl bg-rose-50 ring-1 ring-rose-200 px-3.5 py-2.5 text-sm text-rose-700">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="q-name">Full name</Label>
          <input
            id="q-name"
            value={form.contact_name}
            onChange={set("contact_name")}
            placeholder="Your name"
            maxLength={255}
            autoComplete="name"
            aria-invalid={!!errors.contact_name}
            className={input}
          />
          <FieldError message={errors.contact_name} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="q-company" optional>
            Company
          </Label>
          <input
            id="q-company"
            value={form.business_name}
            onChange={set("business_name")}
            placeholder="Company / organization"
            maxLength={255}
            autoComplete="organization"
            aria-invalid={!!errors.business_name}
            className={input}
          />
          <FieldError message={errors.business_name} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="q-email" optional>
            Email
          </Label>
          <input
            id="q-email"
            type="email"
            value={form.email}
            onChange={set("email")}
            placeholder="name@company.com"
            maxLength={255}
            autoComplete="email"
            aria-invalid={!!errors.email}
            className={input}
          />
          <FieldError message={errors.email} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="q-phone">Phone</Label>
          <input
            id="q-phone"
            type="tel"
            inputMode="tel"
            value={form.phone}
            onChange={set("phone")}
            placeholder="01XXXXXXXXX"
            autoComplete="tel"
            aria-invalid={!!errors.phone}
            className={input}
          />
          <FieldError message={errors.phone} />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="q-products" className="text-sm font-semibold text-slate-800">
          Interested products
        </label>
        <p className="text-xs text-slate-500">Search our shop and pick the products you need, or describe them in the box below.</p>
        <ProductPicker
          id="q-products"
          picked={products}
          onChange={(next) => {
            setProducts(next);
            if (next.length && errors.interested_in) {
              setErrors((prev) => {
                const rest = { ...prev };
                delete rest.interested_in;
                return rest;
              });
            }
          }}
          error={errors.product_ids}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="q-details" optional>
          Other items or details
        </Label>
        <textarea
          id="q-details"
          value={form.interested_in}
          onChange={set("interested_in")}
          placeholder="Items not in the shop, quantities and any specification details"
          rows={3}
          maxLength={2000}
          aria-invalid={!!errors.interested_in}
          className={textarea}
        />
        <FieldError message={errors.interested_in} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="q-message" optional>
          Message
        </Label>
        <textarea
          id="q-message"
          value={form.message}
          onChange={set("message")}
          placeholder="Tell us about the project timeline, delivery location and special requirements"
          rows={4}
          maxLength={2000}
          aria-invalid={!!errors.message}
          className={textarea}
        />
        <FieldError message={errors.message} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="q-files" optional>
          Attachments
        </Label>
        <p className="text-xs text-slate-500">An item list, BOQ, drawing or photos.</p>
        <FilePicker id="q-files" files={attachments} onChange={setAttachments} error={errors.attachments} />
      </div>

      {/* Spam trap: hidden from people, filled in by bots. */}
      <div aria-hidden="true" className="absolute -left-[10000px] w-px h-px overflow-hidden">
        <label htmlFor="q-website">Website</label>
        <input id="q-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} />
      </div>

      <button
        type="submit"
        disabled={busy}
        className="inline-flex items-center justify-center gap-2 h-12 px-7 rounded-full bg-primary hover:bg-primary-hover text-white text-sm font-bold shadow-sm shadow-brand-500/20 disabled:opacity-60 transition-colors"
      >
        {busy && <Loader2 className="w-4 h-4 animate-spin" />}
        {busy ? "Sending your request…" : "Request quotation"}
      </button>
    </form>
  );
}
