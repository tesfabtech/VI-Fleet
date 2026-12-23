import assert from 'node:assert/strict';
import test from 'node:test';

import { Colors } from '@/constants/colors';
import { DRIVER_TABS } from '@/constants/navigation';
import {
  loadThemePreference,
  saveThemePreference,
} from '@/services/theme-storage';
import { buildTripTimelineFromDetail } from '@/utils/history-timeline';

test('Colors.light and Colors.dark expose identical semantic design token keys', () => {
  const lightKeys = Object.keys(Colors.light).sort();
  const darkKeys = Object.keys(Colors.dark).sort();
  assert.deepEqual(lightKeys, darkKeys);

  // Web light theme fidelity from app/globals.css
  assert.equal(Colors.brand.navy, '#142B45');
  assert.equal(Colors.brand.blue, '#245B85');
  assert.equal(Colors.brand.amber, '#E6A23C');
  assert.equal(Colors.light.background, '#F4F6F8');
  assert.equal(Colors.light.surface, '#FFFFFF');
  assert.equal(Colors.light.headerBg, '#142B45');

  // Existing mobile dark theme preserved
  assert.equal(Colors.dark.background, '#0B1220');
  assert.equal(Colors.dark.surface, '#142235');
  assert.equal(Colors.dark.border, '#24364E');
  assert.equal(Colors.dark.text, '#F4F6F8');
});

test('DRIVER_TABS enforces exact 5-tab order with Dashboard centered', () => {
  assert.deepEqual(
    DRIVER_TABS.map((t) => t.name),
    ['requests', 'history', 'index', 'trips', 'profile'],
  );
  assert.deepEqual(
    DRIVER_TABS.map((t) => t.title),
    ['Request', 'History', 'Dashboard', 'Trip', 'Profile'],
  );
  assert.equal(DRIVER_TABS[2]?.name, 'index');
  assert.equal(DRIVER_TABS[2]?.isPrimaryCenter, true);
});

test('theme preference storage persists light, dark, and system values', async () => {
  assert.equal(await loadThemePreference(), 'system');
  await saveThemePreference('dark');
  assert.equal(await loadThemePreference(), 'dark');
  await saveThemePreference('light');
  assert.equal(await loadThemePreference(), 'light');
  await saveThemePreference('system');
  assert.equal(await loadThemePreference(), 'system');
});

test('buildTripTimelineFromDetail uses only real backend records and sorts newest first', () => {
  const emptyEvents = buildTripTimelineFromDetail({
    statusHistory: [],
    interruptionReports: [],
    completionReport: null,
  });
  assert.deepEqual(emptyEvents, []);

  const events = buildTripTimelineFromDetail({
    statusHistory: [
      {
        id: 'st-1',
        previousStatus: 'SCHEDULED',
        newStatus: 'IN_PROGRESS',
        reason: 'Departed on time',
        createdAt: '2026-12-21T08:00:00.000Z',
        changedBy: null,
      },
    ],
    interruptionReports: [
      {
        id: 'int-1',
        category: 'ROAD_BLOCKED',
        status: 'PENDING_REVIEW',
        description: 'Detour required',
        reportedAt: '2026-12-21T09:30:00.000Z',
      },
    ],
    completionReport: {
      id: 'cr-1',
      outcome: 'COMPLETED_WITH_ISSUES',
      description: 'Arrived safely after detour',
      submittedEndOdometer: 45320,
      odometerUnavailableReason: null,
      reviewStatus: 'NEEDS_CLARIFICATION',
      reviewNotes: 'Confirm ending odometer',
      submittedAt: '2026-12-21T11:00:00.000Z',
      resubmittedAt: '2026-12-21T12:00:00.000Z',
      revisions: [
        {
          id: 'rev-1',
          revisionNumber: 1,
          outcome: 'COMPLETED_WITH_ISSUES',
          description: 'Re-checked dashboard',
          submittedEndOdometer: 45325,
          odometerUnavailableReason: null,
          submittedAt: '2026-12-21T12:00:00.000Z',
        },
      ],
    },
  });

  assert.equal(events.length, 4);
  assert.deepEqual(
    events.map((e) => e.kind),
    ['revision', 'completion', 'interruption', 'status'],
  );
  assert.ok(events[0]!.title.includes('Revision #1'));
  assert.ok(events[1]!.detail?.includes('Confirm ending odometer'));
  assert.ok(events[2]!.title.includes('Road Blocked'));
  assert.ok(events[3]!.title.includes('Scheduled → In Progress'));
});
