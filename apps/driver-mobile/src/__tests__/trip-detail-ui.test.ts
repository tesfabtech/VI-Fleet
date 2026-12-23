import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getInitialTripDetailSections,
  getTripDetailSectionVisibility,
  toggleTripDetailSection,
} from '@/utils/trip-detail-sections';
import {
  buildTelUri,
  resolveTripContacts,
  sanitizePhoneForTelUri,
} from '@/utils/trip-format';

test('trip detail section visibility hides empty sections and shows populated ones', () => {
  const scheduledEmpty = getTripDetailSectionVisibility(
    {
      status: 'SCHEDULED',
      statusHistory: [],
      interruptionReports: [],
      evidence: [],
      completionReport: null,
    },
    false,
  );
  assert.deepEqual(scheduledEmpty, {
    info: true,
    tracking: false,
    events: false,
    evidence: false,
    completion: false,
    revisions: false,
  });

  const populated = getTripDetailSectionVisibility(
    {
      status: 'COMPLETED',
      statusHistory: [
        {
          id: 'h1',
          previousStatus: 'SCHEDULED',
          newStatus: 'IN_PROGRESS',
          reason: null,
          createdAt: '2026-12-22T08:00:00.000Z',
          changedBy: null,
        },
      ],
      interruptionReports: [],
      evidence: [
        {
          id: 'e1',
          evidenceType: 'START_ODOMETER_PHOTO',
          mimeType: 'image/jpeg',
          odometerReading: 12000,
          uploadedAt: '2026-12-22T08:00:00.000Z',
          uploadedBy: null,
        },
      ],
      completionReport: {
        id: 'cr1',
        outcome: 'SUCCESSFUL',
        description: 'Done',
        submittedEndOdometer: 12100,
        odometerUnavailableReason: null,
        reviewStatus: 'PENDING_REVIEW',
        reviewNotes: null,
        submittedAt: '2026-12-22T10:00:00.000Z',
        resubmittedAt: null,
        revisions: [
          {
            id: 'r1',
            revisionNumber: 1,
            outcome: 'SUCCESSFUL',
            description: 'Corrected',
            submittedEndOdometer: 12105,
            odometerUnavailableReason: null,
            submittedAt: '2026-12-22T11:00:00.000Z',
          },
        ],
      },
    },
    false,
  );
  assert.deepEqual(populated, {
    info: true,
    tracking: false,
    events: true,
    evidence: true,
    completion: true,
    revisions: true,
  });
});

test('trip detail initial expansion state and immutable toggle behave predictably', () => {
  const scheduled = getInitialTripDetailSections(
    { status: 'SCHEDULED', completionReport: null },
    false,
  );
  assert.equal(scheduled.info, true);
  assert.equal(scheduled.tracking, false);
  assert.equal(scheduled.events, false);
  assert.equal(scheduled.evidence, false);
  assert.equal(scheduled.completion, false);
  assert.equal(scheduled.revisions, false);

  const active = getInitialTripDetailSections(
    { status: 'IN_PROGRESS', completionReport: null },
    true,
  );
  assert.equal(active.info, true);
  assert.equal(active.tracking, true);

  const needsClarification = getInitialTripDetailSections(
    {
      status: 'COMPLETED',
      completionReport: {
        id: 'cr1',
        outcome: 'COMPLETED_WITH_ISSUES',
        description: null,
        submittedEndOdometer: null,
        odometerUnavailableReason: null,
        reviewStatus: 'NEEDS_CLARIFICATION',
        reviewNotes: 'Fix reading',
        submittedAt: '2026-12-22T10:00:00.000Z',
        resubmittedAt: null,
        revisions: [],
      },
    },
    false,
  );
  assert.equal(needsClarification.completion, true);
  assert.equal(needsClarification.revisions, false);

  const toggled = toggleTripDetailSection(scheduled, 'evidence');
  assert.equal(scheduled.evidence, false); // original untouched
  assert.equal(toggled.evidence, true);
  assert.equal(toggled.info, true);
});

test('sanitizePhoneForTelUri and buildTelUri validate and encode phone numbers safely', () => {
  assert.equal(sanitizePhoneForTelUri('+251 911-234-567'), '+251911234567');
  assert.equal(buildTelUri('+251 911-234-567'), 'tel:%2B251911234567');
  assert.equal(buildTelUri('0911 234 567'), 'tel:0911234567');
  assert.equal(buildTelUri('(011) 555-0199'), 'tel:0115550199');

  // Unavailable or non-dialable inputs return null
  assert.equal(buildTelUri(null), null);
  assert.equal(buildTelUri(undefined), null);
  assert.equal(buildTelUri(''), null);
  assert.equal(buildTelUri('   '), null);
  assert.equal(buildTelUri('N/A'), null);
  assert.equal(buildTelUri('—'), null);
  assert.equal(buildTelUri('12'), null);
});

test('resolveTripContacts returns distinct actionable contacts and hides invalid call targets', () => {
  // Single requester contact with phone
  const single = resolveTripContacts(null, {
    firstName: 'Abebe',
    lastName: 'Kebede',
    phone: '+251 911 111 111',
  });
  assert.equal(single.length, 1);
  assert.equal(single[0]?.name, 'Abebe Kebede');
  assert.equal(single[0]?.telUri, 'tel:%2B251911111111');

  // Distinct pickup contact and requester phone -> both independently callable
  const distinct = resolveTripContacts(
    '[VI-META]CONTACT_NAME=Sara Ali|CONTACT_PHONE=+251 922 222 222\nNotes',
    {
      firstName: 'Abebe',
      lastName: 'Kebede',
      phone: '+251 911 111 111',
    },
  );
  assert.equal(distinct.length, 2);
  assert.equal(distinct[0]?.label, 'Pickup Contact');
  assert.equal(distinct[0]?.telUri, 'tel:%2B251922222222');
  assert.equal(distinct[1]?.label, 'Requested By');
  assert.equal(distinct[1]?.telUri, 'tel:%2B251911111111');

  // Same normalized phone -> deduplicated to one row
  const deduped = resolveTripContacts(
    '[VI-META]CONTACT_NAME=Abebe|CONTACT_PHONE=+251-911-111-111',
    {
      firstName: 'Abebe',
      lastName: 'Kebede',
      phone: '+251 911 111 111',
    },
  );
  assert.equal(deduped.length, 1);

  // Unavailable phone -> telUri is null (no Call button rendered)
  const noPhone = resolveTripContacts(null, {
    firstName: 'No',
    lastName: 'Phone',
    phone: null,
  });
  assert.equal(noPhone.length, 1);
  assert.equal(noPhone[0]?.telUri, null);
});
