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
  createEvidenceFilePart,
  startDriverTrip,
  submitDriverCompletionRevision,
  submitDriverInterruption,
  uploadDriverEvidence,
} from '@/services/trip-execution-service';
import { ApiError } from '@/types/auth';
import {
  FUTURE_TRIP_START_ERROR_CODE,
  FUTURE_TRIP_START_MESSAGE,
  INTERRUPTION_CATEGORIES,
  MAX_EVIDENCE_FILE_SIZE_BYTES,
  canCompleteTrip,
  canReportInterruption,
  canStartTrip,
  canSubmitRevision,
  canUploadEvidence,
  defaultEvidenceTypeForTrip,
  formatFileSize,
  getBusinessDateKey,
  getStartTripEligibility,
  isStaleModalRequest,
  isTripScheduledForFutureDate,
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
  delete (globalThis as Record<string, unknown>).__mockExpoFileFactory;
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

test('validateEvidenceFile accepts JPEG/PNG/WebP under 15MB and rejects unsupported or oversized files', () => {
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

  const nearLimit = validateEvidenceFile({
    uri: 'file:///tmp/near15.jpg',
    fileName: 'near15.jpg',
    mimeType: 'image/jpeg',
    fileSizeBytes: 14.9 * 1024 * 1024,
  });
  assert.equal(nearLimit.valid, true);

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
  assert.match(oversized.error ?? '', /15 MB/);

  const empty = validateEvidenceFile({
    uri: 'file:///tmp/empty.jpg',
    fileName: 'empty.jpg',
    mimeType: 'image/jpeg',
    fileSizeBytes: 0,
  });
  assert.equal(empty.valid, false);

  assert.equal(formatFileSize(1536), '1.5 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.00 MB');
  assert.equal(formatFileSize(MAX_EVIDENCE_FILE_SIZE_BYTES), '15.00 MB');

  assert.equal(
    mapApiErrorMessage(new ApiError('Too big', 413, 'PAYLOAD_TOO_LARGE')).title,
    'File Too Large',
  );
});

test('createEvidenceFilePart and buildEvidenceFormData satisfy Expo SDK 58 convertFormDataAsync contract', async () => {
  const sampleBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02]);
  (globalThis as Record<string, unknown>).__mockExpoFileFactory = () => ({
    exists: true,
    size: sampleBytes.byteLength,
    bytes: async () => sampleBytes,
  });

  // Validate React Native FormData-style part storage (Node's FormData coerces plain objects to string).
  const OriginalFormData = globalThis.FormData;
  class RnStyleFormData {
    _parts: [string, unknown][] = [];
    append(key: string, value: unknown) {
      this._parts.push([key, value]);
    }
    get(key: string) {
      return this._parts.find(([k]) => k === key)?.[1] ?? null;
    }
    entries() {
      return this._parts[Symbol.iterator]();
    }
  }
  globalThis.FormData = RnStyleFormData as unknown as typeof FormData;
  try {
    const formData = buildEvidenceFormData({
      evidenceType: 'COMPLETION_ODOMETER_PHOTO',
      file: {
        uri: 'file:///cache/end.jpg',
        fileName: 'end.jpg',
        mimeType: 'image/jpg',
        fileSizeBytes: sampleBytes.byteLength,
      },
      odometerReading: 45320.5,
    });

    assert.equal(formData.get('evidenceType'), 'COMPLETION_ODOMETER_PHOTO');
    assert.equal(formData.get('odometerReading'), '45320.5');

    // Mirror apps/driver-mobile/node_modules/expo/src/winter/fetch/convertFormData.ts check.
    const entries = Array.from(formData.entries()) as [string, unknown][];
    assert.equal(entries.length, 3);
    const fileEntry = formData.get('file') as {
      uri?: string;
      name?: string;
      type?: string;
      bytes?: () => Promise<Uint8Array>;
    };
    assert.equal(fileEntry.uri, 'file:///cache/end.jpg');
    assert.equal(fileEntry.name, 'end.jpg');
    assert.equal(fileEntry.type, 'image/jpeg');
    assert.equal(typeof fileEntry.bytes, 'function');

    const resolvedBytes = await fileEntry.bytes!();
    assert.deepEqual(resolvedBytes, sampleBytes);
  } finally {
    globalThis.FormData = OriginalFormData;
  }

  // Direct createEvidenceFilePart rejects unsupported MIME types and oversized metadata.
  assert.throws(
    () =>
      createEvidenceFilePart({
        uri: 'file:///cache/doc.pdf',
        fileName: 'doc.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 100,
      }),
    (err: unknown) => err instanceof ApiError && err.status === 422,
  );
  assert.throws(
    () =>
      createEvidenceFilePart({
        uri: 'file:///cache/huge.jpg',
        fileName: 'huge.jpg',
        mimeType: 'image/jpeg',
        fileSizeBytes: MAX_EVIDENCE_FILE_SIZE_BYTES + 1,
      }),
    (err: unknown) => err instanceof ApiError && err.status === 413 && err.code === 'PAYLOAD_TOO_LARGE',
  );
});

