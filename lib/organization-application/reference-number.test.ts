import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  APPLICATION_NUMBER_ALPHABET,
  generateApplicationNumber,
  isValidApplicationNumberFormat,
  normalizeApplicationNumber,
} from "./reference-number";

const AMBIGUOUS_CHARS = ["0", "O", "1", "I", "L"];

test("generateApplicationNumber follows VF-ORG-<YEAR>-<8_CHARS> and excludes ambiguous characters", () => {
  for (const ch of AMBIGUOUS_CHARS) {
    assert.equal(
      APPLICATION_NUMBER_ALPHABET.includes(ch),
      false,
      `Alphabet must exclude ambiguous character ${ch}`,
    );
  }

  const ref = generateApplicationNumber(2026);
  assert.match(ref, /^VF-ORG-2026-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
  assert.equal(isValidApplicationNumberFormat(ref), true);
  assert.throws(() => generateApplicationNumber(999), RangeError);
});

test("generateApplicationNumber produces 1,000 unique values using crypto.randomBytes", async () => {
  const src = await fs.readFile(
    path.join(
      process.cwd(),
      "lib/organization-application/reference-number.ts",
    ),
    "utf8",
  );
  assert.ok(src.includes("randomBytes"));
  assert.equal(src.includes("Math.random"), false);

  const generated = new Set<string>();
  for (let i = 0; i < 1000; i++) {
    const ref = generateApplicationNumber(2026);
    assert.equal(isValidApplicationNumberFormat(ref), true);
    generated.add(ref);
  }

  assert.equal(generated.size, 1000);
});

test("normalizeApplicationNumber trims whitespace and uppercases input", () => {
  assert.equal(
    normalizeApplicationNumber("  vf-org-2026-abcd2345 \n"),
    "VF-ORG-2026-ABCD2345",
  );
  assert.equal(normalizeApplicationNumber("   "), "");
});

test("isValidApplicationNumberFormat rejects invalid or ambiguous references", () => {
  assert.equal(isValidApplicationNumberFormat("VF-ORG-2026-ABCD2345"), true);
  assert.equal(isValidApplicationNumberFormat("vf-org-2026-abcd2345"), false);
  assert.equal(isValidApplicationNumberFormat("VF-ORG-2026-ABCD234O"), false);
  assert.equal(isValidApplicationNumberFormat("VF-ORG-2026-ABCD2340"), false);
  assert.equal(isValidApplicationNumberFormat("VF-ORG-2026-ABCD2341"), false);
  assert.equal(isValidApplicationNumberFormat("VF-ORG-2026-ABCD234I"), false);
  assert.equal(isValidApplicationNumberFormat("VF-ORG-2026-ABCD234L"), false);
  assert.equal(isValidApplicationNumberFormat("VF-ORG-2026-ABCD234"), false);
  assert.equal(isValidApplicationNumberFormat("VF-ORG-2026-ABCD23456"), false);
  assert.equal(isValidApplicationNumberFormat("ORG-2026-ABCD2345"), false);
  assert.equal(isValidApplicationNumberFormat(""), false);
});
