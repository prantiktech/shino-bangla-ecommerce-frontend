import type { Metadata } from "next";
import { Breadcrumb } from "@/components/common/Breadcrumb";
import { BusinessApplicationForm } from "./BusinessApplicationForm";

export const metadata: Metadata = {
  title: "B2B Request – Quotation",
  description: "Request a quotation for bulk orders, project purchases and wholesale supply. Tell us what you need and our team will get back to you.",
};

const WHAT_TO_INCLUDE = [
  "Product names or item links",
  "Required quantity and delivery area",
  "Budget range or target pricing",
  "Preferred brand or alternative brands",
];

export default function B2BRequestPage() {
  return (
    <>
      <Breadcrumb items={[{ label: "B2B Request" }]} />
      <div className="max-w-6xl mx-auto px-4 md:px-8 py-8 md:py-12 space-y-6">
        <header className="rounded-3xl bg-[#11315c] text-white px-6 py-8 sm:px-10 sm:py-10">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/70">B2B Request</p>
          <h1 className="mt-3 text-3xl md:text-4xl font-extrabold tracking-tight">Quotation Request</h1>
          <p className="mt-3 text-sm md:text-base text-white/85">Quotation form layout for bulk order workflows and project purchases.</p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-6 items-start">
          <div className="bg-white rounded-3xl ring-1 ring-slate-200/70 shadow-card p-5 sm:p-7">
            <BusinessApplicationForm />
          </div>

          <aside className="space-y-5 lg:sticky lg:top-24">
            <div className="bg-white rounded-3xl ring-1 ring-slate-200/70 shadow-card p-5 sm:p-7">
              <h2 className="text-xl font-extrabold text-[#11315c]">What to include</h2>
              <ul className="mt-4 space-y-2.5">
                {WHAT_TO_INCLUDE.map((item) => (
                  <li key={item} className="rounded-full bg-slate-50 ring-1 ring-slate-100 px-4 py-3 text-sm text-slate-500">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-3xl bg-[#11315c] text-white p-5 sm:p-7">
              <h2 className="text-xl font-extrabold">Bulk buying support</h2>
              <p className="mt-3 text-sm leading-relaxed text-white/85">
                This form is designed for project procurement, wholesale requests and quotation processing.
              </p>
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}
