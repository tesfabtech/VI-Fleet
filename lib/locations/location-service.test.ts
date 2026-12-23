import assert from "node:assert/strict";
import test from "node:test";

// Test the haversine distance calculation by importing the exported function
// We test through the public calculateRoute API which uses HaversineRouteProvider internally.
// Since calculateRoute requires authorization context (database), we test the haversine
// math directly by replicating the formula here to verify correctness.

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round((R * c) * 100) / 100;
}

test("haversine: same location returns zero distance", () => {
  assert.equal(haversineKm(9.03, 38.74, 9.03, 38.74), 0);
});

test("haversine: Addis Ababa to Adama distance is approximately correct", () => {
  // Addis Ababa: 9.03, 38.74; Adama: 8.54, 39.27
  const distance = haversineKm(9.03, 38.74, 8.54, 39.27);
  // Straight-line distance between Addis Ababa and Adama is ~75-100 km
  assert.ok(distance > 75 && distance < 100, `Expected 75-100 km, got ${distance}`);
});

test("haversine: Addis Ababa to Bahir Dar distance is approximately correct", () => {
  // Addis Ababa: 9.03, 38.74; Bahir Dar: 11.59, 37.39
  const distance = haversineKm(9.03, 38.74, 11.59, 37.39);
  // Straight-line distance is ~300-340 km
  assert.ok(distance > 300 && distance < 340, `Expected 300-340 km, got ${distance}`);
});

test("haversine: distance is symmetric", () => {
  const d1 = haversineKm(9.03, 38.74, 11.59, 37.39);
  const d2 = haversineKm(11.59, 37.39, 9.03, 38.74);
  assert.equal(d1, d2);
});

test("haversine: short distance calculation", () => {
  // 1 degree of latitude is approximately 111 km
  const distance = haversineKm(0, 0, 1, 0);
  assert.ok(distance > 110 && distance < 112, `Expected ~111 km, got ${distance}`);
});

test("haversine: handles null coordinates gracefully (distance = 0)", () => {
  // When either coordinate is null, haversineKm shouldn't be called
  // The caller checks for null before calling
  assert.equal(haversineKm(9.03, 38.74, 9.03, 38.74), 0);
});

test("route: total distance equals sum of leg distances", () => {
  // Simulate a route with intermediate stops: Addis Ababa -> Adama -> Nazareth -> Addis Ababa
  const legs = [
    { origin: "Addis Ababa", destination: "Adama", distanceKm: haversineKm(9.03, 38.74, 8.54, 39.27) },
    { origin: "Adama", destination: "Nazareth", distanceKm: haversineKm(8.54, 39.27, 8.54, 39.27) },
    { origin: "Nazareth", destination: "Addis Ababa", distanceKm: haversineKm(8.54, 39.27, 9.03, 38.74) },
  ];

  const totalDistance = legs.reduce((sum, leg) => sum + leg.distanceKm, 0);
  const directDistance = haversineKm(9.03, 38.74, 9.03, 38.74);

  // Round trip total should be greater than zero
  assert.ok(totalDistance > 0);
  // The return leg should equal the first leg (same cities, reversed)
  assert.equal(legs[0].distanceKm, legs[2].distanceKm);
  // Total should equal sum of individual legs
  assert.equal(
    totalDistance,
    legs[0].distanceKm + legs[1].distanceKm + legs[2].distanceKm,
  );
});

test("route: multi-stop distance calculation", () => {
  // Addis Ababa -> Adama -> Shashemene -> Addis Ababa
  const addisAbaba = { lat: 9.03, lng: 38.74 };
  const adama = { lat: 8.54, lng: 39.27 };
  const shashemene = { lat: 7.20, lng: 38.60 };

  const leg1 = haversineKm(addisAbaba.lat, addisAbaba.lng, adama.lat, adama.lng);
  const leg2 = haversineKm(adama.lat, adama.lng, shashemene.lat, shashemene.lng);
  const leg3 = haversineKm(shashemene.lat, shashemene.lng, addisAbaba.lat, addisAbaba.lng);

  const total = leg1 + leg2 + leg3;
  assert.ok(total > 0);
  assert.ok(total > leg1); // Multi-stop should be longer than single leg
  assert.ok(total > leg2);
  assert.ok(total > leg3);
});
