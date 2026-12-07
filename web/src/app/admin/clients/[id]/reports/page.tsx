"use client";

import { use } from "react";
import ReportsLibraryView from "@/components/ReportsLibraryView";

/**
 * Admin-facing report library for one client: the same document cards the
 * staff workspace uses, scoped to this client with a way back.
 */
export default function AdminClientReportsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <ReportsLibraryView
      role="admin"
      fixedClientId={id}
      backHref={`/admin/clients/${id}`}
    />
  );
}
