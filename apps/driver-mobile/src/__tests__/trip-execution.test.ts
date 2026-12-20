import assert from 'node:assert/strict';
import test, { afterEach, beforeEach } from 'node:test';

import {
  clearActiveSessionTokens,
  hasActiveSession,
  registerSessionInvalidatedHandler,
  setActiveSessionTokens,
} from '@/services/api-client';
import {
  buildEvidenceFormData,
  completeDriverTrip,
  startDriverTrip,
  submitDriverCompletionRevision,
  submitDriverInterruption,
  uploadDriverEvidence,
} from '@/services/trip-execution-service';
import { ApiError } from '@/types/auth';
import {
  INTERRUPTION_CATEGORIES,
  MAX_EVIDENCE_FILE_SIZE_BYTES,
  canCompleteTrip,
  canReportInterruption,
  canStartTrip,
  canSubmitRevision,
  canUploadEvidence,
  defaultEvidenceTypeForTrip,
  formatFileSize,
  isStaleModalRequest,
  mapApiErrorMessage,
  shouldCloseModalOnAuthError,
  shouldResetModalForm,
  shouldReuseUploadedEvidence,
  validateCompleteTripForm,
  validateEvidenceFile,
  validateInterruptionForm,
  validateRevisionForm,
  validateStartTripForm,
} from '@/utils/trip-execution';

const VALID_TRIP_ID = '11111111-2222-4333-8444-555555555555';
const ORIGINAL_FETCH = globalThis.fetch;

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeTokens(overrides?: Partial<{
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}>) {
  return {
    accessToken: overrides?.accessToken ?? 'mob_access_initial',
    accessTokenExpiresAt:
      overrides?.accessTokenExpiresAt ??
      new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    refreshToken: overrides?.refreshToken ?? 'mob_refresh_initial',
    refreshTokenExpiresAt:
      overrides?.refreshTokenExpiresAt ??
      new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  };
}

beforeEach(async () => {
  process.env.EXPO_PUBLIC_API_BASE_URL = 'https://vifleet.test';
  registerSessionInvalidatedHandler(null);
  await setActiveSessionTokens(makeTokens());
});

afterEach(async () => {
  globalThis.fetch = ORIGINAL_FETCH;
  registerSessionInvalidatedHandler(null);
  await clearActiveSessionTokens();
});

// ============================================================
// 1. ELIGIBILITY HELPERS
// ============================================================

test('trip action eligibility helpers match backend lifecycle states', () => {
  assert.equal(canStartTrip('SCHEDULED'), true);
  assert.equal(canStartTrip('IN_PROGRESS'), false);
  assert.equal(canStartTrip('COMPLETED'), false);
  assert.equal(canStartTrip('CANCELLED'), false);

  assert.equal(canReportInterruption('IN_PROGRESS'), true);
  assert.equal(canReportInterruption('SCHEDULED'), false);
  assert.equal(canReportInterruption('COMPLETED'), false);

  assert.equal(canCompleteTrip('IN_PROGRESS'), true);
  assert.equal(canCompleteTrip('SCHEDULED'), false);
  assert.equal(canCompleteTrip('COMPLETED'), false);

  assert.equal(
    canSubmitRevision({
      completionReport: {
        id: 'rep-1',
        outcome: 'SUCCESSFUL',
        description: null,
        submittedEndOdometer: 100,
        odometerUnavailableReason: null,
        reviewStatus: 'NEEDS_CLARIFICATION',
        reviewNotes: 'Please clarify',
        submittedAt: new Date().toISOString(),
        resubmittedAt: null,
        revisions: [],
      },
    }),
    true,
  );
  assert.equal(
    canSubmitRevision({
      completionReport: {
        id: 'rep-1',
        outcome: 'SUCCESSFUL',
        description: null,
        submittedEndOdometer: 100,
        odometerUnavailableReason: null,
        reviewStatus: 'PENDING_REVIEW',
        reviewNotes: null,
        submittedAt: new Date().toISOString(),
        resubmittedAt: null,
        revisions: [],
      },
    }),
    false,
  );
  assert.equal(canSubmitRevision({ completionReport: null }), false);

  assert.equal(
    canUploadEvidence({ status: 'SCHEDULED', completionReport: null }),
    true,
  );
  assert.equal(
    canUploadEvidence({ status: 'IN_PROGRESS', completionReport: null }),
    true,
  );
  assert.equal(
    canUploadEvidence({
      status: 'COMPLETED',
      completionReport: {
        id: 'rep-1',
        outcome: 'SUCCESSFUL',
        description: null,
        submittedEndOdometer: 100,
        odometerUnavailableReason: null,
        reviewStatus: 'NEEDS_CLARIFICATION',
        reviewNotes: null,
        submittedAt: new Date().toISOString(),
        resubmittedAt: null,
        revisions: [],
      },
    }),
    true,
  );
  assert.equal(
    canUploadEvidence({ status: 'CANCELLED', completionReport: null }),
    false,
  );

  assert.equal(defaultEvidenceTypeForTrip('SCHEDULED'), 'START_ODOMETER_PHOTO');
  assert.equal(
    defaultEvidenceTypeForTrip('IN_PROGRESS'),
    'COMPLETION_ODOMETER_PHOTO',
  );
  assert.equal(defaultEvidenceTypeForTrip('COMPLETED'), 'OTHER');
});

