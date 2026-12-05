import assert from "node:assert/strict";
import test from "node:test";
import {
  addOneCalendarMonthAddis,
  formatAddisDateTimeLocalInput,
  parseAddisDateTime,
  validateRequestSchedule,
} from "./request-schedule";

// Fixed reference "now": 2026-12-04 12:00:00 EAT (UTC+3) = 2026-12-04T09:00:00Z
const FIXED_NOW_MS = Date.parse("2026-12-04T09:00:00.000Z");

test("parseAddisDateTime interprets naive EAT timestamps accurately across formats", () => {
  const withoutSeconds = parseAddisDateTime("2026-12-04T18:00");
  const withSeconds = parseAddisDateTime("2026-12-04T18:00:00");
  const withExplicitOffset = parseAddisDateTime("2026-12-04T18:00:00+03:00");

  assert.ok(withoutSeconds);
  assert.ok(withSeconds);
  assert.ok(withExplicitOffset);
  assert.equal(withoutSeconds.toISOString(), "2026-12-04T15:00:00.000Z");
  assert.equal(withSeconds.toISOString(), "2026-12-04T15:00:00.000Z");
  assert.equal(withExplicitOffset.toISOString(), "2026-12-04T15:00:00.000Z");

  assert.equal(formatAddisDateTimeLocalInput(FIXED_NOW_MS), "2026-12-04T12:00");
});

test("parseAddisDateTime rejects impossible calendar dates and malformed strings", () => {
  assert.equal(parseAddisDateTime(""), null);
  assert.equal(parseAddisDateTime("   "), null);
  assert.equal(parseAddisDateTime("2026-02-30T10:00"), null);
  assert.equal(parseAddisDateTime("2026-04-31T10:00"), null);
  assert.equal(parseAddisDateTime("2026-13-01T10:00"), null);
  assert.equal(parseAddisDateTime("2026-12-04T25:00"), null);
  assert.equal(parseAddisDateTime("not-a-date"), null);
});

test("validateRequestSchedule blocks past departure dates and times across create, edit, and resubmit", () => {
  for (const mode of ["create", "edit", "resubmit"] as const) {
    // Yesterday (EAT)
    const yesterdayRes = validateRequestSchedule({
      requestedStart: "2026-12-03T14:00",
      requestedEnd: "2026-12-03T16:00",
      priority: "STANDARD",
      mode,
      now: FIXED_NOW_MS,
    });
    assert.equal(yesterdayRes.ok, false, `Expected yesterday rejected on ${mode}`);
    assert.equal(
      yesterdayRes.errors.requestedStart,
      "Departure date/time cannot be in the past.",
    );

    // Today, earlier time (11:55 EAT vs 12:00 EAT now)
    const todayPastTimeRes = validateRequestSchedule({
      requestedStart: "2026-12-04T11:55",
      requestedEnd: "2026-12-04T15:00",
      priority: "URGENT",
      mode,
      now: FIXED_NOW_MS,
    });
    assert.equal(todayPastTimeRes.ok, false, `Expected earlier today rejected on ${mode}`);
    assert.equal(
      todayPastTimeRes.errors.requestedStart,
      "Departure date/time cannot be in the past.",
    );

    // Missing return date still catches past departure date
    const missingReturnPastStart = validateRequestSchedule({
      requestedStart: "2026-12-04T10:00",
      requestedEnd: "",
      priority: "STANDARD",
      mode,
      now: FIXED_NOW_MS,
    });
    assert.equal(missingReturnPastStart.ok, false);
    assert.equal(
      missingReturnPastStart.errors.requestedStart,
      "Departure date/time cannot be in the past.",
    );
    assert.equal(
      missingReturnPastStart.errors.requestedEnd,
      "Valid return/end date/time is required.",
    );
  }
});

test("validateRequestSchedule allows valid today future times and tomorrow schedules", () => {
  // Same day, 3 hours later (15:00 EAT vs 12:00 EAT now) — valid for STANDARD create
  const todayStandard = validateRequestSchedule({
    requestedStart: "2026-12-04T15:00",
    requestedEnd: "2026-12-04T17:30",
    priority: "STANDARD",
    mode: "create",
    now: FIXED_NOW_MS,
  });
  assert.equal(todayStandard.ok, true);
  assert.deepEqual(todayStandard.errors, {});

  // Same day, 30 minutes later — allowed for URGENT, lead-time warning for STANDARD on create
  const todayUrgent = validateRequestSchedule({
    requestedStart: "2026-12-04T12:30",
    requestedEnd: "2026-12-04T14:00",
    priority: "URGENT",
    mode: "create",
    now: FIXED_NOW_MS,
  });
  assert.equal(todayUrgent.ok, true);

  const todayStandardShortLead = validateRequestSchedule({
    requestedStart: "2026-12-04T12:30",
    requestedEnd: "2026-12-04T14:00",
    priority: "STANDARD",
    mode: "create",
    now: FIXED_NOW_MS,
  });
  assert.equal(todayStandardShortLead.ok, false);
  assert.ok(todayStandardShortLead.errors.requestedStart?.includes("2 hours lead time"));

  // Editing an already upcoming request (30m ahead) stays valid as long as not in past
  const editShortFuture = validateRequestSchedule({
    requestedStart: "2026-12-04T12:30",
    requestedEnd: "2026-12-04T14:00",
    priority: "STANDARD",
    mode: "edit",
    now: FIXED_NOW_MS,
  });
  assert.equal(editShortFuture.ok, true);

  // Tomorrow schedule
  const tomorrowValid = validateRequestSchedule({
    requestedStart: "2026-12-05T08:00",
    requestedEnd: "2026-12-05T17:00",
    priority: "STANDARD",
    mode: "create",
    now: FIXED_NOW_MS,
  });
  assert.equal(tomorrowValid.ok, true);
});

