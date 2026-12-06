import crypto from "crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import Organisation from "../models/organisation.model.js";
import StockItem, {
  LOW_STOCK_AT,
  STALE_AFTER_HOURS,
} from "../models/stockItem.model.js";
import HoldRequest, { HOLD_HOURS } from "../models/holdRequest.model.js";

const s = (v) => (typeof v === "string" ? v.trim() : "");
const escapeRegex = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const bad = (res, code, message) => res.status(code).json({ message });
const fail500 = (res, err) => {
  console.error(err);
  res.status(500).json({ message: "Something went wrong" });
};

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
const makeCode = () =>
  "MV-" +
  Array.from(
    { length: 6 },
    () => ALPHABET[crypto.randomInt(ALPHABET.length)],
  ).join("");

// ---- Hospital: search every verified pharmacy's live stock ----
export async function searchStock(req, res) {
  try {
    const q = s(req.query.q);
    if (q.length < 2) return bad(res, 400, "Type at least 2 letters");

    const pharmacies = await Organisation.find({
      type: "pharmacy",
      status: "approved",
    })
      .select("name phone address")
      .lean();
    const byId = new Map(pharmacies.map((p) => [String(p._id), p]));

    const rx = new RegExp(escapeRegex(q), "i");
    const items = await StockItem.find({
      organisation: { $in: [...byId.keys()] },
      quantity: { $gt: 0 },
      batchExpiry: { $gt: new Date() }, // expired stock is hidden automatically
      $or: [{ genericName: rx }, { brandName: rx }],
    })
      .sort({ lastConfirmedAt: -1 })
      .limit(50)
      .lean();

    const stale = Date.now() - STALE_AFTER_HOURS * 3600 * 1000;
    res.json(
      items.map((i) => {
        const p = byId.get(String(i.organisation));
        return {
          stockItemId: i._id,
          medicine: {
            genericName: i.genericName,
            brandName: i.brandName,
            strength: i.strength,
            form: i.form,
          },
          quantity: i.quantity,
          lowStock: i.quantity <= LOW_STOCK_AT,
          priceNaira: i.priceNaira,
          lastConfirmedAt: i.lastConfirmedAt,
          callToConfirm: i.lastConfirmedAt.getTime() < stale,
          pharmacy: {
            id: p._id,
            name: p.name,
            phone: p.phone,
            state: p.address.state,
            lga: p.address.lga,
          },
        };
      }),
    );
  } catch (err) {
    fail500(res, err);
  }
}

// ---- Hospital: place a hold. The PIN is chosen by the patient and never returned ----
export async function createHold(req, res) {
  try {
    const b = req.body;
    if (!mongoose.isValidObjectId(b.stockItemId))
      return bad(res, 400, "Invalid stockItemId");
    if (!Number.isInteger(b.quantity) || b.quantity < 1)
      return bad(res, 400, "Quantity must be a whole number, 1 or more");
    if (!s(b.patientName)) return bad(res, 400, "patientName is required");
    if (!/^\d{4,6}$/.test(s(b.pin)))
      return bad(res, 400, "PIN must be 4 to 6 digits");

    const item = await StockItem.findById(b.stockItemId);
    if (!item || item.quantity < b.quantity || item.batchExpiry <= new Date()) {
      return bad(
        res,
        409,
        "This medicine is no longer available in that quantity",
      );
    }
    const pharmacy = await Organisation.findOne({
      _id: item.organisation,
      type: "pharmacy",
      status: "approved",
    }).select("_id");
    if (!pharmacy) return bad(res, 409, "That pharmacy is not available");

    const hold = await HoldRequest.create({
      hospital: req.orgId,
      pharmacy: pharmacy._id,
      requestedBy: req.user._id,
      stockItem: item._id,
      medicine: {
        genericName: item.genericName,
        brandName: item.brandName,
        strength: item.strength,
        form: item.form,
        priceNaira: item.priceNaira,
      },
      quantity: b.quantity,
      patientName: s(b.patientName),
      patientPhone: s(b.patientPhone),
      code: makeCode(),
      pinHash: await bcrypt.hash(s(b.pin), 10),
    });
    res
      .status(201)
      .json({ id: hold._id, code: hold.code, status: hold.status });
  } catch (err) {
    fail500(res, err);
  }
}

// Confirmed holds past their time go back on the shelf
async function sweepExpired(filter) {
  const stale = await HoldRequest.find({
    ...filter,
    status: "confirmed",
    expiresAt: { $lt: new Date() },
  }).select("_id");
  for (const { _id } of stale) {
    const old = await HoldRequest.findOneAndUpdate(
      { _id, status: "confirmed" },
      { status: "expired" },
    );
    if (old)
      await StockItem.updateOne(
        { _id: old.stockItem },
        { $inc: { quantity: old.quantity } },
      );
  }
}

