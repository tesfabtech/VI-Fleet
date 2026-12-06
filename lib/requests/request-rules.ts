import type { TransportationRequestStatus, TripStatus } from "@prisma/client";

export const canDirectUpdateTransportationRequest = (
  status: TransportationRequestStatus,
  deletedAt?: Date | null,
  hasWorkflowInstance = false,
) => !deletedAt && status === "PENDING" && !hasWorkflowInstance;

export const canEditTransportationRequest = (
  status: TransportationRequestStatus,
  deletedAt?: Date | null,
  hasWorkflowInstance = false,
) =>
  !deletedAt &&
  (status === "CHANGES_REQUESTED" ||
    (status === "PENDING" && !hasWorkflowInstance));

export const canCancelTransportationRequest = (
  status: TransportationRequestStatus,
  tripStatus?: TripStatus | null,
  deletedAt?: Date | null,
) =>
  !deletedAt &&
  (status === "PENDING" ||
    status === "CHANGES_REQUESTED" ||
    status === "UNFULFILLABLE" ||
    (status === "APPROVED" && (!tripStatus || tripStatus === "SCHEDULED")));

export const canSoftDeleteTransportationRequest = (
  status: TransportationRequestStatus,
  tripStatus?: TripStatus | null,
  deletedAt?: Date | null,
) => {
  if (deletedAt) return false;
  if (
    status === "PENDING" ||
    status === "REJECTED" ||
    status === "CANCELLED" ||
    status === "UNFULFILLABLE"
  ) {
    return !tripStatus || tripStatus === "CANCELLED" || tripStatus === "COMPLETED";
  }
  if (status === "APPROVED") {
    return tripStatus === "CANCELLED" || tripStatus === "COMPLETED";
  }
  return false;
};

export const canHardDeleteTransportationRequest = (
  tripStatus?: TripStatus | null,
  deletedAt?: Date | null,
) => Boolean(deletedAt) && (!tripStatus || tripStatus === "CANCELLED");

export const canReviewTransportationRequest = (
  status: TransportationRequestStatus,
  deletedAt?: Date | null,
  hasWorkflowInstance = false,
) => !deletedAt && !hasWorkflowInstance && status === "PENDING";

export type TripTypeOption = "ROUND_TRIP" | "ONE_WAY";
export type PriorityOption = "STANDARD" | "URGENT";
export type VehiclePreferenceOption =
  | "ANY"
  | "SEDAN"
  | "SUV_4X4"
  | "MINIBUS"
  | "BUS"
  | "PICKUP_CARGO";

export type StructuredRequestMeta = {
  tripType: TripTypeOption;
  priority: PriorityOption;
  vehiclePreference: VehiclePreferenceOption;
  contactName: string;
  contactPhone: string;
  cargoDetails: string;
  extraRequirements: string;
  adminReviewNote?: string;
  transportFlagReason?: string;
  transportChangeReason?: string;
};

const META_PREFIX = "[VI-META]";
const cleanPipe = (val: string) => val.replace(/[|\n\r]/g, " ").trim();

export function encodeSpecialRequirements(meta: StructuredRequestMeta): string {
  const parts = [
    `TRIP_TYPE=${meta.tripType}`,
    `PRIORITY=${meta.priority}`,
    `VEHICLE_PREF=${meta.vehiclePreference}`,
    `CONTACT_NAME=${cleanPipe(meta.contactName)}`,
    `CONTACT_PHONE=${cleanPipe(meta.contactPhone)}`,
    `CARGO=${cleanPipe(meta.cargoDetails)}`,
  ];
  if (meta.adminReviewNote?.trim()) {
    parts.push(`ADMIN_NOTE=${cleanPipe(meta.adminReviewNote)}`);
  }
  if (meta.transportFlagReason?.trim()) {
    parts.push(`TRANSPORT_FLAG=${cleanPipe(meta.transportFlagReason)}`);
  }
  if (meta.transportChangeReason?.trim()) {
    parts.push(`TRANSPORT_CHANGE=${cleanPipe(meta.transportChangeReason)}`);
  }
  const header = parts.join("|");
  const body = meta.extraRequirements.trim();
  return body ? `${META_PREFIX}${header}\n${body}` : `${META_PREFIX}${header}`;
}

export function decodeSpecialRequirements(
  raw?: string | null,
): StructuredRequestMeta {
  if (!raw?.startsWith(META_PREFIX)) {
    return {
      tripType: "ROUND_TRIP",
      priority: "STANDARD",
      vehiclePreference: "ANY",
      contactName: "",
      contactPhone: "",
      cargoDetails: "",
      extraRequirements: raw?.trim() ?? "",
      adminReviewNote: "",
      transportFlagReason: "",
      transportChangeReason: "",
    };
  }

  const [firstLine, ...rest] = raw.slice(META_PREFIX.length).split("\n");
  const map = Object.fromEntries(
    firstLine.split("|").map((p) => {
      const i = p.indexOf("=");
      return i > 0 ? [p.slice(0, i).trim(), p.slice(i + 1).trim()] : ["", ""];
    }),
  );

  const vehicles: VehiclePreferenceOption[] = [
    "ANY",
    "SEDAN",
    "SUV_4X4",
    "MINIBUS",
    "BUS",
    "PICKUP_CARGO",
  ];

  return {
    tripType: map.TRIP_TYPE === "ONE_WAY" ? "ONE_WAY" : "ROUND_TRIP",
    priority: map.PRIORITY === "URGENT" ? "URGENT" : "STANDARD",
    vehiclePreference: vehicles.includes(map.VEHICLE_PREF as VehiclePreferenceOption)
      ? (map.VEHICLE_PREF as VehiclePreferenceOption)
      : "ANY",
    contactName: map.CONTACT_NAME ?? "",
    contactPhone: map.CONTACT_PHONE ?? "",
    cargoDetails: map.CARGO ?? "",
    extraRequirements: rest.join("\n").trim(),
    adminReviewNote: map.ADMIN_NOTE ?? "",
    transportFlagReason: map.TRANSPORT_FLAG ?? "",
    transportChangeReason: map.TRANSPORT_CHANGE ?? "",
  };
}
