import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  ETHIOPIAN_REGIONS,
  extractRegistrationInput,
  MAX_CITY_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_DOCUMENT_FILE_SIZE_BYTES,
  MAX_EMAIL_LENGTH,
  MAX_ORGANIZATION_NAME_LENGTH,
  MAX_REGION_LENGTH,
  MAX_STREET_ADDRESS_LENGTH,
  organizationRegistrationSchema,
  parseRegistrationInput,
  validateDocumentMeta,
  type RawRegistrationInput,
} from "./validation";

function makeValidRaw(
  overrides: Partial<RawRegistrationInput> = {},
): RawRegistrationInput {
  return {
    organizationName: "  Ethio   Transit   PLC  ",
    organizationType: "PRIVATE_COMPANY",
    website: "https://ethiotransit.com",
    description: "Regional fleet & logistics.",
    contactEmail: "  Admin@EthioTransit.com ",
    phone: "0911234567",
    country: "Ethiopia",
    region: "Addis Ababa",
    city: "  Addis Ababa ",
    streetAddress: "Bole Road 12",
    estimatedFleetSize: "11-50",
    departmentCount: "5",
    ...overrides,
  };
}

test("validation.ts stays pure and framework-free (no server-only, Prisma, or fs)", async () => {
  const src = await fs.readFile(
    path.join(process.cwd(), "lib/organization-application/validation.ts"),
    "utf8",
  );
  assert.equal(src.includes("server-only"), false);
  assert.equal(src.includes("@prisma/client"), false);
  assert.equal(src.includes("node:fs"), false);
});

test("extractRegistrationInput allow-lists ONLY 12 fields and drops injected keys", () => {
  const fd = new FormData();
  fd.set("organizationName", "Acme Fleet");
  fd.set("organizationType", "NGO");
  fd.set("contactEmail", "ops@acme.org");
  fd.set("phone", "0911234567");
  fd.set("country", "Ethiopia");
  fd.set("region", "Oromia");
  fd.set("city", "Adama");
  fd.set("estimatedFleetSize", "1-10");
  // Attempted field injection & non-string values
  fd.set("status", "APPROVED");
  fd.set("reviewedById", "attacker-uuid");
  fd.set("applicationNumber", "VF-ORG-2026-HACKED99");
  fd.set("role", "SYSTEM_ADMINISTRATOR");
  fd.set("previousApplicationId", "00000000-0000-0000-0000-000000000001");
  fd.set(
    "website",
    new File([Buffer.from("x")], "not-string.txt", { type: "text/plain" }),
  );

  const extracted = extractRegistrationInput(fd);
  assert.deepEqual(Object.keys(extracted).sort(), [
    "city",
    "contactEmail",
    "country",
    "departmentCount",
    "description",
    "estimatedFleetSize",
    "organizationName",
    "organizationType",
    "phone",
    "region",
    "streetAddress",
    "website",
  ]);
  assert.equal(extracted.website, "");
  assert.equal("status" in extracted, false);
  assert.equal("reviewedById" in extracted, false);
  assert.equal("applicationNumber" in extracted, false);
  assert.equal("role" in extracted, false);
  assert.equal("previousApplicationId" in extracted, false);
});

test("Valid input normalizes whitespace, Unicode/Amharic names, Ethiopian/international phones, and empty optionals", () => {
  const etRes = parseRegistrationInput(makeValidRaw());
  assert.equal(etRes.success, true);
  if (etRes.success) {
    assert.equal(etRes.data.organizationName, "Ethio Transit PLC");
    assert.equal(etRes.data.contactEmail, "admin@ethiotransit.com");
    assert.equal(etRes.data.phone, "+251911234567");
    assert.equal(etRes.data.country, "Ethiopia");
    assert.equal(etRes.data.region, "Addis Ababa");
    assert.equal(etRes.data.departmentCount, 5);
  }

  // Amharic / Ethiopic script & Ethio telecom 07.. prefix + ET country code
  const amharicRes = parseRegistrationInput(
    makeValidRaw({
      organizationName: "ኢትዮ  ትራንስፖርት   ኃ.የተ.የግ.ማ",
      country: "ET",
      phone: "0712345678",
      region: "south west ethiopia",
      website: "",
      description: "   ",
      streetAddress: "",
      departmentCount: "",
    }),
  );
  assert.equal(amharicRes.success, true);
  if (amharicRes.success) {
    assert.equal(amharicRes.data.organizationName, "ኢትዮ ትራንስፖርት ኃ.የተ.የግ.ማ");
    assert.equal(amharicRes.data.country, "Ethiopia");
    assert.equal(amharicRes.data.phone, "+251712345678");
    assert.equal(amharicRes.data.region, "South West Ethiopia");
    assert.equal(amharicRes.data.website, null);
    assert.equal(amharicRes.data.description, null);
    assert.equal(amharicRes.data.streetAddress, null);
    assert.equal(amharicRes.data.departmentCount, null);
  }

  // International (+1 US) phone + free-text non-Ethiopian region
  const intlRes = parseRegistrationInput(
    makeValidRaw({
      country: "United States",
      phone: "+1 415 555 2671",
      region: "California",
      city: "San Francisco",
    }),
  );
  assert.equal(intlRes.success, true);
  if (intlRes.success) {
    assert.equal(intlRes.data.phone, "+14155552671");
    assert.equal(intlRes.data.region, "California");
  }
});