test('uploadDriverEvidence handles JPEG/PNG/WebP, ~15MB, >15MB, missing files, token refresh, and retry', async () => {
  const OriginalFormData = globalThis.FormData;
  class RnStyleFormData {
    _parts: [string, unknown][] = [];
    append(key: string, value: unknown) {
      this._parts.push([key, value]);
    }
    get(key: string) {
      return this._parts.find(([k]) => k === key)?.[1] ?? null;
    }
    entries() {
      return this._parts[Symbol.iterator]();
    }
  }
  globalThis.FormData = RnStyleFormData as unknown as typeof FormData;

  try {
    // 1. Missing/inaccessible local file fails eagerly without hitting fetch
    let fetchCalled = false;
    globalThis.fetch = async () => {
      fetchCalled = true;
      return makeJsonResponse({ ok: true, data: {} }, 201);
    };
    (globalThis as Record<string, unknown>).__mockExpoFileFactory = () => ({
      exists: false,
      size: null,
      bytes: async () => new Uint8Array(),
    });
    await assert.rejects(
      () =>
        uploadDriverEvidence(VALID_TRIP_ID, {
          evidenceType: 'START_ODOMETER_PHOTO',
          file: {
            uri: 'file:///missing.jpg',
            fileName: 'missing.jpg',
            mimeType: 'image/jpeg',
          },
        }),
      (err: unknown) => err instanceof ApiError && err.code === 'FILE_NOT_ACCESSIBLE',
    );
    assert.equal(fetchCalled, false);

    // 2. Oversized local file (>15 MB) detected via native file size even when picker fileSize is null
    (globalThis as Record<string, unknown>).__mockExpoFileFactory = () => ({
      exists: true,
      size: MAX_EVIDENCE_FILE_SIZE_BYTES + 1,
      bytes: async () => new Uint8Array([1]),
    });
    await assert.rejects(
      () =>
        uploadDriverEvidence(VALID_TRIP_ID, {
          evidenceType: 'START_ODOMETER_PHOTO',
          file: {
            uri: 'file:///too-big.jpg',
            fileName: 'too-big.jpg',
            mimeType: 'image/jpeg',
            fileSizeBytes: null,
          },
        }),
      (err: unknown) => err instanceof ApiError && err.status === 413 && err.code === 'PAYLOAD_TOO_LARGE',
    );
    assert.equal(fetchCalled, false);

    // 3. JPEG, PNG, and WebP near 15 MB succeed with Bearer auth and no manual Content-Type header
    const observedHeaders: { auth: string | null; contentType: string | null; isFormData: boolean; mime: string | undefined }[] = [];
    (globalThis as Record<string, unknown>).__mockExpoFileFactory = () => ({
      exists: true,
      size: MAX_EVIDENCE_FILE_SIZE_BYTES - 1024,
      bytes: async () => new Uint8Array([1, 2, 3, 4]),
    });
    globalThis.fetch = async (_input, init) => {
      const headers = new Headers(init?.headers);
      const body = init?.body as unknown as RnStyleFormData;
      const filePart = body?.get?.('file') as { type?: string } | undefined;
      observedHeaders.push({
        auth: headers.get('Authorization'),
        contentType: headers.get('Content-Type'),
        isFormData: body instanceof FormData,
        mime: filePart?.type,
      });
      return makeJsonResponse(
        {
          ok: true,
          data: {
            id: `ev-${observedHeaders.length}`,
            tripId: VALID_TRIP_ID,
            evidenceType: 'START_ODOMETER_PHOTO',
            originalFileName: 'odo.img',
            mimeType: filePart?.type ?? 'image/jpeg',
            fileSizeBytes: MAX_EVIDENCE_FILE_SIZE_BYTES - 1024,
            odometerReading: 45200,
            uploadedAt: '2026-12-21T12:00:00.000Z',
          },
        },
        201,
      );
    };

    for (const sample of [
      { fileName: 'odo.jpg', mimeType: 'image/jpeg' },
      { fileName: 'odo.png', mimeType: 'image/png' },
      { fileName: 'odo.webp', mimeType: 'image/webp' },
    ]) {
      const res = await uploadDriverEvidence(VALID_TRIP_ID, {
        evidenceType: 'START_ODOMETER_PHOTO',
        file: {
          uri: `file:///cache/${sample.fileName}`,
          fileName: sample.fileName,
          mimeType: sample.mimeType,
          fileSizeBytes: MAX_EVIDENCE_FILE_SIZE_BYTES - 1024,
        },
        odometerReading: 45200,
      });
      assert.equal(res.mimeType, sample.mimeType);
    }

    assert.equal(observedHeaders.length, 3);
    for (const entry of observedHeaders) {
      assert.equal(entry.auth, 'Bearer mob_access_initial');
      assert.equal(entry.contentType, null);
      assert.equal(entry.isFormData, true);
    }

    // 4. Token refresh (ACCESS_TOKEN_EXPIRED) retries multipart FormData with refreshed token & readable bytes
    let attempt = 0;
    const authHeadersSeen: (string | null)[] = [];
    let bytesReadCount = 0;
    (globalThis as Record<string, unknown>).__mockExpoFileFactory = () => ({
      exists: true,
      size: 4,
      bytes: async () => {
        bytesReadCount += 1;
        return new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
      },
    });
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/mobile/auth/refresh')) {
        return makeJsonResponse({
          ok: true,
          data: {
            accessToken: 'mob_access_refreshed',
            accessTokenExpiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
            refreshToken: 'mob_refresh_rotated',
            refreshTokenExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          },
        });
      }
      attempt += 1;
      const headers = new Headers(init?.headers);
      authHeadersSeen.push(headers.get('Authorization'));
      assert.equal(headers.get('Content-Type'), null);
      const body = init?.body as unknown as RnStyleFormData;
      const part = body.get('file') as { bytes: () => Promise<Uint8Array> };
      const bytes = await part.bytes();
      assert.equal(bytes.byteLength, 4);

      if (attempt === 1) {
        return makeJsonResponse(
          { ok: false, error: 'Access token expired', code: 'ACCESS_TOKEN_EXPIRED' },
          401,
        );
      }
      return makeJsonResponse(
        {
          ok: true,
          data: {
            id: 'ev-after-refresh',
            tripId: VALID_TRIP_ID,
            evidenceType: 'START_ODOMETER_PHOTO',
            originalFileName: 'odo.jpg',
            mimeType: 'image/jpeg',
            fileSizeBytes: 4,
            odometerReading: 45200,
            uploadedAt: '2026-12-21T12:00:00.000Z',
          },
        },
        201,
      );
    };

    const refreshedEvidence = await uploadDriverEvidence(VALID_TRIP_ID, {
      evidenceType: 'START_ODOMETER_PHOTO',
      file: {
        uri: 'file:///cache/odo.jpg',
        fileName: 'odo.jpg',
        mimeType: 'image/jpeg',
        fileSizeBytes: 4,
      },
      odometerReading: 45200,
    });
    assert.equal(refreshedEvidence.id, 'ev-after-refresh');
    assert.deepEqual(authHeadersSeen, [
      'Bearer mob_access_initial',
      'Bearer mob_access_refreshed',
    ]);
    assert.equal(bytesReadCount, 2);

    // 5. Network failure followed by retry + trip start reusing evidence ID
    let uploads = 0;
    let starts = 0;
    let lastStartEvidenceId: string | null = null;
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith('/evidence')) {
        uploads += 1;
        if (uploads === 1) {
          throw new Error('Network request failed');
        }
        return makeJsonResponse(
          {
            ok: true,
            data: {
              id: 'ev-start-1',
              tripId: VALID_TRIP_ID,
              evidenceType: 'START_ODOMETER_PHOTO',
              originalFileName: 'start.jpg',
              mimeType: 'image/jpeg',
              fileSizeBytes: 4,
              odometerReading: 45200,
              uploadedAt: '2026-12-21T12:00:00.000Z',
            },
          },
          201,
        );
      }
      if (url.endsWith('/start')) {
        starts += 1;
        const payload = JSON.parse(String(init?.body)) as { evidenceId: string | null };
        lastStartEvidenceId = payload.evidenceId;
        if (starts === 1) {
          return makeJsonResponse({ ok: false, error: 'Temporary server error' }, 500);
        }
        return makeJsonResponse({
          ok: true,
          data: {
            alreadyStarted: false,
            trip: {
              id: VALID_TRIP_ID,
              status: 'IN_PROGRESS',
              startOdometer: 45200,
              actualStart: '2026-12-21T12:01:00.000Z',
            },
          },
        });
      }
      return makeJsonResponse({ ok: false, error: 'Unexpected URL' }, 404);
    };

    const photoUri = 'file:///cache/start.jpg';
    await assert.rejects(() =>
      uploadDriverEvidence(VALID_TRIP_ID, {
        evidenceType: 'START_ODOMETER_PHOTO',
        file: { uri: photoUri, fileName: 'start.jpg', mimeType: 'image/jpeg', fileSizeBytes: 4 },
        odometerReading: 45200,
      }),
    );
    const uploaded = await uploadDriverEvidence(VALID_TRIP_ID, {
      evidenceType: 'START_ODOMETER_PHOTO',
      file: { uri: photoUri, fileName: 'start.jpg', mimeType: 'image/jpeg', fileSizeBytes: 4 },
      odometerReading: 45200,
    });
    const cached = { id: uploaded.id, photoUri, odometerReading: 45200 };

    await assert.rejects(() =>
      startDriverTrip(VALID_TRIP_ID, { startOdometer: 45200, evidenceId: cached.id }),
    );
    assert.equal(shouldReuseUploadedEvidence(cached, photoUri, 45200), true);
    const started = await startDriverTrip(VALID_TRIP_ID, {
      startOdometer: 45200,
      evidenceId: cached.id,
    });
    assert.equal(started.trip.status, 'IN_PROGRESS');
    assert.equal(lastStartEvidenceId, 'ev-start-1');
    assert.equal(uploads, 2); // 1 failed + 1 succeeded; NOT re-uploaded when retrying startDriverTrip
  } finally {
    globalThis.FormData = OriginalFormData;
  }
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

