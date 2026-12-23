"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { createFuelRequestAction } from "./actions";

type Vehicle = {
  id: string;
  registrationNumber: string;
  make: string | null;
  model: string | null;
  vehicleType: string | null;
  powertrainType: string | null;
  fuelType: string | null;
  seatingCapacity: number | null;
  currentOdometer: string | null;
  fuelConsumptionLitersPer100Km: string | null;
  electricityKwhPer100Km: string | null;
  assignedDriver: { id: string; name: string } | null;
};

type Trip = {
  id: string;
  vehicleId: string;
  driverId: string;
  driverName: string;
  scheduledStart: string;
  distanceKm: string | null;
  status: string;
  origin: string;
  destination: string;
  category: string;
  tripType: string | null;
  requestTripType: "ONE_WAY" | "ROUND_TRIP";
  vehicleRegistration: string;
};

type Price = { fuelType: string; pricePerLiter: string; currency: string };

export default function FuelRequestForm({
  vehicles,
  trips,
  prices,
  drivers,
  initialVehicleId,
  calculationSettings,
  formAction,
}: {
  vehicles: Vehicle[];
  trips: Trip[];
  prices: Price[];
  drivers: { id: string; name: string }[];
  initialVehicleId: string;
  calculationSettings: {
    smallVehicleLPer100Km: string | null;
    largeVehicleLPer100Km: string | null;
    reservePercent: string | null;
  };
  formAction?: (formData: FormData) => void | Promise<void>;
}) {
  const [requestType, setRequestType] = useState("");
  const [vehicleId, setVehicleId] = useState(initialVehicleId);
  const [tripId, setTripId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [odometer, setOdometer] = useState("");
  const [odometerError, setOdometerError] = useState("");

  const vehicle = vehicles.find((item) => item.id === vehicleId);
  const trip = trips.find((item) => item.id === tripId);
  const assignedDriver = trip
    ? { id: trip.driverId, name: trip.driverName }
    : vehicle?.assignedDriver;

  // Fuel-powered vehicles only for Daily Operation (exclude electric vehicles).
  const fuelVehicles = vehicles.filter(
    (v) => v.powertrainType !== "ELECTRIC" && v.powertrainType !== null
  );

  let fuelType = "";
  if (vehicle?.powertrainType === "ELECTRIC") fuelType = "ELECTRICITY";
  else if (vehicle?.powertrainType === "PETROL") fuelType = "PETROL";
  else if (vehicle?.powertrainType === "DIESEL") fuelType = "DIESEL";
  else if (["ELECTRICITY", "PETROL", "DIESEL"].includes(vehicle?.fuelType?.toUpperCase() ?? "")) {
    fuelType = vehicle?.fuelType?.toUpperCase() ?? "";
  }

  const oneWayDistance = trip?.distanceKm ? Number(trip.distanceKm) : 0;
  const savedDistanceIsCompleteRoundTrip =
    trip?.tripType === "ROUND_TRIP" || trip?.tripType === "DIFFERENT_RETURN_LOCATION";
  const tripType = trip?.requestTripType ?? "ROUND_TRIP";
  const multiplier = tripType === "ROUND_TRIP" && !savedDistanceIsCompleteRoundTrip ? 2 : 1;
  const totalDistance = oneWayDistance > 0 ? oneWayDistance * multiplier : 0;
  const seatingCapacity = vehicle?.seatingCapacity ?? null;
  const vehicleSize = seatingCapacity === null ? null : seatingCapacity < 20 ? "Small" : "Large";
  const consumptionRate =
    fuelType === "ELECTRICITY"
      ? Number(vehicle?.electricityKwhPer100Km)
      : vehicleSize === "Small"
        ? Number(calculationSettings.smallVehicleLPer100Km)
        : vehicleSize === "Large"
          ? Number(calculationSettings.largeVehicleLPer100Km)
          : 0;
  const reservePercent = Number(calculationSettings.reservePercent);
  const baseQuantity =
    requestType === "TRIP_BASED" && totalDistance > 0 && consumptionRate > 0
      ? (totalDistance * consumptionRate) / 100
      : 0;
  const reserveQuantity =
    baseQuantity > 0 && Number.isFinite(reservePercent) ? (baseQuantity * reservePercent) / 100 : 0;
  const tripEstimatedQuantity = baseQuantity > 0 ? baseQuantity + reserveQuantity : 0;
  const effectiveQuantity = requestType === "TRIP_BASED" ? tripEstimatedQuantity : Number(quantity);
  const price = prices.find((item) => item.fuelType === fuelType);
  const estimatedTotal =
    price && effectiveQuantity > 0 ? effectiveQuantity * Number(price.pricePerLiter) : null;
  const settingsComplete =
    fuelType === "ELECTRICITY"
      ? Number(vehicle?.electricityKwhPer100Km) > 0 && Number.isFinite(reservePercent)
      : Number(calculationSettings.smallVehicleLPer100Km) > 0 &&
        Number(calculationSettings.largeVehicleLPer100Km) > 0 &&
        Number.isFinite(reservePercent);
  const tripCalculationComplete =
    requestType !== "TRIP_BASED" ||
    (Boolean(trip) &&
      oneWayDistance > 0 &&
      seatingCapacity !== null &&
      settingsComplete &&
      consumptionRate > 0 &&
      Boolean(price));

  // Odometer validation for Daily Operation: not lower than vehicle's current odometer.
  useEffect(() => {
    if (requestType === "DAILY_OPERATION" && vehicle && odometer) {
      const entered = Number(odometer);
      const current = vehicle.currentOdometer ? Number(vehicle.currentOdometer) : null;
      if (Number.isFinite(entered) && current !== null && entered < current) {
        setOdometerError(
          `Current odometer (${entered}) cannot be lower than the last recorded reading (${current}).`
        );
      } else {
        setOdometerError("");
      }
    } else {
      setOdometerError("");
    }
  }, [requestType, vehicle, odometer]);

  const calculationSnapshot = JSON.stringify({
    tripId: trip?.id ?? null,
    vehicleId: vehicle?.id ?? null,
    driverId: assignedDriver?.id ?? null,
    tripType,
    oneWayRouteDistanceKm: oneWayDistance || null,
    totalTravelDistanceKm: totalDistance || null,
    roundTripMultiplier: multiplier,
    seatingCapacity,
    vehicleSizeCategory: vehicleSize,
    consumptionRate: consumptionRate || null,
    consumptionRateSource: fuelType === "ELECTRICITY"
      ? "vehicle_expected_electricity_kwh_per_100km"
      : "organization_vehicle_size_configuration",
    baseEstimatedFuelQuantity: baseQuantity || null,
    reservePercent: Number.isFinite(reservePercent) ? reservePercent : null,
    reserveFuelQuantity: reserveQuantity || null,
    finalEstimatedFuelQuantity: tripEstimatedQuantity || null,
    fuelType,
    unitPrice: price?.pricePerLiter ?? null,
    currency: price?.currency ?? null,
    estimatedTotalCost: estimatedTotal,
    calculatedAt: new Date().toISOString(),
  });

  const dailySubmitDisabled =
    requestType === "DAILY_OPERATION" &&
    (!vehicle ||
      !quantity ||
      Number(quantity) <= 0 ||
      !price ||
      !odometer ||
      Number(odometer) <= 0 ||
      !!odometerError);

  return (
    <form action={formAction ?? createFuelRequestAction} className="space-y-4">
      <input type="hidden" name="driverId" value={assignedDriver?.id ?? ""} />
      <input type="hidden" name="fuelType" value={fuelType} />
      <input type="hidden" name="estimatedLiters" value={effectiveQuantity > 0 ? effectiveQuantity.toFixed(3) : ""} />
      <input type="hidden" name="estimatedUnitPrice" value={price?.pricePerLiter ?? ""} />
      <input type="hidden" name="estimatedTotalCost" value={estimatedTotal?.toFixed(2) ?? ""} />
      <input type="hidden" name="distanceKm" value={totalDistance || ""} />
      <input type="hidden" name="consumptionRate" value={requestType === "TRIP_BASED" ? consumptionRate || "" : ""} />
      <input type="hidden" name="consumptionRateSource" value={
        requestType === "TRIP_BASED"
          ? fuelType === "ELECTRICITY"
            ? "vehicle_expected_electricity_kwh_per_100km"
            : "organization_vehicle_size_configuration"
          : ""
      } />
      <input type="hidden" name="calculationSnapshot" value={calculationSnapshot} />

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="mb-4 text-lg font-semibold">Request Information</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Request Type *</label>
            <select name="requestType" required value={requestType} onChange={(e) => { setRequestType(e.target.value); setTripId(""); setVehicleId(""); setQuantity(""); setOdometer(""); }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">Select request type...</option>
              <option value="DAILY_OPERATION">Daily Operation</option>
              <option value="TRIP_BASED">Trip</option>
            </select>
          </div>
          {requestType === "DAILY_OPERATION" && (
            <div>
              <label className="mb-1 block text-xs font-medium">Vehicle *</label>
              <select name="vehicleId" required value={vehicleId} onChange={(e) => { setVehicleId(e.target.value); setTripId(""); setQuantity(""); setOdometer(""); }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                <option value="">Select a fuel-powered vehicle...</option>
                {fuelVehicles.map((item) => <option key={item.id} value={item.id}>{item.registrationNumber} — {item.make} {item.model}</option>)}
              </select>
            </div>
          )}
          {requestType === "TRIP_BASED" && <input type="hidden" name="vehicleId" value={vehicle?.id ?? ""} />}
        </div>
      </section>

      {requestType === "TRIP_BASED" && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="mb-4 text-lg font-semibold">Trip Information</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium">Available Trips *</label>
              <select name="tripId" required value={tripId} onChange={(e) => { setTripId(e.target.value); const selected = trips.find((item) => item.id === e.target.value); setVehicleId(selected?.vehicleId ?? ""); }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                <option value="">Select an available trip...</option>
                {trips.map((item) => <option key={item.id} value={item.id}>{item.id.slice(0, 8)} · {item.origin} → {item.destination} · {new Date(item.scheduledStart).toLocaleDateString()} · {item.vehicleRegistration}</option>)}
              </select>
            </div>
            {trip && (
              <>
                <ReadOnly label="Trip type" value={tripType === "ROUND_TRIP" ? "Round trip" : "One-way"} />
                <ReadOnly label="Source" value={trip.origin} />
                <ReadOnly label="Destination" value={trip.destination} />
                <ReadOnly label="Trip date" value={new Date(trip.scheduledStart).toLocaleDateString()} />
                <ReadOnly label="Assigned vehicle" value={trip.vehicleRegistration} />
                <ReadOnly label="Assigned driver" value={trip.driverName} />
                <ReadOnly label="One-way route distance (KM)" value={oneWayDistance ? `${oneWayDistance} KM` : "No reliable saved distance"} />
                <ReadOnly label="Total travel distance (KM)" value={totalDistance ? `${totalDistance} KM` : "Unavailable"} />
              </>
            )}
          </div>
        </section>
      )}

      {requestType === "DAILY_OPERATION" && vehicle && (
        <>
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="mb-4 text-lg font-semibold">Vehicle & Fuel Details</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <ReadOnly label="Driver" value={assignedDriver?.name ?? "Not assigned"} />
              <ReadOnly label="Vehicle" value={vehicle.registrationNumber} />
              <ReadOnly label="Seat Capacity" value={seatingCapacity?.toString() ?? "Not configured"} />
              <ReadOnly label="Fuel / Energy Type" value={fuelType || "Not configured"} />
              <ReadOnly label="Vehicle Size Category" value={vehicleSize ?? "Unavailable"} />
              <ReadOnly
                label="Consumption Rate"
                value={consumptionRate ? `${consumptionRate} L/100 KM` : "Configuration unavailable"}
              />
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="mb-4 text-lg font-semibold">Request Details</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Requested Quantity (Litres) *</label>
                <input name="dailyQuantity" type="number" min="0.001" step="0.001" required value={quantity} onChange={(e) => setQuantity(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Current Odometer *</label>
                <input name="currentOdometer" type="number" step="0.01" required value={odometer} onChange={(e) => setOdometer(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="mb-4 text-lg font-semibold">Automatic Cost Summary</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <ReadOnly label="Fuel Type" value={fuelType || "Not configured"} />
              <ReadOnly label="Requested Quantity" value={quantity ? `${Number(quantity).toFixed(3)} L` : "0 L"} />
              <ReadOnly label="Unit Price" value={price ? `${price.currency} ${Number(price.pricePerLiter).toFixed(4)} per litre` : "No price configured"} />
              <ReadOnly label="Estimated Total Cost" value={estimatedTotal !== null ? `${price?.currency ?? ""} ${estimatedTotal.toFixed(2)}` : "—"} />
            </div>
            {!price && <p className="mt-3 text-sm text-amber-700">No fuel price configured for this vehicle's fuel type. Please contact an administrator to set up fuel pricing.</p>}
            {odometerError && <p className="mt-3 text-sm text-red-700">{odometerError}</p>}
          </section>
        </>
      )}

      {requestType === "TRIP_BASED" && vehicle && (
        <>
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="mb-4 text-lg font-semibold">Vehicle & Fuel / Energy Details</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <ReadOnly label="Driver" value={assignedDriver?.name ?? "Not assigned"} />
              <ReadOnly label="Vehicle" value={vehicle.registrationNumber} />
              <ReadOnly label="Seat capacity" value={seatingCapacity?.toString() ?? "Not configured"} />
              <ReadOnly label="Fuel / energy type" value={fuelType || "Not configured"} />
              <ReadOnly label="Vehicle size category" value={vehicleSize ?? "Unavailable"} />
              <ReadOnly
                label={fuelType === "ELECTRICITY" ? "Consumption rate (kWh/100 KM)" : "Consumption rate (L/100 KM)"}
                value={consumptionRate ? `${consumptionRate} ${fuelType === "ELECTRICITY" ? "kWh" : "L"}/100 KM` : "Configuration unavailable"}
              />
              {trip && (
                <ReadOnly label="Trip distance" value={totalDistance ? `${totalDistance} KM` : "Unavailable"} />
              )}
              <div>
                <label className="mb-1 block text-xs font-medium">Current odometer</label>
                <input name="currentOdometer" type="number" step="0.01" value={odometer || vehicle.currentOdometer || ""} onChange={(e) => setOdometer(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
            </div>
          {!settingsComplete && requestType === "TRIP_BASED" && <p className="mt-3 text-sm text-amber-700">Trip fuel calculation settings have not been configured by an authorized administrator.</p>}
          {requestType === "TRIP_BASED" && !price && <p className="mt-2 text-sm text-amber-700">No applicable organization fuel price exists for this vehicle fuel type.</p>}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="mb-4 text-lg font-semibold">Automatic Calculation Summary</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <ReadOnly label="Base Estimated Fuel Quantity" value={baseQuantity ? `${baseQuantity.toFixed(3)} L` : "0 L"} />
              <ReadOnly label="Reserve Allowance" value={Number.isFinite(reservePercent) ? `${reservePercent}%` : "0%"} />
              <ReadOnly label="Reserve Fuel Quantity" value={reserveQuantity ? `${reserveQuantity.toFixed(3)} L` : "0 L"} />
              <ReadOnly label="Final Estimated Fuel Quantity" value={tripEstimatedQuantity ? `${tripEstimatedQuantity.toFixed(3)} L` : "0 L"} />
              <ReadOnly label="Requested Quantity" value={quantity ? `${Number(quantity).toFixed(3)} L` : "0 L"} />
              <ReadOnly label="Unit Price" value={price ? `${price.currency} ${Number(price.pricePerLiter).toFixed(4)} per litre` : "No price configured"} />
              <ReadOnly label="Estimated Total Cost" value={estimatedTotal !== null ? `${price?.currency ?? ""} ${estimatedTotal.toFixed(2)}` : "—"} />
            </div>
            {!price && <p className="mt-3 text-sm text-amber-700">No fuel price configured for this vehicle's fuel type. Please contact an administrator to set up fuel pricing.</p>}
          </section>
        </>
      )}

      {requestType && vehicle && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="mb-4 text-lg font-semibold">Request Purpose</h2>
          <textarea name="purpose" rows={3} required minLength={3} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <label className="mt-4 mb-1 block text-xs font-medium">Requested date</label>
          <input name="requestedDate" type="datetime-local" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm sm:w-auto" />
        </section>
      )}

      {requestType && vehicle && (
        <div className="flex justify-end gap-2">
          <Link href="/transport/fuel/requests" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">Cancel</Link>
          <button type="submit" disabled={requestType === "TRIP_BASED" ? !tripCalculationComplete : dailySubmitDisabled} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">Create Fuel Request</button>
        </div>
      )}
    </form>
  );
}

function ReadOnly({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium">{label}</p>
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">{value}</div>
    </div>
  );
}
