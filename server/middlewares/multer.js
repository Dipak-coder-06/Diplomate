import multer from "multer";
import { v4 as uuid } from "uuid";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const uploadsDirectory = path.join(path.dirname(fileURLToPath(import.meta.url)), "../uploads");
fs.mkdirSync(uploadsDirectory, { recursive: true });

const storage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, uploadsDirectory);
  },
  filename(req, file, cb) {
    const id = uuid();

    const extName = path.extname(file.originalname).toLowerCase();
    const fileName = `${id}${extName}`;

    cb(null, fileName);
  },
});

export const uploadFiles = multer({
  storage,
  limits: { fileSize: Number(process.env.MAX_UPLOAD_BYTES || 524288000) },
  fileFilter(req, file, callback) {
    const extension = path.extname(file.originalname).toLowerCase();
    const allowed = req.path === "/course/new"
      ? new Set([".jpg", ".jpeg", ".png", ".webp"])
      : new Set([".mp4", ".webm"]);
    if (!allowed.has(extension))
      return callback(Object.assign(new Error("Unsupported upload file type"), { status: 400 }));
    callback(null, true);
  },
}).single("file");