test('getStartTripEligibility disables future-dated trips and allows today and overdue trips in EAT', async () => {
  const now = new Date('2026-12-21T11:00:00.000Z'); // 2026-12-21 14:00 EAT

  // Future-dated trip (tomorrow) -> shown, disabled, clear message
  const tomorrow = getStartTripEligibility(
    { status: 'SCHEDULED', scheduledStart: '2026-12-22T06:00:00.000Z' },
    now,
  );
  assert.equal(tomorrow.showAction, true);
  assert.equal(tomorrow.canStart, false);
  assert.equal(tomorrow.isFutureDate, true);
  assert.equal(tomorrow.disabledReason, FUTURE_TRIP_START_MESSAGE);

  // Today (later in the day EAT) -> enabled
  const today = getStartTripEligibility(
    { status: 'SCHEDULED', scheduledStart: '2026-12-21T20:30:00.000Z' },
    now,
  );
  assert.equal(today.showAction, true);
  assert.equal(today.canStart, true);
  assert.equal(today.isFutureDate, false);
  assert.equal(today.disabledReason, null);

  // Overdue (yesterday) -> enabled
  const overdue = getStartTripEligibility(
    { status: 'SCHEDULED', scheduledStart: '2026-12-20T06:00:00.000Z' },
    now,
  );
  assert.equal(overdue.showAction, true);
  assert.equal(overdue.canStart, true);
  assert.equal(overdue.isFutureDate, false);

  // Addis Ababa midnight, year-end, and leap-day boundaries (Intl.DateTimeFormat Africa/Addis_Ababa)
  assert.equal(getBusinessDateKey(new Date('2026-12-21T20:59:59.999Z')), '2026-12-21');
  assert.equal(getBusinessDateKey(new Date('2026-12-21T21:00:00.000Z')), '2026-12-22');
  assert.equal(getBusinessDateKey(new Date('2026-12-31T20:59:59.999Z')), '2026-12-31');
  assert.equal(getBusinessDateKey(new Date('2026-12-31T21:00:00.000Z')), '2027-01-01');
  assert.equal(getBusinessDateKey(new Date('2028-02-28T20:59:59.999Z')), '2028-02-28');
  assert.equal(getBusinessDateKey(new Date('2028-02-28T21:00:00.000Z')), '2028-02-29');

  const beforeMidnight = new Date('2026-12-21T20:59:59.999Z');
  const nextDayStart = '2026-12-21T21:00:00.000Z';
  assert.equal(isTripScheduledForFutureDate(nextDayStart, beforeMidnight), true);
  assert.equal(
    isTripScheduledForFutureDate(nextDayStart, new Date(nextDayStart)),
    false,
  );

  // Non-scheduled statuses hide Start action
  for (const status of ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const) {
    const res = getStartTripEligibility({ status, scheduledStart: nextDayStart }, now);
    assert.equal(res.showAction, false);
    assert.equal(res.canStart, false);
  }

  // Backend FUTURE_SCHEDULED_DATE rejection maps cleanly for stale mobile state
  globalThis.fetch = async () =>
    makeJsonResponse(
      {
        ok: false,
        error: FUTURE_TRIP_START_MESSAGE,
        code: FUTURE_TRIP_START_ERROR_CODE,
        details: {
          scheduledDate: '2026-12-22',
          currentDate: '2026-12-21',
          timeZone: 'Africa/Addis_Ababa',
        },
      },
      422,
    );

  let caught: unknown = null;
  try {
    await startDriverTrip(VALID_TRIP_ID, { startOdometer: 45200 });
  } catch (err) {
    caught = err;
  }
  assert.ok(caught instanceof ApiError);
  const mapped = mapApiErrorMessage(caught);
  assert.equal(mapped.title, 'Cannot Start Yet');
  assert.equal(mapped.message, FUTURE_TRIP_START_MESSAGE);
  assert.equal(mapped.isAuthError, false);
});
