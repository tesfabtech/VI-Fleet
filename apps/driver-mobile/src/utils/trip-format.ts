import type {
  TripRequesterSummary,
  TripStatus,
} from '@/types/driver';

const META_PREFIX = '[VI-META]';

export interface ParsedSpecialRequirements {
  tripType: 'ONE_WAY' | 'ROUND_TRIP';
  priority: 'URGENT' | 'STANDARD';
  vehiclePreference: string;
  contactName: string;
  contactPhone: string;
  cargoDetails: string;
  extraRequirements: string;
}

export function parseSpecialRequirements(
  raw?: string | null,
): ParsedSpecialRequirements {
  if (!raw || !raw.startsWith(META_PREFIX)) {
    return {
      tripType: 'ROUND_TRIP',
      priority: 'STANDARD',
      vehiclePreference: 'ANY',
      contactName: '',
      contactPhone: '',
      cargoDetails: '',
      extraRequirements: raw?.trim() ?? '',
    };
  }

  const [firstLine, ...rest] = raw.slice(META_PREFIX.length).split('\n');
  const map: Record<string, string> = {};
  for (const part of firstLine.split('|')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      map[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
    }
  }

  return {
    tripType: map.TRIP_TYPE === 'ONE_WAY' ? 'ONE_WAY' : 'ROUND_TRIP',
    priority: map.PRIORITY === 'URGENT' ? 'URGENT' : 'STANDARD',
    vehiclePreference: map.VEHICLE_PREF ?? 'ANY',
    contactName: map.CONTACT_NAME ?? '',
    contactPhone: map.CONTACT_PHONE ?? '',
    cargoDetails: map.CARGO ?? '',
    extraRequirements: rest.join('\n').trim(),
  };
}

export interface ActionableTripContact {
  label: string;
  name: string;
  phone: string | null;
  telUri: string | null;
}

/**
 * Cleans a phone number for use inside a `tel:` URI.
 * Returns null if missing, non-dialable, or fewer than 3 digits.
 */
export function sanitizePhoneForTelUri(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasLeadingPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 3) return null;

  return hasLeadingPlus ? `+${digits}` : digits;
}

export function buildTelUri(raw?: string | null): string | null {
  const sanitized = sanitizePhoneForTelUri(raw);
  if (!sanitized) return null;
  return `tel:${encodeURIComponent(sanitized)}`;
}

export function resolveTripContact(
  specialRequirements: string | null | undefined,
  requestedBy: TripRequesterSummary | null | undefined,
): { name: string; phone: string | null; isUrgent: boolean } {
  const meta = parseSpecialRequirements(specialRequirements);
  const fallbackName = [requestedBy?.firstName, requestedBy?.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();

  return {
    name: meta.contactName || fallbackName || 'Passenger Contact',
    phone: meta.contactPhone || requestedBy?.phone || null,
    isUrgent: meta.priority === 'URGENT',
  };
}

/**
 * Returns every distinct real contact available on the trip without fabricating
 * numbers. When the pickup contact and requester have different phone numbers,
 * both are returned separately so each is independently callable.
 */
export function resolveTripContacts(
  specialRequirements: string | null | undefined,
  requestedBy: TripRequesterSummary | null | undefined,
): ActionableTripContact[] {
  const meta = parseSpecialRequirements(specialRequirements);
  const requesterName = [requestedBy?.firstName, requestedBy?.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();
  const contacts: ActionableTripContact[] = [];
  const seenNormalized = new Set<string>();

  if (meta.contactName || meta.contactPhone) {
    const cleanPhone = meta.contactPhone.trim() || null;
    const normalized = sanitizePhoneForTelUri(cleanPhone);
    if (normalized) seenNormalized.add(normalized);
    contacts.push({
      label: 'Pickup Contact',
      name: meta.contactName || requesterName || 'Pickup Contact',
      phone: cleanPhone,
      telUri: buildTelUri(cleanPhone),
    });
  }

  const requesterPhone = requestedBy?.phone?.trim() || null;
  const requesterNormalized = sanitizePhoneForTelUri(requesterPhone);
  const hasDifferentPhone =
    Boolean(requesterNormalized) && !seenNormalized.has(requesterNormalized!);

  if (contacts.length === 0) {
    contacts.push({
      label: 'Contact',
      name: requesterName || 'Passenger Contact',
      phone: requesterPhone,
      telUri: buildTelUri(requesterPhone),
    });
  } else if (hasDifferentPhone) {
    contacts.push({
      label: 'Requested By',
      name: requesterName || 'Requester',
      phone: requesterPhone,
      telUri: buildTelUri(requesterPhone),
    });
  }

  return contacts;
}

export function formatTripReference(tripId: string): string {
  return `#${tripId.slice(0, 8).toUpperCase()}`;
}

export function formatTripStatusLabel(status: TripStatus | string): string {
  switch (status) {
    case 'IN_PROGRESS':
      return 'In Progress';
    case 'SCHEDULED':
      return 'Scheduled';
    case 'COMPLETED':
      return 'Completed';
    case 'CANCELLED':
      return 'Cancelled';
    default:
      return formatEnumLabel(status);
  }
}

export function formatEnumLabel(value: string | null | undefined): string {
  if (!value) return '—';
  return value
    .toLowerCase()
    .split('_')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

export function formatVehicleTitle(vehicle: {
  make?: string | null;
  model?: string | null;
}): string {
  const label = [vehicle.make, vehicle.model].filter(Boolean).join(' ').trim();
  return label || 'Assigned Vehicle';
}

export function formatDistanceKm(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `${value.toLocaleString('en-US', { maximumFractionDigits: 2 })} km`;
}

export function formatOdometerKm(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `${value.toLocaleString('en-US', { maximumFractionDigits: 2 })} km`;
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';

  try {
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function formatScheduleRange(
  startIso?: string | null,
  endIso?: string | null,
): string {
  const start = formatDateTime(startIso);
  if (!endIso) return start;
  const startDate = startIso ? new Date(startIso) : null;
  const endDate = new Date(endIso);
  if (
    startDate &&
    !Number.isNaN(startDate.getTime()) &&
    !Number.isNaN(endDate.getTime()) &&
    startDate.toDateString() === endDate.toDateString()
  ) {
    try {
      const endTime = endDate.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
      });
      return `${start} – ${endTime}`;
    } catch {
      return `${start} – ${formatDateTime(endIso)}`;
    }
  }
  return `${start} – ${formatDateTime(endIso)}`;
}

export function formatPersonName(
  person?: {
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
  } | null,
): string {
  if (!person) return 'System';
  const full = [person.firstName, person.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();
  return full || person.email || 'Unknown';
}

export function isValidUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}
