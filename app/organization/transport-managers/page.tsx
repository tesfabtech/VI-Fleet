import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getAuthorizationContext, PERMISSIONS } from "@/lib/rbac";
import { SoftDeleteModalButton } from "@/components/archive/soft-delete-button";
import { softDeleteUserAction } from "../assignments/actions";
import {
  createTransportManager,
  resendTransportManagerInvitation,
} from "./actions";

const ROLE_LABELS: Record<string, string> = {
  TRANSPORT_MANAGER: "Transport Manager",
  VICE_TRANSPORT_MANAGER: "Vice Transport Manager",
};

type PageProps = {
  searchParams: Promise<{
    message?: string;
    error?: string;
    detail?: string;
  }>;
};

const messages: Record<string, string> = {
  "invitation-sent":
    "The account was created and the invitation email was sent.",
  "invitation-created-email-failed":
    "The pending account was created, but the invitation email could not be delivered. Use Resend invitation below.",
  "user-archived": "Transport Manager moved to the centralized Archive.",
};

const errors: Record<string, string> = {
  invalid: "Check the required fields and try again.",
  "email-used": "That email address is already associated with an account.",
  "organization-inactive":
    "Your organization is inactive. Account creation is unavailable.",
  "invitation-unavailable":
    "This account is no longer eligible for an initial setup invitation.",
  "creation-failed":
    "The account could not be created or the invitation email could not be delivered. Please try again.",
  "archive-blocked": "This account could not be moved to the Archive.",
  unauthorized: "You do not have permission to archive this account.",
  "user-not-found": "That account could not be found.",
};

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
const labelClass = "mb-1.5 block text-sm font-medium text-slate-700";

export default async function TransportManagersPage({
  searchParams,
}: PageProps) {
  const session = await auth();

  if (!session?.user?.id) {
    redirect("/login");
  }

  const authContext = await getAuthorizationContext();
  if (
    !authContext ||
    !authContext.organizationId ||
    authContext.isSystemAdministrator ||
    !authContext.hasPermission(PERMISSIONS.ORG_USERS_MANAGE)
  ) {
    notFound();
  }

  const canInvite = authContext.hasPermission(PERMISSIONS.ORG_ROLES_ASSIGN);
  const organizationId = authContext.organizationId;

  const params = await searchParams;

  const users = await prisma.user.findMany({
    where: {
      organizationId,
      role: {
        in: ["TRANSPORT_MANAGER", "VICE_TRANSPORT_MANAGER"],
      },
      deletedAt: null,
    },
    select: {
      id: true,
      firstName: true,
      middleName: true,
      lastName: true,
      email: true,
      pendingEmail: true,
      phone: true,
      role: true,
      status: true,
      passwordHash: true,
      createdAt: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  return (
    <div className="space-y-8">
      <section>
        <Link
          href="/organization"
          className="text-sm font-medium text-blue-700 hover:underline"
        >
          ← Back to overview
        </Link>

        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
          Transport Managers
        </h1>

        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
          Create Transport Manager accounts for your organization and send
          secure account-setup invitations.
        </p>
      </section>

      {params.message && messages[params.message] && (
        <p
          role="status"
          className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800"
        >
          {messages[params.message]}
        </p>
      )}

      {params.error && (errors[params.error] || params.detail) && (
        <p
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          {params.error === "archive-blocked" && params.detail
            ? params.detail
            : errors[params.error]}
        </p>
      )}

      {canInvite ? (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">
            Create an account
          </h2>

          <p className="mt-1 text-sm text-slate-600">
            The new user will receive an invitation link valid for 48 hours.
          </p>

          <form action={createTransportManager} className="mt-6 space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="firstName" className={labelClass}>
                  Your name
                </label>
                <input
                  id="firstName"
                  name="firstName"
                  required
                  maxLength={150}
                  autoComplete="given-name"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="middleName" className={labelClass}>
                  Father&apos;s name
                </label>
                <input
                  id="middleName"
                  name="middleName"
                  required
                  maxLength={150}
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="lastName" className={labelClass}>
                  Grandfather&apos;s name
                </label>
                <input
                  id="lastName"
                  name="lastName"
                  required
                  maxLength={150}
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="email" className={labelClass}>
                  Email address
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  maxLength={255}
                  autoComplete="email"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="phone" className={labelClass}>
                  Phone number (optional)
                </label>
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  maxLength={30}
                  autoComplete="tel"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor="role" className={labelClass}>
                  Role
                </label>
                <select
                  id="role"
                  name="role"
                  required
                  defaultValue="TRANSPORT_MANAGER"
                  className={`${inputClass} bg-white`}
                >
                  <option value="TRANSPORT_MANAGER">Transport Manager</option>
                  <option value="VICE_TRANSPORT_MANAGER">
                    Vice Transport Manager
                  </option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
            >
              Create account and send invitation
            </button>
          </form>
        </section>
      ) : (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          You can view Transport Manager accounts, but inviting new members requires both User Management and Role Assignment permissions.
        </p>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Existing accounts
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {users.length} account{users.length === 1 ? "" : "s"} in your
            organization
          </p>
        </div>

        {users.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">
            No Transport Manager accounts have been created yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-3 font-medium">Name</th>
                  <th className="px-6 py-3 font-medium">Email</th>
                  <th className="px-6 py-3 font-medium">Role</th>
                  <th className="px-6 py-3 font-medium">Status</th>
                  <th className="px-6 py-3 font-medium">Created</th>
                  <th className="px-6 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((user) => {
                  const canResend =
                    canInvite &&
                    user.status === "INACTIVE" &&
                    !user.passwordHash;

                  return (
                    <tr key={user.id}>
                      <td className="whitespace-nowrap px-6 py-4 font-medium text-slate-900">
                        {[user.firstName, user.middleName, user.lastName]
                          .filter(Boolean)
                          .join(" ") || "—"}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                        {user.email || user.pendingEmail || "—"}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                        {ROLE_LABELS[user.role] ?? user.role}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4">
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                          {user.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                        {user.createdAt.toLocaleDateString()}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {canResend ? (
                            <form action={resendTransportManagerInvitation}>
                              <input type="hidden" name="userId" value={user.id} />
                              <button
                                type="submit"
                                className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                              >
                                Resend invitation
                              </button>
                            </form>
                          ) : null}

                          <SoftDeleteModalButton
                            action={softDeleteUserAction}
                            entityId={user.id}
                            entityFieldName="userId"
                            entityLabel="Transport Manager"
                            entityName={
                              [user.firstName, user.middleName, user.lastName]
                                .filter(Boolean)
                                .join(" ") ||
                              user.email ||
                              user.pendingEmail ||
                              "User"
                            }
                            returnTo="/organization/transport-managers"
                            buttonLabel="Archive"
                            disabled={user.id === session.user.id}
                            disabledTitle="You cannot archive your own active session account."
                            warningText="Archiving revokes unused invitation tokens, disables active assignments, and moves this Transport Manager into the centralized Archive while preserving trip and approval history."
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}