test("validateRequestSchedule enforces return strictly after departure and duration/advance bounds", () => {
  // Equal departure and return
  const equalTimes = validateRequestSchedule({
    requestedStart: "2026-12-05T09:00",
    requestedEnd: "2026-12-05T09:00",
    priority: "STANDARD",
    mode: "create",
    now: FIXED_NOW_MS,
  });
  assert.equal(equalTimes.ok, false);
  assert.equal(
    equalTimes.errors.requestedEnd,
    "Return / end date/time must be after departure date/time.",
  );

  // Return before departure (same-day earlier hour)
  const endBeforeStartSameDay = validateRequestSchedule({
    requestedStart: "2026-12-05T14:00",
    requestedEnd: "2026-12-05T10:00",
    priority: "STANDARD",
    mode: "edit",
    now: FIXED_NOW_MS,
  });
  assert.equal(endBeforeStartSameDay.ok, false);
  assert.equal(
    endBeforeStartSameDay.errors.requestedEnd,
    "Return / end date/time must be after departure date/time.",
  );

  // Simulates departure changing later than existing return
  const updatedDepartureInvalidatesReturn = validateRequestSchedule({
    requestedStart: "2026-12-06T12:00",
    requestedEnd: "2026-12-06T09:00",
    priority: "STANDARD",
    mode: "resubmit",
    now: FIXED_NOW_MS,
  });
  assert.equal(updatedDepartureInvalidatesReturn.ok, false);
  assert.equal(
    updatedDepartureInvalidatesReturn.errors.requestedEnd,
    "Return / end date/time must be after departure date/time.",
  );

  // Trip > 14 days (20 days, still within 1 calendar month) -> now ALLOWED across create, edit, resubmit
  for (const mode of ["create", "edit", "resubmit"] as const) {
    const withinMonth = validateRequestSchedule({
      requestedStart: "2026-12-05T09:00",
      requestedEnd: "2026-12-25T09:00",
      priority: "STANDARD",
      mode,
      now: FIXED_NOW_MS,
    });
    assert.equal(withinMonth.ok, true, `20-day trip should pass in ${mode} mode`);

    // Exactly at 1 calendar month boundary -> ALLOWED
    const exactOneMonth = validateRequestSchedule({
      requestedStart: "2026-12-05T09:00",
      requestedEnd: "2027-01-05T09:00",
      priority: "STANDARD",
      mode,
      now: FIXED_NOW_MS,
    });
    assert.equal(exactOneMonth.ok, true, `Exact 1-month trip should pass in ${mode} mode`);

    // 1 minute beyond 1 calendar month boundary -> REJECTED
    const beyondOneMonth = validateRequestSchedule({
      requestedStart: "2026-12-05T09:00",
      requestedEnd: "2027-01-05T09:01",
      priority: "STANDARD",
      mode,
      now: FIXED_NOW_MS,
    });
    assert.equal(beyondOneMonth.ok, false, `Beyond 1-month trip should fail in ${mode} mode`);
    assert.equal(
      beyondOneMonth.errors.requestedEnd,
      "Single trip duration cannot exceed 1 month.",
    );
  }

  // Departure > 180 days ahead
  const over180Days = validateRequestSchedule({
    requestedStart: "2027-07-01T09:00",
    requestedEnd: "2027-07-01T12:00",
    priority: "STANDARD",
    mode: "create",
    now: FIXED_NOW_MS,
  });
  assert.equal(over180Days.ok, false);
  assert.equal(
    over180Days.errors.requestedStart,
    "Requests cannot be scheduled more than 180 days ahead.",
  );
});

