import mongoose from "mongoose";
import StockItem, {
  LOW_STOCK_AT,
  STALE_AFTER_HOURS,
} from "../models/stockItem.model.js";

const s = (v) => (typeof v === "string" ? v.trim() : "");
const escapeRegex = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const staleBefore = () =>
  new Date(Date.now() - STALE_AFTER_HOURS * 60 * 60 * 1000);

// Status is calculated, never stored
const present = (i) => ({
  id: i._id,
  genericName: i.genericName,
  brandName: i.brandName,
  strength: i.strength,
  form: i.form,
  nafdacNumber: i.nafdacNumber,
  batchExpiry: i.batchExpiry,
  quantity: i.quantity,
  priceNaira: i.priceNaira,
  status:
    i.quantity === 0
      ? "out_of_stock"
      : i.quantity <= LOW_STOCK_AT
        ? "low_stock"
        : "in_stock",
  expired: i.batchExpiry <= new Date(),
  needsConfirming: i.lastConfirmedAt < staleBefore(),
  lastConfirmedAt: i.lastConfirmedAt,
});

const FILTERS = {
  all: {},
  in_stock: { quantity: { $gt: LOW_STOCK_AT } },
  low_stock: { quantity: { $gt: 0, $lte: LOW_STOCK_AT } },
  out_of_stock: { quantity: 0 },
};

export async function listStock(req, res) {
  try {
    const filter =
      typeof req.query.filter === "string" ? req.query.filter : "all";
    if (!FILTERS[filter])
      return res.status(400).json({ message: "Invalid filter" });

    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 8, 1), 50);
    const search = s(req.query.search);

    const base = { organisation: req.orgId };
    const query = { ...base, ...FILTERS[filter] };
    if (search) {
      const rx = new RegExp(escapeRegex(search), "i");
      query.$or = [{ genericName: rx }, { brandName: rx }];
    }

    const [
      items,
      total,
      listed,
      inStock,
      lowStock,
      outOfStock,
      needConfirming,
    ] = await Promise.all([
      StockItem.find(query)
        .sort({ genericName: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      StockItem.countDocuments(query),
      StockItem.countDocuments(base),
      StockItem.countDocuments({ ...base, ...FILTERS.in_stock }),
      StockItem.countDocuments({ ...base, ...FILTERS.low_stock }),
      StockItem.countDocuments({ ...base, ...FILTERS.out_of_stock }),
      StockItem.countDocuments({
        ...base,
        lastConfirmedAt: { $lt: staleBefore() },
      }),
    ]);

    res.json({
      stats: { listed, needConfirming },
      counts: {
        all: listed,
        in_stock: inStock,
        low_stock: lowStock,
        out_of_stock: outOfStock,
      },
      items: items.map(present),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Something went wrong" });
  }
}

const checkQuantity = (v) =>
  Number.isInteger(v) && v >= 0
    ? null
    : "Quantity must be a whole number, 0 or more";
const checkPrice = (v) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0
    ? null
    : "Price must be a number, 0 or more";

export async function addStock(req, res) {
  try {
    const b = req.body;
    for (const k of [
      "genericName",
      "strength",
      "form",
      "nafdacNumber",
      "batchExpiry",
    ]) {
      if (!s(b[k]))
        return res.status(400).json({ message: `${k} is required` });
    }
    const expiry = new Date(s(b.batchExpiry));
    if (Number.isNaN(expiry.getTime()))
      return res
        .status(400)
        .json({ message: "batchExpiry is not a valid date" });
    if (expiry <= new Date())
      return res
        .status(400)
        .json({ message: "This batch has already expired" });

    const err = checkQuantity(b.quantity) || checkPrice(b.priceNaira);
    if (err) return res.status(400).json({ message: err });

    const item = await StockItem.create({
      organisation: req.orgId,
      genericName: s(b.genericName),
      brandName: s(b.brandName),
      strength: s(b.strength),
      form: s(b.form),
      nafdacNumber: s(b.nafdacNumber),
      batchExpiry: expiry,
      quantity: b.quantity,
      priceNaira: b.priceNaira,
    });
    res.status(201).json(present(item));
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        message: "This medicine is already in your stock. Edit it instead.",
      });
    }
    if (err.name === "ValidationError")
      return res.status(400).json({ message: err.message });
    console.error(err);
    res.status(500).json({ message: "Something went wrong" });
  }
}

export async function updateStock(req, res) {
  try {
    if (!mongoose.isValidObjectId(req.params.id))
      return res.status(400).json({ message: "Invalid id" });
    const item = await StockItem.findOne({
      _id: req.params.id,
      organisation: req.orgId,
    });
    if (!item) return res.status(404).json({ message: "Medicine not found" });

    const b = req.body;
    let changedNumbers = false;

    if (b.quantity !== undefined) {
      const err = checkQuantity(b.quantity);
      if (err) return res.status(400).json({ message: err });
      item.quantity = b.quantity;
      changedNumbers = true;
    }
    if (b.priceNaira !== undefined) {
      const err = checkPrice(b.priceNaira);
      if (err) return res.status(400).json({ message: err });
      item.priceNaira = b.priceNaira;
      changedNumbers = true;
    }
    for (const k of [
      "genericName",
      "brandName",
      "strength",
      "form",
      "nafdacNumber",
    ]) {
      if (typeof b[k] === "string" && (s(b[k]) || k === "brandName"))
        item[k] = s(b[k]);
    }
    if (b.batchExpiry !== undefined) {
      const expiry = new Date(s(b.batchExpiry));
      if (Number.isNaN(expiry.getTime()))
        return res
          .status(400)
          .json({ message: "batchExpiry is not a valid date" });
      item.batchExpiry = expiry;
    }

    // Changing quantity or price counts as checking the shelf
    if (changedNumbers) item.lastConfirmedAt = new Date();

    await item.save(); // save (not update) so matchKey is rebuilt
    res.json(present(item));
  } catch (err) {
    if (err.code === 11000)
      return res
        .status(409)
        .json({ message: "Another listing already matches this medicine" });
    if (err.name === "ValidationError")
      return res.status(400).json({ message: err.message });
    console.error(err);
    res.status(500).json({ message: "Something went wrong" });
  }
}

export async function removeStock(req, res) {
  try {
    if (!mongoose.isValidObjectId(req.params.id))
      return res.status(400).json({ message: "Invalid id" });
    const result = await StockItem.deleteOne({
      _id: req.params.id,
      organisation: req.orgId,
    });
    if (!result.deletedCount)
      return res.status(404).json({ message: "Medicine not found" });
    res.json({ message: "Removed" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Something went wrong" });
  }
}

// "Confirm all as current"
export async function confirmAll(req, res) {
  try {
    const result = await StockItem.updateMany(
      { organisation: req.orgId },
      { lastConfirmedAt: new Date() },
    );
    res.json({ confirmed: result.modifiedCount });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Something went wrong" });
  }
}
