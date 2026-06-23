import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const router = Router();

const uploadsDir = path.join(__dirname, "..", "..", "public", "uploads");
const metaFile   = path.join(uploadsDir, "photos.json");

fs.mkdirSync(uploadsDir, { recursive: true });
if (!fs.existsSync(metaFile)) fs.writeFileSync(metaFile, "[]");

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const unique = Date.now() + "-" + Math.round(Math.random() * 1e6);
    cb(null, unique + path.extname(file.originalname));
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /\.(jpe?g|png|webp)$/i.test(file.originalname);
    cb(null, ok);
  },
});

const ADMIN_PASS = process.env.ADMIN_PASSWORD || "ramdev2025";

function readMeta(): { id: string; filename: string; category: string; title: string; uploadedAt: string }[] {
  try { return JSON.parse(fs.readFileSync(metaFile, "utf8")); }
  catch { return []; }
}
function writeMeta(data: unknown[]) {
  fs.writeFileSync(metaFile, JSON.stringify(data, null, 2));
}

/* GET /api/photos?category=Bedroom */
router.get("/photos", (req, res) => {
  const photos = readMeta();
  const cat = req.query.category as string | undefined;
  const result = cat ? photos.filter(p => p.category === cat) : photos;
  res.json(result);
});

/* POST /api/photos/upload  (admin) */
router.post("/photos/upload", upload.array("photos", 30), (req, res) => {
  const pass = req.headers["x-admin-password"] || req.body?.password;
  if (pass !== ADMIN_PASS) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const files = req.files as Express.Multer.File[];
  if (!files?.length) {
    res.status(400).json({ error: "No files uploaded" });
    return;
  }

  const category = (req.body.category as string) || "Others";
  const meta = readMeta();

  const added = files.map(f => ({
    id: path.basename(f.filename, path.extname(f.filename)),
    filename: f.filename,
    category,
    title: req.body.title || category,
    uploadedAt: new Date().toISOString(),
  }));

  writeMeta([...meta, ...added]);
  res.json({ uploaded: added.length, photos: added });
});

/* DELETE /api/photos/:id  (admin) */
router.delete("/photos/:id", (req, res) => {
  const pass = req.headers["x-admin-password"];
  if (pass !== ADMIN_PASS) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const meta = readMeta();
  const idx  = meta.findIndex(p => p.id === req.params.id);
  if (idx === -1) { res.status(404).json({ error: "Not found" }); return; }

  const [removed] = meta.splice(idx, 1);
  writeMeta(meta);
  try { fs.unlinkSync(path.join(uploadsDir, removed.filename)); } catch {}
  res.json({ deleted: removed.id });
});

export default router;