// ============================================================
// 2. START TRIP VALIDATION
// ============================================================

test('validateStartTripForm enforces required reading, rollback check, and warning', () => {
  const missing = validateStartTripForm({
    startOdometerRaw: '   ',
    vehicleCurrentOdometer: 12000,
  });
  assert.equal(missing.valid, false);
  assert.ok(missing.fieldErrors.startOdometer);

  const rollback = validateStartTripForm({
    startOdometerRaw: '11999',
    vehicleCurrentOdometer: 12000,
  });
  assert.equal(rollback.valid, false);
  assert.match(rollback.fieldErrors.startOdometer ?? '', /12,000/);

  const valid = validateStartTripForm({
    startOdometerRaw: '12,010.5',
    notes: 'Departing on schedule',
    vehicleCurrentOdometer: 12000,
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.startOdometer, 12010.5);
  assert.equal(valid.notes, 'Departing on schedule');
  assert.equal(valid.warning, null);

  const largeJump = validateStartTripForm({
    startOdometerRaw: '14000',
    vehicleCurrentOdometer: 12000,
  });
  assert.equal(largeJump.valid, true);
  assert.ok(largeJump.warning?.includes('2,000 km'));

  const longNotes = validateStartTripForm({
    startOdometerRaw: '12000',
    notes: 'a'.repeat(201),
    vehicleCurrentOdometer: 12000,
  });
  assert.equal(longNotes.valid, false);
  assert.ok(longNotes.fieldErrors.notes);
});

// ============================================================
// 3. INTERRUPTION VALIDATION
// ============================================================

test('validateInterruptionForm supports all 7 backend categories and validates description', () => {
  assert.equal(INTERRUPTION_CATEGORIES.length, 7);

  const badCategory = validateInterruptionForm({
    category: 'UNKNOWN_CATEGORY',
    description: 'Road is flooded near Bole.',
  });
  assert.equal(badCategory.valid, false);
  assert.ok(badCategory.fieldErrors.category);

  const shortDesc = validateInterruptionForm({
    category: 'VEHICLE_BREAKDOWN',
    description: 'Flat',
  });
  assert.equal(shortDesc.valid, false);
  assert.ok(shortDesc.fieldErrors.description);

  for (const item of INTERRUPTION_CATEGORIES) {
    const res = validateInterruptionForm({
      category: item.value,
      description: 'Detailed report of active trip interruption.',
    });
    assert.equal(res.valid, true);
    assert.equal(res.payload?.category, item.value);
  }
});

// ============================================================
// 4. EVIDENCE VALIDATION & FORMDATA
// ============================================================

test('validateEvidenceFile accepts JPEG/PNG/WebP under 5MB and rejects unsupported or oversized files', () => {
  const jpeg = validateEvidenceFile({
    uri: 'file:///tmp/odo.jpg',
    fileName: 'odo.jpg',
    mimeType: 'image/jpg',
    fileSizeBytes: 120_000,
  });
  assert.equal(jpeg.valid, true);
  assert.equal(jpeg.normalizedMimeType, 'image/jpeg');

  const png = validateEvidenceFile({
    uri: 'file:///tmp/odo.png',
    fileName: 'odo.png',
    mimeType: '',
    fileSizeBytes: 500_000,
  });
  assert.equal(png.valid, true);
  assert.equal(png.normalizedMimeType, 'image/png');

  const webp = validateEvidenceFile({
    uri: 'file:///tmp/odo.webp',
    fileName: 'odo.webp',
    mimeType: 'image/webp',
    fileSizeBytes: MAX_EVIDENCE_FILE_SIZE_BYTES,
  });
  assert.equal(webp.valid, true);

  const pdf = validateEvidenceFile({
    uri: 'file:///tmp/doc.pdf',
    fileName: 'doc.pdf',
    mimeType: 'application/pdf',
    fileSizeBytes: 1000,
  });
  assert.equal(pdf.valid, false);
  assert.match(pdf.error ?? '', /JPEG, PNG, and WebP/);

  const video = validateEvidenceFile({
    uri: 'file:///tmp/clip.mp4',
    fileName: 'clip.mp4',
    mimeType: 'video/mp4',
    fileSizeBytes: 1000,
  });
  assert.equal(video.valid, false);

  const oversized = validateEvidenceFile({
    uri: 'file:///tmp/huge.jpg',
    fileName: 'huge.jpg',
    mimeType: 'image/jpeg',
    fileSizeBytes: MAX_EVIDENCE_FILE_SIZE_BYTES + 1,
  });
  assert.equal(oversized.valid, false);
  assert.match(oversized.error ?? '', /5 MB/);

  const empty = validateEvidenceFile({
    uri: 'file:///tmp/empty.jpg',
    fileName: 'empty.jpg',
    mimeType: 'image/jpeg',
    fileSizeBytes: 0,
  });
  assert.equal(empty.valid, false);

  assert.equal(formatFileSize(1536), '1.5 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.00 MB');
});

test('buildEvidenceFormData appends expected backend keys', () => {
  const formData = buildEvidenceFormData({
    evidenceType: 'COMPLETION_ODOMETER_PHOTO',
    file: {
      uri: 'file:///tmp/end.jpg',
      fileName: 'end.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 1024,
    },
    odometerReading: 45320.5,
  });

  assert.equal(formData.get('evidenceType'), 'COMPLETION_ODOMETER_PHOTO');
  assert.equal(formData.get('odometerReading'), '45320.5');
  assert.ok(formData.get('file'));
});

// ============================================================
// 5. COMPLETION & REVISION VALIDATION
// ============================================================

test('validateCompleteTripForm validates outcomes, odometer rollback, unavailable reason, and distance preview', () => {
  const issueNoDesc = validateCompleteTripForm({
    outcome: 'COMPLETED_WITH_ISSUES',
    endOdometerRaw: '10120',
    odometerUnavailable: false,
    odometerUnavailableReason: '',
    description: 'ok',
    startOdometer: 10000,
  });
  assert.equal(issueNoDesc.valid, false);
  assert.ok(issueNoDesc.fieldErrors.description);

  const rollback = validateCompleteTripForm({
    outcome: 'SUCCESSFUL',
    endOdometerRaw: '9950',
    odometerUnavailable: false,
    odometerUnavailableReason: '',
    description: '',
    startOdometer: 10000,
  });
  assert.equal(rollback.valid, false);
  assert.ok(rollback.fieldErrors.endOdometer);

  const shortUnavailable = validateCompleteTripForm({
    outcome: 'SUCCESSFUL',
    endOdometerRaw: '',
    odometerUnavailable: true,
    odometerUnavailableReason: 'broken',
    description: '',
    startOdometer: 10000,
  });
  assert.equal(shortUnavailable.valid, false);
  assert.ok(shortUnavailable.fieldErrors.odometerUnavailableReason);

  const validUnavailable = validateCompleteTripForm({
    outcome: 'NOT_COMPLETED',
    endOdometerRaw: '',
    odometerUnavailable: true,
    odometerUnavailableReason: 'Dashboard cluster fuse blew during trip',
    description: 'Trip halted safely after electrical fault.',
    startOdometer: 10000,
  });
  assert.equal(validUnavailable.valid, true);
  assert.equal(validUnavailable.payload?.endOdometer, null);
  assert.equal(
    validUnavailable.payload?.odometerUnavailableReason,
    'Dashboard cluster fuse blew during trip',
  );

  const validDistance = validateCompleteTripForm({
    outcome: 'SUCCESSFUL',
    endOdometerRaw: '11800',
    odometerUnavailable: false,
    odometerUnavailableReason: '',
    description: '',
    startOdometer: 10000,
  });
  assert.equal(validDistance.valid, true);
  assert.equal(validDistance.estimatedDistanceKm, 1800);
  assert.ok(validDistance.warning?.includes('1,500'));
});

test('validateRevisionForm always requires clarification description', () => {
  const missingDesc = validateRevisionForm({
    outcome: 'SUCCESSFUL',
    endOdometerRaw: '10080',
    odometerUnavailable: false,
    odometerUnavailableReason: '',
    description: '  ',
    startOdometer: 10000,
  });
  assert.equal(missingDesc.valid, false);
  assert.ok(missingDesc.fieldErrors.description);

  const valid = validateRevisionForm({
    outcome: 'SUCCESSFUL',
    endOdometerRaw: '10080',
    odometerUnavailable: false,
    odometerUnavailableReason: '',
    description: 'Corrected ending odometer after re-checking dashboard photo.',
    startOdometer: 10000,
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.payload?.endOdometer, 10080);
});

// ============================================================
// 6. SERVICE REQUESTS, FORMDATA HEADERS, AND AUTH HANDLING
// ============================================================

test('startDriverTrip sends authenticated POST to /start and validates trip id', async () => {
  await assert.rejects(
    () => startDriverTrip('not-a-uuid', { startOdometer: 100 }),
    (err: unknown) => err instanceof ApiError && err.status === 422,
  );

  let capturedUrl = '';
  let capturedInit: RequestInit | undefined;
  globalThis.fetch = async (input, init) => {
    capturedUrl = String(input);
    capturedInit = init;
    return makeJsonResponse(
      {
        ok: true,
        data: {
          alreadyStarted: false,
          trip: {
            id: VALID_TRIP_ID,
            status: 'IN_PROGRESS',
            startOdometer: 45200,
            actualStart: '2026-12-20T12:00:00.000Z',
          },
        },
      },
      201,
    );
  };

  const result = await startDriverTrip(VALID_TRIP_ID, {
    startOdometer: 45200,
    notes: 'Departing now',
  });

  assert.equal(result.alreadyStarted, false);
  assert.equal(result.trip.status, 'IN_PROGRESS');
  assert.equal(
    capturedUrl,
    `https://vifleet.test/api/v1/driver/trips/${VALID_TRIP_ID}/start`,
  );
  assert.equal(capturedInit?.method, 'POST');
  const headers = new Headers(capturedInit?.headers);
  assert.equal(headers.get('Authorization'), 'Bearer mob_access_initial');
  assert.equal(headers.get('Content-Type'), 'application/json');
  assert.deepEqual(JSON.parse(String(capturedInit?.body)), {
    startOdometer: 45200,
    notes: 'Departing now',
  });
});

test('uploadDriverEvidence sends FormData without forcing application/json content-type', async () => {
  let capturedUrl = '';
  let capturedHeaders: Headers | null = null;
  let capturedBody: unknown = null;

  globalThis.fetch = async (input, init) => {
    capturedUrl = String(input);
    capturedHeaders = new Headers(init?.headers);
    capturedBody = init?.body;
    return makeJsonResponse(
      {
        ok: true,
        data: {
          id: 'ev-1',
          tripId: VALID_TRIP_ID,
          evidenceType: 'START_ODOMETER_PHOTO',
          originalFileName: 'odo.jpg',
          mimeType: 'image/jpeg',
          fileSizeBytes: 24576,
          odometerReading: 45200,
          uploadedAt: '2026-12-20T12:00:00.000Z',
        },
      },
      201,
    );
  };

  const res = await uploadDriverEvidence(VALID_TRIP_ID, {
    evidenceType: 'START_ODOMETER_PHOTO',
    file: {
      uri: 'file:///tmp/odo.jpg',
      fileName: 'odo.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 24576,
    },
    odometerReading: 45200,
  });

  assert.equal(res.id, 'ev-1');
  assert.equal(
    capturedUrl,
    `https://vifleet.test/api/v1/driver/trips/${VALID_TRIP_ID}/evidence`,
  );
  assert.ok(capturedBody instanceof FormData);
  assert.equal(capturedHeaders!.get('Authorization'), 'Bearer mob_access_initial');
  assert.equal(capturedHeaders!.get('Content-Type'), null);
});

test('interruption, completion, and revision services hit exact endpoints', async () => {
  const calls: Array<{ url: string; method?: string }> = [];

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, method: init?.method });

    if (url.endsWith('/interruptions')) {
      return makeJsonResponse(
        {
          ok: true,
          data: {
            id: 'int-1',
            tripId: VALID_TRIP_ID,
            category: 'ROAD_BLOCKED',
            description: 'Bridge closed due to maintenance.',
            status: 'PENDING_REVIEW',
            reportedAt: '2026-12-20T12:10:00.000Z',
          },
        },
        201,
      );
    }

    if (url.endsWith('/complete')) {
      return makeJsonResponse(
        {
          ok: true,
          data: {
            alreadyCompleted: false,
            trip: {
              id: VALID_TRIP_ID,
              status: 'COMPLETED',
              endOdometer: 45320,
              distanceKm: 120,
              actualEnd: '2026-12-20T14:00:00.000Z',
            },
            completionReport: {
              id: 'rep-1',
              outcome: 'SUCCESSFUL',
              reviewStatus: 'PENDING_REVIEW',
              submittedEndOdometer: 45320,
              odometerUnavailableReason: null,
              description: null,
              submittedAt: '2026-12-20T14:00:00.000Z',
            },
          },
        },
        201,
      );
    }

    if (url.endsWith('/completion-report/revisions')) {
      return makeJsonResponse(
        {
          ok: true,
          data: {
            completionReport: {
              id: 'rep-1',
              outcome: 'SUCCESSFUL',
              reviewStatus: 'PENDING_REVIEW',
              submittedEndOdometer: 45325,
              odometerUnavailableReason: null,
              description: 'Adjusted reading',
              resubmittedAt: '2026-12-20T15:00:00.000Z',
            },
            revision: {
              id: 'rev-1',
              revisionNumber: 1,
              outcome: 'SUCCESSFUL',
              description: 'Adjusted reading',
              submittedEndOdometer: 45325,
              odometerUnavailableReason: null,
              submittedAt: '2026-12-20T15:00:00.000Z',
            },
          },
        },
        201,
      );
    }

    return makeJsonResponse({ ok: false, error: 'Not found', code: 'NOT_FOUND' }, 404);
  };

  await submitDriverInterruption(VALID_TRIP_ID, {
    category: 'ROAD_BLOCKED',
    description: 'Bridge closed due to maintenance.',
  });
  await completeDriverTrip(VALID_TRIP_ID, {
    outcome: 'SUCCESSFUL',
    endOdometer: 45320,
  });
  await submitDriverCompletionRevision(VALID_TRIP_ID, {
    outcome: 'SUCCESSFUL',
    endOdometer: 45325,
    description: 'Adjusted reading',
  });

  assert.deepEqual(calls, [
    {
      url: `https://vifleet.test/api/v1/driver/trips/${VALID_TRIP_ID}/interruptions`,
      method: 'POST',
    },
    {
      url: `https://vifleet.test/api/v1/driver/trips/${VALID_TRIP_ID}/complete`,
      method: 'POST',
    },
    {
      url: `https://vifleet.test/api/v1/driver/trips/${VALID_TRIP_ID}/completion-report/revisions`,
      method: 'POST',
    },
  ]);
});

