import React from "react";
import { getAdminIncompleteOrdersAction } from "@/app/(admin)/actions/incomplete-orders";
import { getLocationOptionsAction } from "@/app/(admin)/actions/shipping";
import type { IncompleteOrder, IncompleteOrderStatus } from "@/types/admin-orders";
import { IncompleteOrdersManagement } from "./_components/IncompleteOrdersManagement";
import { guardAdminPage } from "@/app/(admin)/session";
import { AccessDenied } from "@/app/(admin)/components/AccessDenied";

const STATUSES: IncompleteOrderStatus[] = ["open", "contacted", "converted"];

/** Supports `?status=open|contacted|converted|all`; defaults to open. */
export default async function AdminIncompleteOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const access = await guardAdminPage("/admin/incomplete-orders");
  if (!access.allowed) return <AccessDenied needed={access.needed} fallback={access.fallback} />;

  const sp = await searchParams;
  const status: IncompleteOrderStatus | "" =
    sp.status === "all" ? "" : STATUSES.includes(sp.status as IncompleteOrderStatus) ? (sp.status as IncompleteOrderStatus) : "open";

  const [res, locations] = await Promise.all([
    getAdminIncompleteOrdersAction({ status: status || undefined, per_page: 20 }),
    getLocationOptionsAction(),
  ]);

  const districts = locations
    .filter((l) => l.type === "district")
    .map((l) => ({ id: l.id, name: l.name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <IncompleteOrdersManagement
      initial={
        res.success
          ? res.data
          : {
              data: [] as IncompleteOrder[],
              meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 },
            }
      }
      initialError={res.success ? null : res.error.message}
      initialStatus={status}
      districts={districts}
    />
  );
}
