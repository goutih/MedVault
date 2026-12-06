import File from "../models/file.model.js";

export async function saveFile(f) {
  const doc = await File.create({
    data: f.buffer,
    mimeType: f.mimetype,
    size: f.size,
  });
  return doc._id;
}

export const deleteFiles = (ids) =>
  File.deleteMany({ _id: { $in: ids } }).catch(() => {});
