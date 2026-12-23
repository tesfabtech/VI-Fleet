import assert from "node:assert/strict";
import test from "node:test";
import {
  getManufacturerReferenceConsumption,
} from "@/lib/fuel/estimation-service";

test("getManufacturerReferenceConsumption: PETROL vehicle returns expected values", () => {
  assert.equal(
    getManufacturerReferenceConsumption("PETROL", "PETROL").toNumber(),
    12.0,
  );
  assert.equal(
    getManufacturerReferenceConsumption("PETROL", "DIESEL").toNumber(),
    14.0,
  );
});

test("getManufacturerReferenceConsumption: DIESEL vehicle returns expected values", () => {
  assert.equal(
    getManufacturerReferenceConsumption("DIESEL", "PETROL").toNumber(),
    10.0,
  );
  assert.equal(
    getManufacturerReferenceConsumption("DIESEL", "DIESEL").toNumber(),
    16.0,
  );
});

test("getManufacturerReferenceConsumption: HYBRID vehicle returns expected values", () => {
  assert.equal(
    getManufacturerReferenceConsumption("HYBRID", "PETROL").toNumber(),
    18.0,
  );
  assert.equal(
    getManufacturerReferenceConsumption("HYBRID", "DIESEL").toNumber(),
    20.0,
  );
});

test("getManufacturerReferenceConsumption: PLUGIN_HYBRID vehicle returns expected values", () => {
  assert.equal(
    getManufacturerReferenceConsumption("PLUGIN_HYBRID", "PETROL").toNumber(),
    22.0,
  );
  assert.equal(
    getManufacturerReferenceConsumption("PLUGIN_HYBRID", "DIESEL").toNumber(),
    24.0,
  );
});

test("getManufacturerReferenceConsumption: ELECTRIC vehicle returns zero", () => {
  assert.equal(
    getManufacturerReferenceConsumption("ELECTRIC", "PETROL").toNumber(),
    0,
  );
  assert.equal(
    getManufacturerReferenceConsumption("ELECTRIC", "DIESEL").toNumber(),
    0,
  );
});

test("getManufacturerReferenceConsumption: unknown powertrain falls back to 10.0", () => {
  assert.equal(
    getManufacturerReferenceConsumption("UNKNOWN", "PETROL").toNumber(),
    10.0,
  );
});

test("getManufacturerReferenceConsumption: unknown fuel type falls back to 10.0", () => {
  assert.equal(
    getManufacturerReferenceConsumption("PETROL", "UNKNOWN").toNumber(),
    10.0,
  );
});

test("getManufacturerReferenceConsumption: null powertrain defaults to PETROL", () => {
  assert.equal(
    getManufacturerReferenceConsumption(null, "PETROL").toNumber(),
    12.0,
  );
});