test('trip execution propagates unrecoverable 401 and triggers session invalidation', async () => {
  let invalidatedReason: string | null = null;
  registerSessionInvalidatedHandler((reason) => {
    invalidatedReason = reason;
  });

  globalThis.fetch = async () =>
    makeJsonResponse(
      {
        ok: false,
        error: 'Session has been revoked.',
        code: 'SESSION_REVOKED',
      },
      401,
    );

  await assert.rejects(
    () => startDriverTrip(VALID_TRIP_ID, { startOdometer: 45200 }),
    (err: unknown) =>
      err instanceof ApiError &&
      err.status === 401 &&
      err.code === 'SESSION_REVOKED',
  );

  assert.equal(invalidatedReason, 'Session has been revoked.');
});

test('trip execution refreshes access token once on ACCESS_TOKEN_EXPIRED', async () => {
  let startAttempts = 0;
  let refreshAttempts = 0;

  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith('/api/v1/mobile/auth/refresh')) {
      refreshAttempts += 1;
      return makeJsonResponse({
        ok: true,
        data: {
          ...makeTokens({
            accessToken: 'mob_access_rotated',
            refreshToken: 'mob_refresh_rotated',
          }),
          tokenType: 'Bearer',
          session: { id: 's1', deviceName: null, platform: null, appVersion: null, expiresAt: '', lastRefreshedAt: null },
          user: { id: 'u1', name: 'Driver', email: 'd@test.com', role: 'DRIVER' },
          organization: { id: 'o1', name: 'Org' },
          driver: {
            id: 'd1',
            userId: 'u1',
            organizationId: 'o1',
            firstName: 'Test',
            lastName: 'Driver',
            phone: null,
            licenseNumber: 'LIC-1',
            status: 'ACTIVE',
            preferredVehicleId: null,
          },
        },
      });
    }

    startAttempts += 1;
    const authHeader = new Headers(init?.headers).get('Authorization');
    if (authHeader === 'Bearer mob_access_initial') {
      return makeJsonResponse(
        { ok: false, error: 'Token expired', code: 'ACCESS_TOKEN_EXPIRED' },
        401,
      );
    }

    assert.equal(authHeader, 'Bearer mob_access_rotated');
    return makeJsonResponse(
      {
        ok: true,
        data: {
          alreadyStarted: false,
          trip: {
            id: VALID_TRIP_ID,
            status: 'IN_PROGRESS',
            startOdometer: 45200,
            actualStart: '2026-12-20T12:00:00.000Z',
          },
        },
      },
      201,
    );
  };

  const result = await startDriverTrip(VALID_TRIP_ID, { startOdometer: 45200 });
  assert.equal(result.trip.status, 'IN_PROGRESS');
  assert.equal(refreshAttempts, 1);
  assert.equal(startAttempts, 2);
});