test("parseAddisDateTime rejects date-only strings and preserves UTC across EAT midnight boundary", () => {
  // Date-only without time must be rejected (time precision required in EAT)
  assert.equal(parseAddisDateTime("2026-12-05"), null);

  // 2026-12-04 23:30 EAT (UTC+3) === 2026-12-04T20:30:00.000Z
  // 2026-12-05 00:30 EAT (UTC+3) === 2026-12-04T21:30:00.000Z (same UTC day, crosses EAT midnight)
  const lateNightEat = parseAddisDateTime("2026-12-04T23:30");
  const afterMidnightEat = parseAddisDateTime("2026-12-05T00:30");
  assert.ok(lateNightEat && afterMidnightEat);
  assert.equal(lateNightEat.toISOString(), "2026-12-04T20:30:00.000Z");
  assert.equal(afterMidnightEat.toISOString(), "2026-12-04T21:30:00.000Z");

  const overnightResult = validateRequestSchedule({
    requestedStart: "2026-12-04T23:30",
    requestedEnd: "2026-12-05T00:30",
    priority: "STANDARD",
    mode: "create",
    now: Date.parse("2026-12-04T18:00:00.000Z"), // 21:00 EAT -> 2.5h before departure
  });
  assert.equal(overnightResult.ok, true);
  assert.equal(overnightResult.requestedStart?.toISOString(), "2026-12-04T20:30:00.000Z");
  assert.equal(overnightResult.requestedEnd?.toISOString(), "2026-12-04T21:30:00.000Z");

  // Direct Date input with identical start/end rejected consistently
  const equalDates = validateRequestSchedule({
    requestedStart: lateNightEat,
    requestedEnd: new Date(lateNightEat.getTime()),
    priority: "URGENT",
    mode: "edit",
    now: Date.parse("2026-12-04T18:00:00.000Z"),
  });
  assert.equal(equalDates.ok, false);
  assert.equal(
    equalDates.errors.requestedEnd,
    "Return / end date/time must be after departure date/time.",
  );
});

test("Issue #62 — addOneCalendarMonthAddis & validateRequestSchedule handle month-end and leap-year boundaries", () => {
  // Same-day trip
  const sameDay = validateRequestSchedule({
    requestedStart: "2026-12-04T15:00",
    requestedEnd: "2026-12-04T20:00",
    priority: "STANDARD",
    mode: "create",
    now: FIXED_NOW_MS,
  });
  assert.equal(sameDay.ok, true);

  // Month-end Jan 31 in non-leap year (2027) -> Feb 28
  const jan31NonLeap = parseAddisDateTime("2027-01-31T10:00");
  assert.ok(jan31NonLeap);
  assert.equal(
    formatAddisDateTimeLocalInput(addOneCalendarMonthAddis(jan31NonLeap)),
    "2027-02-28T10:00",
  );
  const nowJan2027 = Date.parse("2027-01-31T04:00:00.000Z"); // 07:00 EAT
  assert.equal(
    validateRequestSchedule({
      requestedStart: "2027-01-31T10:00",
      requestedEnd: "2027-02-28T10:00",
      priority: "STANDARD",
      mode: "create",
      now: nowJan2027,
    }).ok,
    true,
  );
  const jan31NonLeapOver = validateRequestSchedule({
    requestedStart: "2027-01-31T10:00",
    requestedEnd: "2027-02-28T10:01",
    priority: "STANDARD",
    mode: "edit",
    now: nowJan2027,
  });
  assert.equal(jan31NonLeapOver.ok, false);
  assert.equal(
    jan31NonLeapOver.errors.requestedEnd,
    "Single trip duration cannot exceed 1 month.",
  );

  // Month-end Jan 31 in leap year (2028) -> Feb 29
  const jan31Leap = parseAddisDateTime("2028-01-31T10:00");
  assert.ok(jan31Leap);
  assert.equal(
    formatAddisDateTimeLocalInput(addOneCalendarMonthAddis(jan31Leap)),
    "2028-02-29T10:00",
  );
  const nowJan2028 = Date.parse("2028-01-31T04:00:00.000Z");
  assert.equal(
    validateRequestSchedule({
      requestedStart: "2028-01-31T10:00",
      requestedEnd: "2028-02-29T10:00",
      priority: "STANDARD",
      mode: "create",
      now: nowJan2028,
    }).ok,
    true,
  );
  assert.equal(
    validateRequestSchedule({
      requestedStart: "2028-01-31T10:00",
      requestedEnd: "2028-03-01T10:00",
      priority: "STANDARD",
      mode: "resubmit",
      now: nowJan2028,
    }).ok,
    false,
  );

  // Leap-year Feb 29 -> Mar 29
  const nowFeb29_2028 = Date.parse("2028-02-29T04:00:00.000Z");
  assert.equal(
    validateRequestSchedule({
      requestedStart: "2028-02-29T10:00",
      requestedEnd: "2028-03-29T10:00",
      priority: "STANDARD",
      mode: "create",
      now: nowFeb29_2028,
    }).ok,
    true,
  );
  assert.equal(
    validateRequestSchedule({
      requestedStart: "2028-02-29T10:00",
      requestedEnd: "2028-03-29T10:01",
      priority: "STANDARD",
      mode: "create",
      now: nowFeb29_2028,
    }).ok,
    false,
  );

  // Month-end Mar 31 -> Apr 30
  const nowMar31_2027 = Date.parse("2027-03-31T04:00:00.000Z");
  assert.equal(
    validateRequestSchedule({
      requestedStart: "2027-03-31T10:00",
      requestedEnd: "2027-04-30T10:00",
      priority: "STANDARD",
      mode: "create",
      now: nowMar31_2027,
    }).ok,
    true,
  );
  assert.equal(
    validateRequestSchedule({
      requestedStart: "2027-03-31T10:00",
      requestedEnd: "2027-04-30T10:01",
      priority: "STANDARD",
      mode: "create",
      now: nowMar31_2027,
    }).ok,
    false,
  );
});
