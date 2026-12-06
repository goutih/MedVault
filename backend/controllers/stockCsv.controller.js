import { parse } from "csv-parse/sync";
import StockItem from "../models/stockItem.model.js";

const COLUMNS = [
  "genericName",
  "brandName",
  "strength",
  "form",
  "nafdacNumber",
  "batchExpiry",
  "quantity",
  "priceNaira",
];
const MAX_ROWS = 1000;

const makeKey = (g, b, st, f) =>
  [g, b, st, f].map((v) => (v || "").trim().toLowerCase()).join("|");

export function template(req, res) {
  res.type("text/csv");
  res.setHeader(
    "Content-Disposition",
    'attachment; filename="stock-template.csv"',
  );
  res.send(
    COLUMNS.join(",") +
      "\nRiluzole,Rilutek,50 mg,Tablet,A4-1234,2027-12-31,12,48000\n",
  );
}

function validate(r) {
  const t = (v) => (typeof v === "string" ? v.trim() : "");
  for (const k of ["genericName", "strength", "form", "nafdacNumber"]) {
    if (!t(r[k])) return { error: `${k} is required` };
  }
  const qtyRaw = t(r.quantity);
  const qty = qtyRaw === "" ? NaN : Number(qtyRaw);
  if (!Number.isInteger(qty))
    return { error: "Quantity must be a whole number" };
  if (qty < 0) return { error: "Quantity can't be negative" };

  const price = Number(t(r.priceNaira).replace(/[,₦]/g, ""));
  if (t(r.priceNaira) === "" || !Number.isFinite(price))
    return { error: "Price must be a number" };
  if (price < 0) return { error: "Price can't be negative" };

  const expiry = new Date(t(r.batchExpiry));
  if (Number.isNaN(expiry.getTime()))
    return { error: "Expiry date must look like 2027-12-31" };
  if (expiry <= new Date()) return { error: "This batch has already expired" };

  return {
    data: {
      genericName: t(r.genericName),
      brandName: t(r.brandName),
      strength: t(r.strength),
      form: t(r.form),
      nafdacNumber: t(r.nafdacNumber),
      batchExpiry: expiry,
      quantity: qty,
      priceNaira: price,
    },
  };
}

async function analyse(file, orgId) {
  if (!file) throw new Error('Attach a CSV file in the "file" field');
  let records;
  try {
    records = parse(file.buffer, {
      columns: (h) => h.map((x) => x.trim()),
      skip_empty_lines: true,
      trim: true,
      bom: true,
    });
  } catch {
    throw new Error("Could not read this file as CSV");
  }
  if (!records.length) throw new Error("The file has no rows");
  if (records.length > MAX_ROWS)
    throw new Error(`Maximum ${MAX_ROWS} rows per upload`);
  const missing = COLUMNS.filter(
    (c) => c !== "brandName" && !(c in records[0]),
  );
  if (missing.length) throw new Error(`Missing columns: ${missing.join(", ")}`);

  const rows = records.map((r, i) => {
    const { data, error } = validate(r);
    return {
      row: i + 2,
      data,
      error,
      key:
        data &&
        makeKey(data.genericName, data.brandName, data.strength, data.form),
    };
  });

  const existing = new Set(
    (
      await StockItem.find({
        organisation: orgId,
        matchKey: { $in: rows.filter((r) => r.key).map((r) => r.key) },
      })
        .select("matchKey")
        .lean()
    ).map((i) => i.matchKey),
  );

  const seen = new Map();
  for (const r of rows) {
    if (r.error) {
      r.result = "error";
      continue;
    }
    if (seen.has(r.key)) {
      r.error = `Same medicine as row ${seen.get(r.key)}`;
      r.result = "error";
      continue;
    }
    seen.set(r.key, r.row);
    r.result = existing.has(r.key) ? "updates_existing" : "ready";
  }
  return rows;
}

const summarise = (rows) => ({
  total: rows.length,
  newCount: rows.filter((r) => r.result === "ready").length,
  updateCount: rows.filter((r) => r.result === "updates_existing").length,
  errorCount: rows.filter((r) => r.result === "error").length,
});

export async function previewCsv(req, res) {
  try {
    const rows = await analyse(req.file, req.orgId);
    res.json({
      summary: summarise(rows),
      rows: rows.map(({ row, data, result, error }) => ({
        row,
        result,
        error: error || null,
        medicine: data || null,
      })),
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
}

export async function importCsv(req, res) {
  try {
    const rows = await analyse(req.file, req.orgId);
    const good = rows.filter((r) => r.result !== "error");
    if (!good.length)
      return res.status(400).json({ message: "No valid rows to import" });

    const now = new Date();
    await StockItem.bulkWrite(
      good.map((r) => ({
        updateOne: {
          filter: { organisation: req.orgId, matchKey: r.key },
          update: {
            $set: { ...r.data, lastConfirmedAt: now },
            $setOnInsert: { organisation: req.orgId, matchKey: r.key },
          },
          upsert: true,
        },
      })),
    );
    const s = summarise(rows);
    res.json({
      imported: good.length,
      created: s.newCount,
      updated: s.updateCount,
      skipped: s.errorCount,
    });
  } catch (err) {
    console.error(err);
    res.status(400).json({ message: err.message });
  }
}