test('mapApiErrorMessage returns safe user-facing messages', () => {
  assert.equal(
    mapApiErrorMessage(new ApiError('Forbidden', 403, 'FORBIDDEN')).title,
    'Not Authorized',
  );
  assert.equal(
    mapApiErrorMessage(new ApiError('Revoked', 401, 'SESSION_REVOKED')).isAuthError,
    true,
  );
  assert.equal(
    mapApiErrorMessage(new ApiError('Conflict', 409, 'CONFLICT')).title,
    'Action Conflict',
  );
  const serverErr = mapApiErrorMessage(new ApiError('Secret SQL stack', 500));
  assert.equal(serverErr.title, 'Server Unavailable');
  assert.ok(!serverErr.message.includes('SQL'));

  const netErr = mapApiErrorMessage(new TypeError('Network request failed'));
  assert.equal(netErr.title, 'Connection Error');

  const abortErr = new Error('The operation was aborted.');
  abortErr.name = 'AbortError';
  assert.equal(mapApiErrorMessage(abortErr).title, 'Connection Error');

  // Non-network message containing "abort" must not be misclassified as connection error.
  const domainErr = mapApiErrorMessage(
    new Error('Trip was aborted by dispatcher'),
  );
  assert.equal(domainErr.title, 'Request Failed');
  assert.equal(domainErr.message, 'Trip was aborted by dispatcher');
});

