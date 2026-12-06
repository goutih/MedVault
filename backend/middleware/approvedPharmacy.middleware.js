import Organisation from "../models/organisation.model.js";

export async function requireApprovedPharmacy(req, res, next) {
  try {
    const org = await Organisation.findById(req.user.organisation).select(
      "type status",
    );
    if (!org || org.type !== "pharmacy") {
      return res
        .status(403)
        .json({ message: "Only pharmacies can manage stock" });
    }
    if (org.status !== "approved") {
      return res
        .status(403)
        .json({ message: "You can list stock once your pharmacy is verified" });
    }
    req.orgId = org._id;
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Something went wrong" });
  }
}

export const requireApprovedOrg = (type) => async (req, res, next) => {
  try {
    const org = await Organisation.findById(req.user.organisation).select(
      "type status",
    );
    if (!org || (type && org.type !== type)) {
      return res.status(403).json({
        message: `Only ${type || "verified"} organisations can do this`,
      });
    }
    if (org.status !== "approved")
      return res
        .status(403)
        .json({ message: "Your organisation is not verified yet" });
    req.orgId = org._id;
    req.orgType = org.type;
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Something went wrong" });
  }
};
