import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const PRIVATE_INPUT_ROOT = path.resolve("private/athlete-imports");
const RESERVED_SYNTHETIC_FIXTURE = path.resolve("tests/fixtures/synthetic-athletes.json");
const ALLOWED_GENDERS = new Set(["male", "female"]);

function requiredText(value, label) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${label} is required`);
  }
  return value.trim();
}

export function validateAthletes(input) {
  if (!Array.isArray(input) || input.length === 0) {
    throw new Error("input must contain at least one athlete");
  }

  const normalizedAddresses = new Set();
  return input.map((raw) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("every athlete must be an object");
    }
    const email = requiredText(raw.email, "normalized address").toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      throw new Error("normalized address is invalid");
    }
    if (normalizedAddresses.has(email)) {
      throw new Error("duplicate normalized address");
    }
    normalizedAddresses.add(email);

    const fullNameEn = requiredText(raw.full_name_en, "English name");
    const fullNameAr = requiredText(raw.full_name_ar, "Arabic name");
    const gender = requiredText(raw.gender, "authoritative gender").toLowerCase();
    if (!ALLOWED_GENDERS.has(gender)) {
      throw new Error("authoritative gender must be male or female");
    }

    const optionalText = (value, label) => {
      if (value === undefined || value === null || value === "") return null;
      if (typeof value !== "string") throw new Error(`${label} must be text`);
      return value.trim() || null;
    };

    return {
      email,
      full_name_en: fullNameEn,
      full_name_ar: fullNameAr,
      gender,
      athlete_number: optionalText(raw.athlete_number, "optional identifier"),
      phone: optionalText(raw.phone, "optional phone"),
    };
  });
}

export function summarizeAthletes(rows) {
  return {
    total: rows.length,
    male: rows.filter((row) => row.gender === "male").length,
    female: rows.filter((row) => row.gender === "female").length,
    withOptionalIdentifier: rows.filter((row) => row.athlete_number !== null).length,
  };
}

function aggregateLine(mode, summary) {
  return [
    `ATHLETE_IMPORT_${mode}`,
    `total=${summary.total}`,
    `male=${summary.male}`,
    `female=${summary.female}`,
    `with_optional_identifier=${summary.withOptionalIdentifier}`,
  ].join(" ");
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const fileArg = args.find((arg) => !arg.startsWith("--"));
  if (!fileArg) throw new Error("provide an input file under private/athlete-imports");

  const inputPath = path.resolve(fileArg);
  const relative = path.relative(PRIVATE_INPUT_ROOT, inputPath);
  if ((relative.startsWith("..") || path.isAbsolute(relative))
      && inputPath !== RESERVED_SYNTHETIC_FIXTURE) {
    throw new Error("input must be under the ignored private athlete-import directory");
  }

  const parsed = JSON.parse(await readFile(inputPath, "utf8"));
  const rows = validateAthletes(parsed);
  const summary = summarizeAthletes(rows);
  console.log(aggregateLine(apply ? "PREFLIGHT" : "DRY_RUN", summary));
  if (!apply) return;

  const batchArg = args.find((arg) => arg.startsWith("--batch="))?.slice("--batch=".length);
  if (!batchArg || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(batchArg)) {
    throw new Error("--batch=<uuid> is required for an idempotent apply");
  }
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("server-only Supabase environment is required");

  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.rpc("admin_import_athlete_batch", {
    p_batch_id: batchArg,
    p_rows: rows,
  });
  if (error) throw new Error("transactional import failed");
  const result = Array.isArray(data) ? data[0] : data;
  const applied = Number(result?.applied_count);
  if (!Number.isInteger(applied) || applied !== summary.total) {
    throw new Error("transactional import aggregate mismatch");
  }
  console.log(`ATHLETE_IMPORT_APPLIED total=${applied}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(`ATHLETE_IMPORT_FAILED reason=${error instanceof Error ? error.message : "unknown"}`);
    process.exitCode = 1;
  });
}