// ============================================================
// 7. REVIEW FIXES: STABILITY, STALE RESPONSES, RETRY, 401 & DECIMALS
// ============================================================

test('shouldResetModalForm only resets on open transition or tripId change', () => {
  // Initial open: false -> true
  assert.equal(
    shouldResetModalForm({
      prevVisible: false,
      prevTripId: null,
      visible: true,
      tripId: 'trip-a',
    }),
    true,
  );
  // Background refresh while open on same trip: must NOT reset
  assert.equal(
    shouldResetModalForm({
      prevVisible: true,
      prevTripId: 'trip-a',
      visible: true,
      tripId: 'trip-a',
    }),
    false,
  );
  // Trip switched while open: MUST reset
  assert.equal(
    shouldResetModalForm({
      prevVisible: true,
      prevTripId: 'trip-a',
      visible: true,
      tripId: 'trip-b',
    }),
    true,
  );
  // Hidden modal: never resets
  assert.equal(
    shouldResetModalForm({
      prevVisible: true,
      prevTripId: 'trip-a',
      visible: false,
      tripId: 'trip-b',
    }),
    false,
  );
  // Reopening same trip after closing: MUST reset
  assert.equal(
    shouldResetModalForm({
      prevVisible: false,
      prevTripId: 'trip-a',
      visible: true,
      tripId: 'trip-a',
    }),
    true,
  );
});

