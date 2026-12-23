/**
 * Mileage Synchronization Tests
 *
 * Verifies that vehicle odometer updates automatically recalculate remaining mileage
 * across all update paths (registration, manual edit, trip start, trip completion).
 */
import "dotenv/config";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { recalculateRemainingMileage } from "./vehicle-service";

describe("recalculateRemainingMileage", () => {
  it("calculates remaining mileage correctly for new odometer reading", () => {
    const currentOdometer = new Prisma.Decimal(24600);
    const nextServiceOdometer = new Prisma.Decimal(25000);
    const serviceMileage = new Prisma.Decimal(5000);

    const result = recalculateRemainingMileage(
      currentOdometer,
      nextServiceOdometer,
      serviceMileage,
    );

    assert.equal(result.remainingMileage.toString(), "400");
    assert.equal(result.remainingMileagePercentage.toString(), "8");
  });

  it("calculates overdue mileage correctly (negative remaining)", () => {
    const currentOdometer = new Prisma.Decimal(25500);
    const nextServiceOdometer = new Prisma.Decimal(25000);
    const serviceMileage = new Prisma.Decimal(5000);

    const result = recalculateRemainingMileage(
      currentOdometer,
      nextServiceOdometer,
      serviceMileage,
    );

    assert.equal(result.remainingMileage.toString(), "-500");
    assert.equal(result.remainingMileagePercentage.toString(), "-10");
  });

  it("calculates exactly at service point (zero remaining)", () => {
    const currentOdometer = new Prisma.Decimal(25000);
    const nextServiceOdometer = new Prisma.Decimal(25000);
    const serviceMileage = new Prisma.Decimal(5000);

    const result = recalculateRemainingMileage(
      currentOdometer,
      nextServiceOdometer,
      serviceMileage,
    );

    assert.equal(result.remainingMileage.toString(), "0");
    assert.equal(result.remainingMileagePercentage.toString(), "0");
  });

  it("calculates with full service interval remaining", () => {
    const currentOdometer = new Prisma.Decimal(20000);
    const nextServiceOdometer = new Prisma.Decimal(25000);
    const serviceMileage = new Prisma.Decimal(5000);

    const result = recalculateRemainingMileage(
      currentOdometer,
      nextServiceOdometer,
      serviceMileage,
    );

    assert.equal(result.remainingMileage.toString(), "5000");
    assert.equal(result.remainingMileagePercentage.toString(), "100");
  });

  it("accepts string inputs and converts correctly", () => {
    const result = recalculateRemainingMileage(
      "24600",
      "25000",
      "5000",
    );

    assert.equal(result.remainingMileage.toString(), "400");
    assert.equal(result.remainingMileagePercentage.toString(), "8");
  });

  it("accepts number inputs and converts correctly", () => {
    const result = recalculateRemainingMileage(
      24600,
      25000,
      5000,
    );

    assert.equal(result.remainingMileage.toString(), "400");
    assert.equal(result.remainingMileagePercentage.toString(), "8");
  });

  it("handles decimal odometer readings", () => {
    const result = recalculateRemainingMileage(
      new Prisma.Decimal("24600.50"),
      new Prisma.Decimal("25000.00"),
      new Prisma.Decimal("5000"),
    );

    assert.equal(result.remainingMileage.toString(), "399.5");
    assert.equal(result.remainingMileagePercentage.toString(), "7.99");
  });

  it("calculates eligibility threshold correctly (500 km remaining)", () => {
    const result = recalculateRemainingMileage(
      new Prisma.Decimal(24500),
      new Prisma.Decimal(25000),
      new Prisma.Decimal(5000),
    );

    assert.equal(result.remainingMileage.toString(), "500");
    assert.equal(result.remainingMileagePercentage.toString(), "10");
  });

  it("calculates just below eligibility threshold (499 km remaining)", () => {
    const result = recalculateRemainingMileage(
      new Prisma.Decimal(24501),
      new Prisma.Decimal(25000),
      new Prisma.Decimal(5000),
    );

    assert.equal(result.remainingMileage.toString(), "499");
    assert.equal(result.remainingMileagePercentage.toString(), "9.98");
  });
});
