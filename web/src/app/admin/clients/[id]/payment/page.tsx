import { redirect } from "next/navigation";

/**
 * The old Payment page is gone. Everything it showed now lives in the
 * client's "Client records" section, so old links/bookmarks land there.
 */
export default async function LegacyClientPaymentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/admin/clients/${id}#client-records`);
}