test('isStaleModalRequest rejects unmounted, trip-changed, or reopened responses', () => {
  assert.equal(
    isStaleModalRequest({
      mounted: true,
      activeTripId: 'trip-a',
      activeOpenSeq: 2,
      requestTripId: 'trip-a',
      requestOpenSeq: 2,
    }),
    false,
  );
  assert.equal(
    isStaleModalRequest({
      mounted: false,
      activeTripId: 'trip-a',
      activeOpenSeq: 2,
      requestTripId: 'trip-a',
      requestOpenSeq: 2,
    }),
    true,
  );
  assert.equal(
    isStaleModalRequest({
      mounted: true,
      activeTripId: 'trip-b',
      activeOpenSeq: 2,
      requestTripId: 'trip-a',
      requestOpenSeq: 2,
    }),
    true,
  );
  assert.equal(
    isStaleModalRequest({
      mounted: true,
      activeTripId: 'trip-a',
      activeOpenSeq: 3,
      requestTripId: 'trip-a',
      requestOpenSeq: 2,
    }),
    true,
  );
});

test('shouldReuseUploadedEvidence only reuses when photo URI and odometer match', () => {
  const cached = {
    id: 'ev-123',
    photoUri: 'file:///tmp/odo1.jpg',
    odometerReading: 45200,
  };

  assert.equal(
    shouldReuseUploadedEvidence(cached, 'file:///tmp/odo1.jpg', 45200),
    true,
  );
  assert.equal(
    shouldReuseUploadedEvidence(cached, 'file:///tmp/odo2.jpg', 45200),
    false,
  );
  assert.equal(
    shouldReuseUploadedEvidence(cached, 'file:///tmp/odo1.jpg', 45250),
    false,
  );
  assert.equal(
    shouldReuseUploadedEvidence(cached, 'file:///tmp/odo1.jpg', null),
    false,
  );
  assert.equal(
    shouldReuseUploadedEvidence(cached, null, 45200),
    false,
  );
  assert.equal(
    shouldReuseUploadedEvidence(null, 'file:///tmp/odo1.jpg', 45200),
    false,
  );
});