test("Rejects empty required fields and whitespace-only strings", () => {
  const res = parseRegistrationInput({
    organizationName: "   ",
    organizationType: "",
    website: "",
    description: "",
    contactEmail: "  ",
    phone: "   ",
    country: " ",
    region: "  ",
    city: "   ",
    streetAddress: "",
    estimatedFleetSize: "",
    departmentCount: "",
  });

  assert.equal(res.success, false);
  if (!res.success) {
    assert.ok(res.errors.organizationName);
    assert.ok(res.errors.organizationType);
    assert.ok(res.errors.contactEmail);
    assert.ok(res.errors.phone);
    assert.ok(res.errors.country);
    assert.ok(res.errors.region);
    assert.ok(res.errors.city);
    assert.ok(res.errors.estimatedFleetSize);
  }
});

test("Enforces min, exact max, and max + 1 boundaries across bounded fields", () => {
  const maxEmail254 = `${"u".repeat(64)}@${"a".repeat(60)}.${"b".repeat(60)}.${"c".repeat(63)}.com`;
  assert.equal(maxEmail254.length, MAX_EMAIL_LENGTH);

  const atMax = parseRegistrationInput(
    makeValidRaw({
      organizationName: "A".repeat(MAX_ORGANIZATION_NAME_LENGTH),
      website: `https://${"a".repeat(60)}.${"b".repeat(60)}.${"c".repeat(120)}.com`,
      description: "D".repeat(MAX_DESCRIPTION_LENGTH),
      contactEmail: maxEmail254,
      country: "Kenya",
      phone: "+254712345678",
      region: "R".repeat(MAX_REGION_LENGTH),
      city: "C".repeat(MAX_CITY_LENGTH),
      streetAddress: "S".repeat(MAX_STREET_ADDRESS_LENGTH),
      departmentCount: "0",
    }),
  );
  assert.equal(atMax.success, true);
  if (atMax.success) {
    assert.equal(atMax.data.departmentCount, 0);
  }

  const overMax = parseRegistrationInput(
    makeValidRaw({
      organizationName: "A".repeat(MAX_ORGANIZATION_NAME_LENGTH + 1),
      website: `https://${"a".repeat(MAX_WEBSITE_PAD)}.com`,
      description: "D".repeat(MAX_DESCRIPTION_LENGTH + 1),
      contactEmail: `${"u".repeat(245)}@example.com`,
      country: "Kenya",
      phone: "+254712345678",
      region: "R".repeat(MAX_REGION_LENGTH + 1),
      city: "C".repeat(MAX_CITY_LENGTH + 1),
      streetAddress: "S".repeat(MAX_STREET_ADDRESS_LENGTH + 1),
      departmentCount: "5001",
    }),
  );
  assert.equal(overMax.success, false);
  if (!overMax.success) {
    assert.ok(overMax.errors.organizationName);
    assert.ok(overMax.errors.website);
    assert.ok(overMax.errors.description);
    assert.ok(overMax.errors.contactEmail);
    assert.ok(overMax.errors.region);
    assert.ok(overMax.errors.city);
    assert.ok(overMax.errors.streetAddress);
    assert.ok(overMax.errors.departmentCount);
  }
});

const MAX_WEBSITE_PAD = 250;

test("Rejects wrong departmentCount types (12abc, 12.5, -1) strictly", () => {
  for (const bad of ["12abc", "12.5", "-1", "1e2", "+5"]) {
    const res = parseRegistrationInput(makeValidRaw({ departmentCount: bad }));
    assert.equal(res.success, false, `Expected failure for "${bad}"`);
    if (!res.success) {
      assert.ok(res.errors.departmentCount);
    }
  }
});

