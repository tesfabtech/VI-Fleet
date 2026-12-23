"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface LocationAutocompleteResult {
  id: string;
  name: string;
  displayName: string;
  region: string | null;
  zone: string | null;
  countryCode: string;
  latitude: number | null;
  longitude: number | null;
  placeId: string | null;
  locationType: string;
  isActive: boolean;
  dataSource: "predefined" | "organization" | "external";
  organizationId: string | null;
}

interface LocationAutocompleteProps {
  value?: string;
  onSelect: (location: LocationAutocompleteResult) => void;
  onChange?: (value: string) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  limit?: number;
  includeExternal?: boolean;
  locationType?: string;
  className?: string;
  countryCode?: string;
}

const DATA_SOURCE_BADGE: Record<string, string> = {
  predefined: "bg-blue-50 text-blue-700 border-blue-100 text-[10px]",
  organization: "bg-emerald-50 text-emerald-700 border-emerald-100 text-[10px]",
  external: "bg-purple-50 text-purple-700 border-purple-100 text-[10px]",
};

const LOCATION_TYPE_LABEL: Record<string, string> = {
  REGION: "Region",
  ZONE: "Zone",
  CITY: "City",
  TOWN: "Town",
  DESTINATION: "Destination",
  DEPOT: "Depot",
  OFFICE: "Office",
  WAREHOUSE: "Warehouse",
  PROJECT_SITE: "Project Site",
  OTHER: "Other",
};

export function LocationAutocomplete({
  value = "",
  onSelect,
  onChange,
  label,
  placeholder = "Search location...",
  disabled = false,
  required = false,
  error,
  limit = 10,
  includeExternal = false,
  locationType,
  className = "",
  countryCode,
}: LocationAutocompleteProps) {
  const [query, setQuery] = useState(value);
  const [results, setResults] = useState<LocationAutocompleteResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const highlightedIndexRef = useRef(-1);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setQuery(value);
  }, [value]);

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = e.target.value;
      setQuery(next);
      onChange?.(next);

      if (debounceRef.current) clearTimeout(debounceRef.current);

      if (next.trim().length < 2) {
        setResults([]);
        setIsOpen(false);
        return;
      }

      setIsLoading(true);
      debounceRef.current = setTimeout(async () => {
        try {
          const res = await fetch(
            `/api/v1/locations/search?q=${encodeURIComponent(next)}&limit=${limit}&includeExternal=${includeExternal}&locationType=${locationType ?? ""}&countryCode=${countryCode ?? ""}`,
          );
          if (!res.ok) {
            setResults([]);
            setIsOpen(false);
            return;
          }
          const data = await res.json();
          if (data.ok && Array.isArray(data.data?.results)) {
            setResults(data.data.results);
            setIsOpen(data.data.results.length > 0);
          } else {
            setResults([]);
            setIsOpen(false);
          }
        } catch {
          setResults([]);
          setIsOpen(false);
        } finally {
          setIsLoading(false);
        }
      }, 250);
    },
    [limit, includeExternal, locationType, countryCode, onChange],
  );

  const handleSelect = useCallback(
    (location: LocationAutocompleteResult) => {
      setQuery(location.name);
      setResults([]);
      setIsOpen(false);
      setIsLoading(false);
      highlightedIndexRef.current = -1;
      onSelect(location);
    },
    [onSelect],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (results.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        highlightedIndexRef.current = Math.min(
          highlightedIndexRef.current + 1,
          results.length - 1,
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        highlightedIndexRef.current = Math.max(
          highlightedIndexRef.current - 1,
          -1,
        );
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (highlightedIndexRef.current >= 0) {
          handleSelect(results[highlightedIndexRef.current]);
        }
      } else if (e.key === "Escape") {
        setIsOpen(false);
        highlightedIndexRef.current = -1;
      }
    },
    [results, handleSelect],
  );

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        inputRef.current &&
        !inputRef.current.contains(e.target as Node) &&
        listRef.current &&
        !listRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
        highlightedIndexRef.current = -1;
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className={`relative w-full ${className}`}>
      {label && (
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          {label}{required ? " *" : ""}
        </label>
      )}
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={handleInputChange}
          onFocus={() => {
            if (query.trim().length >= 2 && results.length > 0) {
              setIsOpen(true);
            }
          }}
          onBlur={() => {
            // Small delay to allow click events on dropdown items
            setTimeout(() => setIsOpen(false), 150);
          }}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder={placeholder}
          required={required}
          className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 disabled:bg-slate-50 disabled:text-slate-500 ${isLoading ? "bg-slate-100" : ""} ${error ? "border-rose-300 focus:border-rose-600 focus:ring-1 focus:ring-rose-600" : "border-slate-300"}`}
        />
        {isLoading && (
          <span className="absolute right-3 top-1/2 -mt-2.5 text-xs text-blue-600 animate-pulse">
            Searching…
          </span>
        )}
      </div>

      {isOpen && results.length > 0 && (
        <ul
          ref={listRef}
          className="absolute z-50 mt-1 w-full max-h-60 rounded-xl border border-slate-200 bg-white shadow-lg overflow-y-auto text-sm"
        >
          {results.map((location, index) => {
            const isHighlighted = index === highlightedIndexRef.current;
            const coords =
              location.latitude !== null && location.longitude !== null
                ? ` ${location.latitude.toFixed(4)}, ${location.longitude.toFixed(4)}`
                : "";
            const subtitleParts = [
              location.region,
              location.zone,
              "Ethiopia",
            ].filter(Boolean);
            if (coords.trim()) subtitleParts.push(coords.trim());
            return (
              <li
                key={`${location.id}-${index}`}
                onClick={() => handleSelect(location)}
                onMouseEnter={() => {
                  highlightedIndexRef.current = index;
                }}
                className={`flex items-center justify-between px-3 py-2 cursor-pointer border-b border-slate-50 last:border-0 ${
                  isHighlighted
                    ? "bg-blue-50 text-blue-900"
                    : "text-slate-700 hover:bg-slate-50"
                }`}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold truncate">
                      {location.name}
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 ${DATA_SOURCE_BADGE[location.dataSource] || DATA_SOURCE_BADGE.predefined}`}
                    >
                      {location.dataSource}
                    </span>
                  </div>
                  {subtitleParts.length > 0 && (
                    <p className="text-[10px] text-slate-500 truncate">
                      {subtitleParts.join(" • ")}
                    </p>
                  )}
                </div>
                <span className="text-[10px] font-medium text-slate-400">
                  {LOCATION_TYPE_LABEL[location.locationType] || location.locationType}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {error && (
        <p className="mt-1 text-xs font-medium text-rose-700">{error}</p>
      )}
    </div>
  );
}