test('401 modal close decision follows actual api-client session invalidation', async () => {
  // 1. Ordinary 401 UNAUTHORIZED does NOT invalidate session -> modal stays open
  globalThis.fetch = async () =>
    makeJsonResponse(
      { ok: false, error: 'Authentication required', code: 'UNAUTHORIZED' },
      401,
    );

  let caughtOrdinary: unknown = null;
  try {
    await startDriverTrip(VALID_TRIP_ID, { startOdometer: 45200 });
  } catch (err) {
    caughtOrdinary = err;
  }
  assert.equal(hasActiveSession(), true);
  assert.equal(
    shouldCloseModalOnAuthError(caughtOrdinary, hasActiveSession()),
    false,
  );

  // 2. Normal 403 FORBIDDEN keeps session active -> modal stays open
  assert.equal(
    shouldCloseModalOnAuthError(
      new ApiError('Not assigned', 403, 'FORBIDDEN'),
      hasActiveSession(),
    ),
    false,
  );

  // 3. Unrecoverable 401 SESSION_REVOKED invalidates session -> modal closes
  globalThis.fetch = async () =>
    makeJsonResponse(
      { ok: false, error: 'Session revoked', code: 'SESSION_REVOKED' },
      401,
    );

  let caughtRevoked: unknown = null;
  try {
    await startDriverTrip(VALID_TRIP_ID, { startOdometer: 45200 });
  } catch (err) {
    caughtRevoked = err;
  }
  assert.equal(hasActiveSession(), false);
  assert.equal(
    shouldCloseModalOnAuthError(caughtRevoked, hasActiveSession()),
    true,
  );
});

