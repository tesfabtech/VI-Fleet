import assert from "node:assert/strict";
import test from "node:test";
import { validateVehicleGpsForm } from "@/lib/vehicles/gps-assignment";

function buildForm(entries: Record<string, string | string[]>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) {
    if (Array.isArray(v)) {
      for (const item of v) fd.append(k, item);
    } else {
      fd.set(k, v);
    }
  }
  return fd;
}

const VALID_UUID_1 = "11111111-1111-4111-8111-111111111111";
const VALID_UUID_2 = "22222222-2222-4222-8222-222222222222";

test("vehicle GPS validation allows create without GPS device and edit with keep", () => {
  const createRes = validateVehicleGpsForm(buildForm({}), "create");
  assert.equal(createRes.ok, true);
  if (createRes.ok) {
    assert.equal(createRes.value.mode, "none");
  }

  const editRes = validateVehicleGpsForm(buildForm({}), "edit");
  assert.equal(editRes.ok, true);
  if (editRes.ok) {
    assert.equal(editRes.value.mode, "keep");
  }
});

test("vehicle GPS validation handles assign_existing and requires confirmation on replace", () => {
  const missingDevice = validateVehicleGpsForm(
    buildForm({ gpsMode: "assign_existing" }),
    "create",
  );
  assert.equal(missingDevice.ok, false);
  if (!missingDevice.ok) {
    assert.ok(missingDevice.errors.gpsDeviceId);
  }

  const unconfirmedReplace = validateVehicleGpsForm(
    buildForm({
      gpsMode: "assign_existing",
      gpsDeviceId: VALID_UUID_1,
      gpsReplaceDeviceId: VALID_UUID_2,
    }),
    "edit",
  );
  assert.equal(unconfirmedReplace.ok, false);
  if (!unconfirmedReplace.ok) {
    assert.ok(unconfirmedReplace.errors.gpsConfirmChange);
  }

  const confirmedReplace = validateVehicleGpsForm(
    buildForm({
      gpsMode: "assign_existing",
      gpsDeviceId: VALID_UUID_1,
      gpsReplaceDeviceId: VALID_UUID_2,
      gpsConfirmChange: "on",
      gpsSetPrimary: "true",
    }),
    "edit",
  );
  assert.equal(confirmedReplace.ok, true);
  if (confirmedReplace.ok && confirmedReplace.value.mode === "assign_existing") {
    assert.equal(confirmedReplace.value.gpsDeviceId, VALID_UUID_1);
    assert.equal(confirmedReplace.value.replaceDeviceId, VALID_UUID_2);
    assert.equal(confirmedReplace.value.confirmed, true);
    assert.equal(confirmedReplace.value.setPrimary, true);
  }
});

test("vehicle GPS validation enforces register_new sourceType, ACTIVE status, and numeric bounds", () => {
  const invalidNew = validateVehicleGpsForm(
    buildForm({
      gpsMode: "register_new",
      gpsDeviceIdentifier: "",
      gpsSourceType: "SMARTPHONE",
      gpsStatus: "INACTIVE",
      gpsPriority: "0",
      gpsStaleThresholdSeconds: "5",
    }),
    "create",
  );
  assert.equal(invalidNew.ok, false);
  if (!invalidNew.ok) {
    assert.ok(invalidNew.errors.gpsDeviceIdentifier);
    assert.ok(invalidNew.errors.gpsSourceType);
    assert.ok(invalidNew.errors.gpsStatus);
    assert.ok(invalidNew.errors.gpsPriority);
    assert.ok(invalidNew.errors.gpsStaleThresholdSeconds);
  }

  const validNew = validateVehicleGpsForm(
    buildForm({
      gpsMode: "register_new",
      gpsDeviceIdentifier: "TEL-920-ET3",
      gpsSourceType: "HARDWARE",
      gpsDeviceModel: "Teltonika FMB920",
      gpsStatus: "ACTIVE",
      gpsPriority: "50",
      gpsStaleThresholdSeconds: "180",
      gpsRecoveryPolicy: "MANUAL",
    }),
    "create",
  );
  assert.equal(validNew.ok, true);
  if (validNew.ok && validNew.value.mode === "register_new") {
    assert.equal(validNew.value.deviceIdentifier, "TEL-920-ET3");
    assert.equal(validNew.value.sourceType, "HARDWARE");
    assert.equal(validNew.value.status, "ACTIVE");
    assert.equal(validNew.value.priority, 50);
  }
});

test("vehicle GPS validation requires explicit confirmation when unassigning", () => {
  const unconfirmed = validateVehicleGpsForm(
    buildForm({
      gpsMode: "unassign",
      gpsTargetDeviceId: VALID_UUID_1,
    }),
    "edit",
  );
  assert.equal(unconfirmed.ok, false);
  if (!unconfirmed.ok) {
    assert.ok(unconfirmed.errors.gpsConfirmChange);
  }

  const confirmed = validateVehicleGpsForm(
    buildForm({
      gpsMode: "unassign",
      gpsTargetDeviceId: VALID_UUID_1,
      gpsConfirmChange: "on",
      gpsUnassignReason: "Moved to spare",
    }),
    "edit",
  );
  assert.equal(confirmed.ok, true);
  if (confirmed.ok && confirmed.value.mode === "unassign") {
    assert.equal(confirmed.value.targetDeviceId, VALID_UUID_1);
    assert.equal(confirmed.value.reason, "Moved to spare");
    assert.equal(confirmed.value.confirmed, true);
  }
});