// ---- Both sides: list ----
export async function listHolds(req, res) {
  try {
    const mine =
      req.orgType === "hospital"
        ? { hospital: req.orgId }
        : { pharmacy: req.orgId };
    await sweepExpired(mine);

    const status = s(req.query.status);
    const query = { ...mine };
    if (status) {
      if (!HoldRequest.schema.path("status").enumValues.includes(status))
        return bad(res, 400, "Invalid status");
      query.status = status;
    }
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 50);

    // Pharmacies must never see the code, only hospitals can
    const hide = req.orgType === "pharmacy" ? "-pinHash -code" : "-pinHash";
    const [holds, total, pending] = await Promise.all([
      HoldRequest.find(query)
        .select(hide)
        .populate("hospital pharmacy", "name phone")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      HoldRequest.countDocuments(query),
      HoldRequest.countDocuments({ ...mine, status: "requested" }), // the badge on the "Hold requests" tab
    ]);
    res.json({
      pendingCount: pending,
      holds,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    fail500(res, err);
  }
}

const validId = (req, res) => {
  if (mongoose.isValidObjectId(req.params.id)) return true;
  bad(res, 400, "Invalid id");
  return false;
};

// ---- Pharmacy: accept (reserves the stock) ----
export async function acceptHold(req, res) {
  try {
    if (!validId(req, res)) return;
    // Claim first, so two clicks can never reserve twice
    const hold = await HoldRequest.findOneAndUpdate(
      { _id: req.params.id, pharmacy: req.orgId, status: "requested" },
      {
        status: "confirmed",
        expiresAt: new Date(Date.now() + HOLD_HOURS * 3600 * 1000),
      },
      { new: true },
    ).select("-pinHash -code");
    if (!hold)
      return bad(res, 409, "This request is no longer waiting for a reply");

    const reserved = await StockItem.updateOne(
      {
        _id: hold.stockItem,
        organisation: req.orgId,
        quantity: { $gte: hold.quantity },
      },
      { $inc: { quantity: -hold.quantity } },
    );
    if (!reserved.modifiedCount) {
      await HoldRequest.updateOne(
        { _id: hold._id },
        { status: "requested", expiresAt: null },
      );
      return bad(
        res,
        409,
        "Not enough stock left. Update your quantity first.",
      );
    }
    res.json(hold);
  } catch (err) {
    fail500(res, err);
  }
}

export async function declineHold(req, res) {
  try {
    if (!validId(req, res)) return;
    if (!s(req.body.note)) return bad(res, 400, "A reason is required");
    const hold = await HoldRequest.findOneAndUpdate(
      { _id: req.params.id, pharmacy: req.orgId, status: "requested" },
      { status: "declined", note: s(req.body.note) },
      { new: true },
    ).select("-pinHash -code");
    if (!hold)
      return bad(res, 409, "This request is no longer waiting for a reply");
    res.json(hold);
  } catch (err) {
    fail500(res, err);
  }
}

// ---- Hospital: cancel (puts reserved stock back) ----
export async function cancelHold(req, res) {
  try {
    if (!validId(req, res)) return;
    const before = await HoldRequest.findOneAndUpdate(
      {
        _id: req.params.id,
        hospital: req.orgId,
        status: { $in: ["requested", "confirmed"] },
      },
      { status: "cancelled" }, // returns the document as it was before
    );
    if (!before) return bad(res, 409, "This hold can no longer be cancelled");
    if (before.status === "confirmed") {
      await StockItem.updateOne(
        { _id: before.stockItem },
        { $inc: { quantity: before.quantity } },
      );
    }
    res.json({ id: before._id, status: "cancelled" });
  } catch (err) {
    fail500(res, err);
  }
}

// ---- Pharmacy: hand over. Needs code + PIN + photo ID ticked ----
export async function collectHold(req, res) {
  try {
    if (!validId(req, res)) return;
    const { code, pin, idChecked } = req.body;
    if (typeof code !== "string" || typeof pin !== "string")
      return bad(res, 400, "Code and PIN are required");
    if (idChecked !== true)
      return bad(res, 400, "Confirm you've checked the patient's photo ID");

    await sweepExpired({ pharmacy: req.orgId });
    const hold = await HoldRequest.findOne({
      _id: req.params.id,
      pharmacy: req.orgId,
      status: "confirmed",
    }).select("+pinHash");
    if (!hold) return bad(res, 409, "This hold is not ready for collection");
    if (hold.failedAttempts >= 5)
      return bad(
        res,
        429,
        "Too many wrong attempts. Ask the hospital to cancel and re-issue.",
      );

    const ok =
      hold.code === code.trim().toUpperCase() &&
      (await bcrypt.compare(pin.trim(), hold.pinHash));
    if (!ok) {
      await HoldRequest.updateOne(
        { _id: hold._id },
        { $inc: { failedAttempts: 1 } },
      );
      return bad(res, 401, "Code or PIN is incorrect");
    }

    const done = await HoldRequest.findOneAndUpdate(
      { _id: hold._id, status: "confirmed" },
      {
        status: "collected",
        collectedAt: new Date(),
        collectedBy: req.user._id,
      },
      { new: true },
    ).select("-pinHash -code");
    if (!done) return bad(res, 409, "This hold is not ready for collection");
    res.json(done);
  } catch (err) {
    fail500(res, err);
  }
}