test('evidence and revision responses accept Prisma Decimal string values', async () => {
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith('/evidence')) {
      return makeJsonResponse(
        {
          ok: true,
          data: {
            id: 'ev-dec',
            tripId: VALID_TRIP_ID,
            evidenceType: 'START_ODOMETER_PHOTO',
            originalFileName: 'odo.jpg',
            mimeType: 'image/jpeg',
            fileSizeBytes: 12345,
            odometerReading: '45200.50',
            uploadedAt: '2026-12-20T12:00:00.000Z',
          },
        },
        201,
      );
    }
    return makeJsonResponse(
      {
        ok: true,
        data: {
          completionReport: {
            id: 'rep-1',
            outcome: 'SUCCESSFUL',
            reviewStatus: 'PENDING_REVIEW',
            submittedEndOdometer: '45325.25',
            odometerUnavailableReason: null,
            description: 'Adjusted reading',
            resubmittedAt: '2026-12-20T15:00:00.000Z',
          },
          revision: {
            id: 'rev-1',
            revisionNumber: 1,
            outcome: 'SUCCESSFUL',
            description: 'Adjusted reading',
            submittedEndOdometer: '45325.25',
            odometerUnavailableReason: null,
            submittedAt: '2026-12-20T15:00:00.000Z',
          },
        },
      },
      201,
    );
  };

  const evidence = await uploadDriverEvidence(VALID_TRIP_ID, {
    evidenceType: 'START_ODOMETER_PHOTO',
    file: {
      uri: 'file:///tmp/odo.jpg',
      fileName: 'odo.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 12345,
    },
    odometerReading: 45200.5,
  });
  assert.equal(evidence.odometerReading, '45200.50');

  const revision = await submitDriverCompletionRevision(VALID_TRIP_ID, {
    outcome: 'SUCCESSFUL',
    endOdometer: 45325.25,
    description: 'Adjusted reading',
  });
  assert.equal(revision.completionReport.submittedEndOdometer, '45325.25');
  assert.equal(revision.revision.submittedEndOdometer, '45325.25');
});
