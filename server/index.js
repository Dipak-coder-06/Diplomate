import express from "express";
import "dotenv/config";
import { connectDb } from "./database/db.js";
import cors from "cors";
import { fileURLToPath } from "node:url";
import path from "node:path";

const app = express();

// using middlewares
app.use(express.json({ limit: "1mb" }));
const allowedOrigins = (process.env.CORS_ORIGINS || "http://localhost:5173")
  .split(",").map((origin) => origin.trim()).filter(Boolean);
app.use(cors({ origin(origin, callback) {
  if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
  return callback(new Error("Origin is not allowed by CORS"));
} }));

app.get("/", (req, res) => {
  res.send("Server is working");
});

const uploadsDirectory = path.join(path.dirname(fileURLToPath(import.meta.url)), "uploads");
app.use("/uploads", (req, res, next) => {
  let requestPath;
  try {
    requestPath = decodeURIComponent(req.path);
  } catch {
    return res.status(400).end();
  }
  if (/\.(mp4|webm)$/i.test(requestPath)) return res.sendStatus(404);
  next();
}, express.static(uploadsDirectory, { dotfiles: "deny", index: false, maxAge: "1d" }));

// importing routes
import userRoutes from "./routes/user.js";
import courseRoutes from "./routes/course.js";
import adminRoutes from "./routes/admin.js";

// using routes
app.use("/api", userRoutes);
app.use("/api", courseRoutes);
app.use("/api", adminRoutes);

app.use((error, req, res, next) => {
  console.error(error);
  if (res.headersSent) return next(error);
  const status = error.status || (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError" ? 400
    : error.message === "Origin is not allowed by CORS" ? 403
    : error.name === "MulterError" || error.name === "CastError" ? 400
    : error.code === 11000 ? 409 : 500);
  const message = status !== 500 ? error.message : "Internal server error";
  res.status(status).json({ message });
});

const port = Number(process.env.PORT || 5000);

app.get("/health", (req, res) => res.status(200).json({ status: "ok" }));

const start = async () => {
  for (const variable of ["DB", "Jwt_Sec", "Activation_Secret", "Forgot_Secret", "Gmail", "Password", "frontendurl"]) {
    if (!process.env[variable]) throw new Error(`Missing required environment variable: ${variable}`);
  }
  const secrets = [process.env.Jwt_Sec, process.env.Activation_Secret, process.env.Forgot_Secret];
  if (secrets.some((secret) => secret.length < 32) || new Set(secrets).size !== secrets.length)
    throw new Error("JWT secrets must be distinct values of at least 32 characters");
  if (process.env.NODE_ENV === "production" && !process.env.CORS_ORIGINS)
    throw new Error("CORS_ORIGINS must be configured in production");
  await connectDb();
  app.listen(port, "0.0.0.0", () => console.log(`API listening on port ${port}`));
};

start().catch((error) => {
  console.error("Failed to start server:", error.message);
  process.exit(1);
});