test("Rejects invalid formats for email, URLs (javascript/data/ftp/localhost), and phones", () => {
  for (const badEmail of ["plainaddress", "a@b", "a@b.", "a b@c.com"]) {
    const res = parseRegistrationInput(makeValidRaw({ contactEmail: badEmail }));
    assert.equal(res.success, false, `Expected bad email rejected: ${badEmail}`);
    if (!res.success) assert.ok(res.errors.contactEmail);
  }

  for (const badUrl of [
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "ftp://files.example.com",
    "https://localhost/admin",
    "https://intranet",
    "https://user:pass@example.com",
  ]) {
    const res = parseRegistrationInput(makeValidRaw({ website: badUrl }));
    assert.equal(res.success, false, `Expected bad URL rejected: ${badUrl}`);
    if (!res.success) assert.ok(res.errors.website);
  }

  for (const badPhone of ["091122abc", "123", "+251911", "0911223344556677", "abc#def"]) {
    const res = parseRegistrationInput(makeValidRaw({ phone: badPhone }));
    assert.equal(res.success, false, `Expected bad phone rejected: ${badPhone}`);
    if (!res.success) assert.ok(res.errors.phone);
  }
});

test("Rejects manipulated enums, unapproved countries, and non-Ethiopian regions when Ethiopia is selected", () => {
  const badEnum = parseRegistrationInput(
    makeValidRaw({
      organizationType: "SUPER_CORP",
      estimatedFleetSize: "100000",
      country: "Wakanda",
      region: "InvalidETRegion",
    }),
  );
  assert.equal(badEnum.success, false);
  if (!badEnum.success) {
    assert.ok(badEnum.errors.organizationType);
    assert.ok(badEnum.errors.estimatedFleetSize);
    assert.ok(badEnum.errors.country);
  }

  const badEtRegion = parseRegistrationInput(
    makeValidRaw({ country: "Ethiopia", region: "Nairobi" }),
  );
  assert.equal(badEtRegion.success, false);
  if (!badEtRegion.success) {
    assert.ok(badEtRegion.errors.region);
  }

  // Every official Ethiopian region passes
  for (const etRegion of ETHIOPIAN_REGIONS) {
    const ok = organizationRegistrationSchema.safeParse(
      makeValidRaw({ region: etRegion }),
    );
    assert.equal(ok.success, true, `Expected Ethiopian region ${etRegion} to pass`);
  }
});

test("Rejects ASCII control characters in text inputs while allowing normal newlines in description", () => {
  const badControl = parseRegistrationInput(
    makeValidRaw({
      organizationName: "Acme\u0000Corp",
      city: "Addis\u007FAbaba",
      streetAddress: "Road\u001F1",
      description: "Bad\u0007Bell",
    }),
  );
  assert.equal(badControl.success, false);
  if (!badControl.success) {
    assert.ok(badControl.errors.organizationName);
    assert.ok(badControl.errors.city);
    assert.ok(badControl.errors.streetAddress);
    assert.ok(badControl.errors.description);
  }

  const multilineDesc = parseRegistrationInput(
    makeValidRaw({ description: "Line 1\nLine 2\r\n\tIndented" }),
  );
  assert.equal(multilineDesc.success, true);
});

test("validateDocumentMeta checks null, empty, >10 MB, disallowed MIME/extension, and valid files", () => {
  assert.ok(validateDocumentMeta(null));

  const emptyFile = new File([], "empty.pdf", { type: "application/pdf" });
  assert.match(validateDocumentMeta(emptyFile) ?? "", /empty/i);

  const oversizedStub = {
    name: "big.pdf",
    size: MAX_DOCUMENT_FILE_SIZE_BYTES + 1,
    type: "application/pdf",
  } as unknown as File;
  assert.match(validateDocumentMeta(oversizedStub) ?? "", /10 MB/i);

  const disallowedMime = new File([Buffer.from("x")], "script.svg", {
    type: "image/svg+xml",
  });
  assert.match(validateDocumentMeta(disallowedMime) ?? "", /accepted/i);

  const badExt = new File([Buffer.from("x")], "doc.exe", {
    type: "application/pdf",
  });
  assert.match(validateDocumentMeta(badExt) ?? "", /extension/i);

  assert.equal(
    validateDocumentMeta(
      new File([Buffer.from("%PDF-1.4")], "doc.pdf", { type: "application/pdf" }),
    ),
    null,
  );
  assert.equal(
    validateDocumentMeta(
      new File([Buffer.from("png")], "doc.png", { type: "image/png" }),
    ),
    null,
  );
  assert.equal(
    validateDocumentMeta(
      new File([Buffer.from("jpg")], "doc.jpg", { type: "image/jpeg" }),
    ),
    null,
  );
});
