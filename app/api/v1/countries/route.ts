import { NextRequest } from "next/server";
import { COUNTRIES } from "@/lib/locations/countries";
import { jsonError, jsonSuccess } from "@/lib/driver-trip/api-response";

export const dynamic = "force-dynamic";

function normalize(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function levenshtein(a: string, b: string) {
  const rows = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = rows[0];
    rows[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temporary = rows[j];
      rows[j] = Math.min(rows[j] + 1, rows[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = temporary;
    }
  }
  return rows[b.length];
}

export async function GET(req: NextRequest) {
  try {
    const query = normalize(req.nextUrl.searchParams.get("q")?.trim() ?? "");
    if (!query) return jsonSuccess(COUNTRIES);

    const matches = COUNTRIES.map((country) => {
      const name = normalize(country.name);
      const starts = name.startsWith(query);
      const includes = name.includes(query);
      const distance = levenshtein(query, name.slice(0, Math.max(query.length, 8)));
      return { country, score: starts ? 0 : includes ? 1 : distance };
    })
      .filter(({ country, score }) => score <= (query.length >= 4 ? 3 : 1) || normalize(country.name).includes(query))
      .sort((a, b) => a.score - b.score || a.country.name.localeCompare(b.country.name))
      .slice(0, 20)
      .map(({ country }) => country);

    return jsonSuccess(matches);
  } catch (err) {
    return jsonError(err);
  }
}
