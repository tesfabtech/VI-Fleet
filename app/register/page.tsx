import { cookies } from "next/headers";
import {
  createDefaultResubmitPrefillDependencies,
  loadRejectedApplicationPrefill,
} from "@/lib/organization-application/registration-service";
import { RESUBMIT_COOKIE_NAME } from "@/lib/organization-application/resubmit-cookie";
import RegisterForm from "./register-form";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(RESUBMIT_COOKIE_NAME)?.value;

  let prefill = null;
  if (rawToken) {
    try {
      const deps = await createDefaultResubmitPrefillDependencies();
      prefill = await loadRejectedApplicationPrefill(rawToken, deps);
    } catch {
      prefill = null;
    }
  }

  return <RegisterForm prefill={prefill} />;
}
