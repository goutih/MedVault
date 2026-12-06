import Organisation from '../models/organisation.model.js'
import mongoose from 'mongoose'
import File from '../models/file.model.js'
import User from '../models/user.model.js'

const STATUSES = ["under_review", "needs_info", "approved", "rejected"];

export async function listOrganisations(req, res) {
  try {
    const status =
      typeof req.query.status === "string" ? req.query.status : "under_review";
    if (!STATUSES.includes(status)) {
      return res.status(400).json({ message: "Invalid status" });
    }

    // Counts for all four tabs in one query
    const grouped = await Organisation.aggregate([
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]);
    const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    for (const g of grouped) counts[g._id] = g.count;

    // Oldest first, so the longest-waiting applicant is at the top
    const organisations = await Organisation.find({ status })
      .select("name type status submittedAt address.state")
      .sort({ submittedAt: 1 })
      .lean();

    res.json({ counts, organisations });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Something went wrong" });
  }
}

export async function getOrganisation(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: "Invalid organisation id" });
    }

    const org = await Organisation.findById(id)
      .populate('reviewedBy', 'name')
      .select('-documents.fileId')
      .lean()

    if (!org) return res.status(404).json({ message: 'Organisation not found' })

    const admin = await User.findOne({ organisation: id, role: 'org_admin' })
      .select('name email phone lockUntil')
      .lean()

    res.json({
      ...org,
      admin: admin && {
        id: admin._id,
        name: admin.name,
        email: admin.email,
        phone: admin.phone,
        locked: !!(admin.lockUntil && admin.lockUntil > new Date()),
        lockUntil: admin.lockUntil,
      },
    })
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Something went wrong" });
  }
}

export async function viewDocument(req, res) {
  try {
    const { id, docId } = req.params;
    if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(docId)) {
      return res.status(400).json({ message: "Invalid id" });
    }

    const org = await Organisation.findById(id).select("documents").lean();
    const doc = org?.documents.find((d) => String(d._id) === docId);
    if (!doc) return res.status(404).json({ message: "Document not found" });

    const file = await File.findById(doc.fileId);
    if (!file) return res.status(404).json({ message: "File is missing" });

    res.type(doc.mimeType);
    res.setHeader("Content-Disposition", `inline; filename="${doc.kind}"`);
    res.send(file.data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Something went wrong" });
  }
}

const ACTIONS = {
  approve: { status: "approved", docStatus: "approved" },
  reject: { status: "rejected", docStatus: "rejected" },
  "request-info": { status: "needs_info", docStatus: "under_review" },
};

export async function reviewOrganisation(req, res) {
  try {
    const { id, action } = req.params;
    const cfg = ACTIONS[action];
    if (!cfg) return res.status(404).json({ message: "Unknown action" });
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: "Invalid organisation id" });
    }

    const { note, checklist } = req.body;
    const cleanNote = typeof note === "string" ? note.trim() : "";

    const org = await Organisation.findById(id);
    if (!org)
      return res.status(404).json({ message: "Organisation not found" });
    if (!["under_review", "needs_info"].includes(org.status)) {
      return res.status(409).json({
        message: `Already ${org.status}, it cannot be reviewed again`,
      });
    }

    // The reviewer's ticks, sent as an array of booleans in checklist order
    if (Array.isArray(checklist)) {
      if (
        checklist.length !== org.reviewChecklist.length ||
        !checklist.every((c) => typeof c === "boolean")
      ) {
        return res
          .status(400)
          .json({ message: "Checklist must be one true/false per item" });
      }
      org.reviewChecklist.forEach((item, i) => {
        item.checked = checklist[i];
      });
    }

    if (action === "approve") {
      const expiry = org.licenceExpiry || org.registrationExpiry;
      if (expiry <= new Date()) {
        return res
          .status(400)
          .json({ message: "Expired licences cannot be approved" });
      }
      if (!org.reviewChecklist.every((item) => item.checked)) {
        return res
          .status(400)
          .json({ message: "Complete every checklist item before approving" });
      }
    } else if (!cleanNote) {
      return res
        .status(400)
        .json({ message: "A note to the applicant is required" });
    }

    org.status = cfg.status;
    org.reviewNote = cleanNote;
    org.reviewedBy = req.user._id;
    org.reviewedAt = new Date();
    org.documents.forEach((d) => {
      d.status = cfg.docStatus;
    });
    await org.save();

    res.json({
      id: org._id,
      status: org.status,
      reviewNote: org.reviewNote,
      reviewedAt: org.reviewedAt,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Something went wrong" });
  }
}


export async function unlockUser(req, res) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid id' })

    // Kemi can unlock organisation admins, never other platform admins
    const r = await User.updateOne(
      { _id: req.params.id, role: 'org_admin' },
      { failedLogins: 0, lockUntil: null }
    )
    if (!r.matchedCount) return res.status(404).json({ message: 'User not found' })
    res.json({ message: 'Unlocked' })
  } catch (err) {
    console.error(err)
    res.status(500).json({ message: 'Something went wrong' })
  }
}