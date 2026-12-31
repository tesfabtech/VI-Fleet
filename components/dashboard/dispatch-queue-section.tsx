"use client";

import Link from "next/link";
import { TransportCannotFulfilButton } from "@/app/organization/requests/review-actions";

type TransportationRequest = {
  id: string;
  purpose: string;
  origin: string;
  destination: string;
  requestedStart: string;
  requestedEnd: string;
  passengerCount: number;
  specialRequirements: string | null;
  departmentId: string;
  department: { name: string };
  requestedBy: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
  };
  trip: { id: string; status: string } | null;
  canDispatch?: boolean;
};

type DispatchQueueSectionProps = {
  requests: TransportationRequest[];
};

function formatAddisDateTime(dateString: string): string {
  const date = new Date(dateString);
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Addis_Ababa",
  });
}

function decodeSpecialRequirements(json: string | null): {
  priority?: string;
  vehiclePreference?: string;
  tripType?: string;
  contactName?: string;
  contactPhone?: string;
} {
  if (!json) return {};
  try {
    return JSON.parse(json);
  } catch {
    return {};
  }
}

export function DispatchQueueSection({ requests }: DispatchQueueSectionProps) {
  if (requests.length === 0) {
    return (
      <div
        className="rounded-xl border shadow-sm transition-colors"
        style={{
          borderColor: "var(--vi-border)",
          backgroundColor: "var(--vi-card-bg)",
        }}
      >
        <div className="border-b px-6 py-4 transition-colors" style={{ borderColor: "var(--vi-border)" }}>
          <h2 className="text-sm font-semibold" style={{ color: "var(--vi-text-primary)" }}>
            Ready for dispatch
          </h2>
        </div>
        <div className="px-6 py-12 text-center">
          <div
            className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full transition-colors"
            style={{ backgroundColor: "var(--vi-blue-soft)" }}
          >
            <svg
              className="h-6 w-6"
              style={{ color: "var(--vi-text-muted)" }}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
          </div>
          <p className="text-sm font-medium" style={{ color: "var(--vi-text-primary)" }}>
            No requests waiting
          </p>
          <p className="mt-1 text-xs" style={{ color: "var(--vi-text-secondary)" }}>
            Approved requests will appear here
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="rounded-xl border shadow-sm transition-colors"
      style={{
        borderColor: "var(--vi-border)",
        backgroundColor: "var(--vi-card-bg)",
      }}
    >
      <div className="border-b px-6 py-4 transition-colors" style={{ borderColor: "var(--vi-border)" }}>
        <h2 className="text-sm font-semibold" style={{ color: "var(--vi-text-primary)" }}>
          Ready for dispatch
        </h2>
        <p className="mt-0.5 text-xs" style={{ color: "var(--vi-text-secondary)" }}>
          {requests.length} {requests.length === 1 ? "request" : "requests"} pending assignment
        </p>
      </div>

      <div className="p-4 space-y-3">
        {requests.map((req) => {
          const specialReqs = decodeSpecialRequirements(req.specialRequirements);
          const canDispatch = req.canDispatch ?? false;
          const isUrgent = specialReqs.priority === "URGENT";

          return (
            <div
              key={req.id}
              className="rounded-lg border p-4 transition-all hover:shadow-md"
              style={{
                borderColor: "var(--vi-border)",
                backgroundColor: "var(--vi-card-elevated)",
              }}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset transition-colors"
                      style={{
                        color: "var(--vi-text-secondary)",
                        borderColor: "var(--vi-border)",
                      }}
                    >
                      {req.department.name}
                    </span>
                    {isUrgent && (
                      <span
                        className="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold"
                        style={{
                          backgroundColor: "var(--vi-critical-bg)",
                          color: "var(--vi-critical-dark)",
                        }}
                      >
                        URGENT
                      </span>
                    )}
                  </div>

                  <h3 className="text-sm font-medium" style={{ color: "var(--vi-text-primary)" }}>
                    {req.purpose}
                  </h3>

                  <div className="flex flex-col gap-1.5 text-xs" style={{ color: "var(--vi-text-secondary)" }}>
                    <div className="flex items-center gap-1.5">
                      <svg className="h-3.5 w-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                      <span>{req.origin}</span>
                      <span style={{ opacity: 0.6 }}>→</span>
                      <span>{req.destination}</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <svg className="h-3.5 w-3.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      <span>
                        {formatAddisDateTime(req.requestedStart)} – {formatAddisDateTime(req.requestedEnd)}
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <span>{req.passengerCount} passengers</span>
                      {specialReqs.vehiclePreference && (
                        <span style={{ opacity: 0.7 }}>
                          {specialReqs.vehiclePreference.replace("_", " ")}
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-xs" style={{ color: "var(--vi-text-muted)" }}>
                    {req.requestedBy.firstName} {req.requestedBy.lastName}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {canDispatch ? (
                    <>
                      <Link
                        href={`/transport/trips/schedule/${req.id}`}
                        className="inline-flex items-center rounded-lg px-4 py-2 text-xs font-semibold text-white transition-all hover:shadow-md"
                        style={{ backgroundColor: "var(--vi-blue)" }}
                      >
                        Schedule trip
                      </Link>
                      <TransportCannotFulfilButton requestId={req.id} />
                    </>
                  ) : (
                    <span
                      className="inline-flex items-center rounded-lg border px-4 py-2 text-xs font-medium transition-colors"
                      style={{
                        borderColor: "var(--vi-border)",
                        backgroundColor: "var(--vi-blue-soft)",
                        color: "var(--vi-text-secondary)",
                      }}
                    >
                      Restricted
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
