import { redirect } from "next/navigation";

type PageProps = {
  searchParams: Promise<{
    q?: string;
    status?: string;
    trashed?: string;
  }>;
};

export default async function LegacyRecycleBinRedirectPage({
  searchParams,
}: PageProps) {
  const params = await searchParams;
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.status) qs.set("status", params.status);
  if (params.trashed === "1") qs.set("archived", "1");

  const suffix = qs.toString();
  redirect(`/department/requests/archive${suffix ? `?${suffix}` : ""}`);
}
