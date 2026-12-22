"use client";

import { useEffect, useState } from "react";
import { LocationAutocomplete, type LocationAutocompleteResult } from "./location-autocomplete";

const ETHIOPIA = { code: "ET", name: "Ethiopia" };

export function SmartRouteFields({
  initialOrigin = "",
  initialDestination = "",
}: {
  initialOrigin?: string;
  initialDestination?: string;
}) {
  const [originLocation, setOriginLocation] = useState<LocationAutocompleteResult | null>(null);
  const [destinationLocation, setDestinationLocation] = useState<LocationAutocompleteResult | null>(null);
  const [distance, setDistance] = useState("");
  const [routeStatus, setRouteStatus] = useState("");
  const [isCalculating, setIsCalculating] = useState(false);

  useEffect(() => {
    if (!initialOrigin && !initialDestination) return;

    const resolveInitialLocation = async (
      name: string,
      select: (location: LocationAutocompleteResult) => void,
    ) => {
      if (!name) return;
      try {
        const response = await fetch(
          `/api/v1/locations/search?q=${encodeURIComponent(name)}&limit=20&includeExternal=false&countryCode=ET`,
        );
        const payload = await response.json();
        const results = payload.data?.results as LocationAutocompleteResult[] | undefined;
        const exact = results?.find(
          (location) => location.name.toLowerCase() === name.toLowerCase(),
        );
        if (exact) select(exact);
      } catch {
        // Existing text remains visible, but a location must be re-selected.
      }
    };

    void resolveInitialLocation(initialOrigin, setOriginLocation);
    void resolveInitialLocation(initialDestination, setDestinationLocation);
  }, [initialOrigin, initialDestination]);

  useEffect(() => {
    setDistance("");
    setRouteStatus("");
  }, [originLocation, destinationLocation]);

  useEffect(() => {
    if (!originLocation || !destinationLocation) return;
    if (originLocation.latitude == null || originLocation.longitude == null || destinationLocation.latitude == null || destinationLocation.longitude == null) {
      setRouteStatus("Unable to calculate the route because selected locations do not have coordinates.");
      return;
    }

    const controller = new AbortController();
    setIsCalculating(true);
    setRouteStatus("Calculating route distance...");
    fetch("/api/v1/routes/calculate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        origin: originLocation.name,
        destination: destinationLocation.name,
        originPlaceId: originLocation.placeId,
        destinationPlaceId: destinationLocation.placeId,
        originLat: originLocation.latitude,
        originLng: originLocation.longitude,
        destLat: destinationLocation.latitude,
        destLng: destinationLocation.longitude,
        journeyType: "ONE_WAY",
      }),
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok || !payload.ok) throw new Error(payload.error ?? "Unable to calculate the route.");
        const route = payload.data;
        setDistance(String(route.totalDistanceKm));
        setRouteStatus("Estimated distance calculated successfully.");
      })
      .catch((error) => {
        if (error.name !== "AbortError") setRouteStatus(error.message || "Unable to calculate the route.");
      })
      .finally(() => setIsCalculating(false));
    return () => controller.abort();
  }, [originLocation, destinationLocation]);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700">Departure Country *</label>
          <input readOnly value="Ethiopia (ET)" className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm" />
        </div>
        <LocationAutocomplete
          value={initialOrigin}
          label="Departure Location"
          placeholder="Search departure location..."
          required
          includeExternal={false}
          countryCode={ETHIOPIA.code}
          onChange={() => setOriginLocation(null)}
          onSelect={(location) => setOriginLocation(location)}
        />
      </div>
      <div className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700">Destination Country *</label>
          <input readOnly value="Ethiopia (ET)" className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm" />
        </div>
        <LocationAutocomplete
          value={initialDestination}
          label="Destination Location"
          placeholder="Search destination location..."
          required
          includeExternal={false}
          countryCode={ETHIOPIA.code}
          onChange={() => setDestinationLocation(null)}
          onSelect={(location) => setDestinationLocation(location)}
        />
      </div>

      <input type="hidden" name="originCountryName" value={ETHIOPIA.name} />
      <input type="hidden" name="originCountryCode" value={ETHIOPIA.code} />
      <input type="hidden" name="origin" value={originLocation?.name ?? initialOrigin} />
      <input type="hidden" name="originPlaceId" value={originLocation?.placeId ?? originLocation?.id ?? ""} />
      <input type="hidden" name="originLat" value={originLocation?.latitude ?? ""} />
      <input type="hidden" name="originLng" value={originLocation?.longitude ?? ""} />
      <input type="hidden" name="destinationCountryName" value={ETHIOPIA.name} />
      <input type="hidden" name="destinationCountryCode" value={ETHIOPIA.code} />
      <input type="hidden" name="destination" value={destinationLocation?.name ?? initialDestination} />
      <input type="hidden" name="destinationPlaceId" value={destinationLocation?.placeId ?? destinationLocation?.id ?? ""} />
      <input type="hidden" name="destLat" value={destinationLocation?.latitude ?? ""} />
      <input type="hidden" name="destLng" value={destinationLocation?.longitude ?? ""} />
      <input type="hidden" name="estimatedDistanceKm" value={distance} />
      <input type="hidden" name="distanceSource" value={distance ? "MAP_CALCULATED" : ""} />
      <input type="hidden" name="routeProvider" value={distance ? "OSRM" : ""} />

      <div className="sm:col-span-2">
        <label className="block text-xs font-semibold text-slate-700">Estimated Distance (KM)</label>
        <input
          readOnly
          value={isCalculating ? "Calculating..." : distance}
          placeholder="Calculated automatically"
          className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm"
        />
        <p className="mt-1 text-xs text-slate-600" role="status">
          {isCalculating ? "Calculating route distance..." : routeStatus}
        </p>
      </div>
    </div>
  );
}
