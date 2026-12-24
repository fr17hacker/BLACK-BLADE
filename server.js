import express from "express";
import helmet from "helmet";
import session from "express-session";
import SQLiteStoreFactory from "connect-sqlite3";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db, seed } from "./src/db.js";
import { isWithinProfessionalSchedule, validateScheduleJson } from "./src/booking-rules.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const SQLiteStore = SQLiteStoreFactory(session);
const PORT = Number(process.env.PORT || 3000);
const production = process.env.NODE_ENV === "production";

if (!process.env.SESSION_SECRET || !process.env.ADMIN_PASSWORD_HASH) {
  console.warn("Configure SESSION_SECRET and ADMIN_PASSWORD_HASH before exposing this server publicly.");
}
if (production) app.set("trust proxy", 1);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "200kb" }));
app.use(express.urlencoded({ extended: false, limit: "20kb" }));
app.use(session({
  name: "blackblade.sid",
  secret: process.env.SESSION_SECRET || "local-development-secret-change-this",
  resave: false,
  saveUninitialized: false,
  store: new SQLiteStore({ db: "sessions.sqlite", dir: process.env.DATA_DIR || "./data" }),
  cookie: { httpOnly: true, sameSite: "lax", secure: production, maxAge: 8 * 60 * 60 * 1000 }
}));

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: "draft-7", legacyHeaders: false });
const bookingLimiter = rateLimit({ windowMs: 60 * 1000, limit: 12, standardHeaders: "draft-7", legacyHeaders: false });
const adminOnly = (req, res, next) => req.session?.admin ? next() : res.status(401).json({ error: "Se requiere iniciar sesión." });
const clean = (v, max = 180) => typeof v === "string" ? v.trim().slice(0, max) : "";
const id = v => Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null;

seed();

const BUSINESS_TIME_ZONE = process.env.BUSINESS_TIME_ZONE || "America/Port-au-Prince";
function businessClock() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date()).reduce((o, p) => (o[p.type] = p.value, o), {});
  const shifted = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute) - 30));
  return {
    date: shifted.toISOString().slice(0, 10),
    time: shifted.toISOString().slice(11, 16)
  };
}
function purgeExpiredBookings() {
  const cutoff = businessClock();
  const result = db.prepare("DELETE FROM bookings WHERE date < ? OR (date = ? AND time <= ?)").run(cutoff.date, cutoff.date, cutoff.time);
  if (result.changes) console.log("Automatically removed " + result.changes + " expired booking(s).");
}
purgeExpiredBookings();
const cleanupTimer = setInterval(purgeExpiredBookings, 15 * 1000);
cleanupTimer.unref();

app.get("/api/public", (req, res) => {
  const settings = db.prepare("SELECT key, value FROM settings").all().reduce((o, x) => (o[x.key] = x.value, o), {});
  res.json({
    settings,
    categories: db.prepare("SELECT * FROM categories ORDER BY sort_order, id").all(),
    services: db.prepare("SELECT * FROM services ORDER BY category_id, name").all(),
    professionals: db.prepare("SELECT * FROM professionals ORDER BY name").all(),
    products: db.prepare("SELECT * FROM products ORDER BY name").all(),
    gallery: db.prepare("SELECT * FROM gallery ORDER BY id DESC").all(),
    reviews: db.prepare("SELECT * FROM reviews WHERE active = 1 ORDER BY id DESC").all()
  });
});

app.post("/api/login", loginLimiter, async (req, res) => {
  const username = clean(req.body?.username, 80);
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const expectedUser = process.env.ADMIN_USERNAME || "admin";
  const hash = process.env.ADMIN_PASSWORD_HASH || "";
  if (!hash || username !== expectedUser || !(await bcrypt.compare(password, hash))) {
    return res.status(401).json({ error: "Credenciales incorrectas." });
  }
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: "No se pudo iniciar sesión." });
    req.session.admin = true;
    res.json({ ok: true });
  });
});
app.post("/api/logout", (req, res) => req.session.destroy(() => res.clearCookie("blackblade.sid").json({ ok: true })));
app.get("/api/admin/session", (req, res) => res.json({ authenticated: !!req.session?.admin }));

app.put("/api/admin/settings", adminOnly, (req, res) => {
  const allowed = ["business_name", "tagline", "hero_title", "hero_text", "address", "phone", "email", "opening_hours", "currency"];
  const update = db.prepare("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value");
  const transaction = db.transaction(() => {
    for (const key of allowed) {
      if (req.body?.[key] !== undefined) update.run(key, clean(req.body[key], 500));
    }
  });
  transaction();
  res.json({ saved: true });
});

app.get("/api/admin/overview", adminOnly, (req, res) => {
  const count = table => db.prepare("SELECT COUNT(*) AS n FROM " + table).get().n;
  res.json({
    bookings: count("bookings"), pending: db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE status = 'pending'").get().n,
    services: count("services"), professionals: count("professionals"), products: count("products"), customers: count("customers")
  });
});

const allowedTables = {
  categories: ["name", "description", "active", "sort_order"],
  services: ["category_id", "name", "description", "price", "duration_minutes", "image_url", "active"],
  professionals: ["name", "bio", "photo_url", "specialties", "schedule_json", "active"],
  products: ["name", "description", "price", "stock", "image_url", "active"],
  gallery: ["image_url", "caption", "active"],
  reviews: ["customer_name", "rating", "body", "active"],
  customers: ["name", "email", "phone"]
};
app.get("/api/admin/:table", adminOnly, (req, res) => {
  if (req.params.table === "bookings") {
    return res.json(db.prepare("SELECT b.*, s.name AS service_name, p.name AS professional_name FROM bookings b LEFT JOIN services s ON s.id=b.service_id LEFT JOIN professionals p ON p.id=b.professional_id ORDER BY b.date DESC, b.time DESC").all());
  }
  const fields = allowedTables[req.params.table];
  if (!fields) return res.status(404).json({ error: "Recurso no encontrado." });
  res.json(db.prepare("SELECT * FROM " + req.params.table + " ORDER BY id DESC").all());
});
app.post("/api/admin/:table", adminOnly, (req, res) => {
  const fields = allowedTables[req.params.table];
  if (!fields) return res.status(404).json({ error: "Recurso no encontrado." });
  const data = {};
  for (const field of fields) if (req.body?.[field] !== undefined) data[field] = req.body[field];
  if (!Object.keys(data).length) return res.status(400).json({ error: "No hay datos para guardar." });
  if (req.params.table === "professionals" && data.schedule_json !== undefined && !validateScheduleJson(data.schedule_json)) return res.status(400).json({ error: "Horario inválido. Usa días 0–6 y franjas con start/end en formato HH:MM." });
  const cols = Object.keys(data);
  const result = db.prepare("INSERT INTO " + req.params.table + " (" + cols.join(",") + ") VALUES (" + cols.map(() => "?").join(",") + ")").run(...cols.map(k => data[k]));
  res.status(201).json({ id: result.lastInsertRowid });
});
app.patch("/api/admin/:table/:id", adminOnly, (req, res) => {
  const recordId = id(req.params.id);
  if (!recordId) return res.status(400).json({ error: "Solicitud no válida." });
  if (req.params.table === "bookings") {
    const current = db.prepare("SELECT * FROM bookings WHERE id=?").get(recordId);
    if (!current) return res.status(404).json({ error: "Reserva no encontrada." });
    const status = req.body?.status === undefined ? current.status : clean(req.body.status, 30);
    const date = req.body?.date === undefined ? current.date : clean(req.body.date, 10);
    const time = req.body?.time === undefined ? current.time : clean(req.body.time, 5);
    if (!["pending", "confirmed", "cancelled", "completed"].includes(status) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
      return res.status(400).json({ error: "Estado, fecha u hora no válidos." });
    }
    const validDate = new Date(date + "T00:00:00Z");
    const hour = Number(time.slice(0, 2)), minute = Number(time.slice(3, 5));
    if (Number.isNaN(validDate.getTime()) || validDate.toISOString().slice(0, 10) !== date || hour > 23 || minute > 59) return res.status(400).json({ error: "La fecha u hora no son válidas." });
    if (status !== "cancelled" && status !== "completed") {
      const nowParts = new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).reduce((o,p)=>(o[p.type]=p.value,o),{});
      const nowDate = nowParts.year + "-" + nowParts.month + "-" + nowParts.day;
      if (date < nowDate || (date === nowDate && hour * 60 + minute <= Number(nowParts.hour) * 60 + Number(nowParts.minute))) return res.status(400).json({ error: "La reserva debe tener una fecha y hora futuras." });
    }
    try {
      const updateBooking = db.transaction(() => {
        const currentService = db.prepare("SELECT duration_minutes FROM services WHERE id=?").get(current.service_id);
        const duration = Math.max(1, Number(currentService?.duration_minutes) || 30);
        const professionalSchedule = db.prepare("SELECT schedule_json FROM professionals WHERE id=?").get(current.professional_id);
        if ((status === "pending" || status === "confirmed") &&
            !isWithinProfessionalSchedule(professionalSchedule?.schedule_json, date, time, duration, BUSINESS_TIME_ZONE)) {
          throw new Error("BOOKING_OUTSIDE_SCHEDULE");
        }
        if (status === "pending" || status === "confirmed") {
          const existing = db.prepare("SELECT b.time, COALESCE(s.duration_minutes,30) AS duration FROM bookings b LEFT JOIN services s ON s.id=b.service_id WHERE b.professional_id=? AND b.date=? AND b.id<>? AND b.status IN ('pending','confirmed')").all(current.professional_id, date, recordId);
          const requestedStart = hour * 60 + minute, requestedEnd = requestedStart + duration;
          if (existing.some(item => {
            const startMinute = Number(item.time.slice(0,2)) * 60 + Number(item.time.slice(3,5));
            return requestedStart < startMinute + item.duration && startMinute < requestedEnd;
          })) throw new Error("BOOKING_TIME_CONFLICT");
        }
        return db.prepare("UPDATE bookings SET status=?, date=?, time=? WHERE id=?").run(status, date, time, recordId);
      });
      const result = updateBooking.immediate();
      return res.json({ updated: result.changes === 1 });
    } catch (e) {
      if (e.message === "BOOKING_OUTSIDE_SCHEDULE") return res.status(409).json({ error: "La reserva queda fuera del horario laboral del profesional." });
      if (e.message === "BOOKING_TIME_CONFLICT" || String(e.code || "").startsWith("SQLITE_CONSTRAINT")) return res.status(409).json({ error: "Ese horario se cruza con otra reserva." });
      throw e;
    }
  }
  const fields = allowedTables[req.params.table];
  if (!fields) return res.status(400).json({ error: "Solicitud no válida." });
  const data = {};
  for (const field of fields) if (req.body?.[field] !== undefined) data[field] = req.body[field];
  const cols = Object.keys(data);
  if (!cols.length) return res.status(400).json({ error: "No hay cambios." });
  if (req.params.table === "professionals" && data.schedule_json !== undefined && !validateScheduleJson(data.schedule_json)) return res.status(400).json({ error: "Horario inválido. Usa días 0–6 y franjas con start/end en formato HH:MM." });
  const result = db.prepare("UPDATE " + req.params.table + " SET " + cols.map(k => k + " = ?").join(",") + " WHERE id = ?").run(...cols.map(k => data[k]), recordId);
  res.json({ updated: result.changes === 1 });
});
app.delete("/api/admin/bookings/:id", adminOnly, (req, res) => {
  const bookingId = id(req.params.id);
  if (!bookingId) return res.status(400).json({ error: "Solicitud no válida." });
  const result = db.prepare("DELETE FROM bookings WHERE id=?").run(bookingId);
  if (!result.changes) return res.status(404).json({ error: "Reserva no encontrada." });
  res.json({ deleted: true });
});
app.delete("/api/admin/:table/:id", adminOnly, (req, res) => {
  const fields = allowedTables[req.params.table], recordId = id(req.params.id);
  if (!fields || !recordId) return res.status(400).json({ error: "Solicitud no válida." });
  const result = db.prepare("DELETE FROM " + req.params.table + " WHERE id = ?").run(recordId);
  res.json({ deleted: result.changes === 1 });
});

app.get("/api/admin/bookings", adminOnly, (req, res) => res.json(db.prepare("SELECT b.*, s.name AS service_name, p.name AS professional_name FROM bookings b LEFT JOIN services s ON s.id=b.service_id LEFT JOIN professionals p ON p.id=b.professional_id ORDER BY b.date DESC, b.time DESC").all()));


app.post("/api/bookings", bookingLimiter, (req, res) => {
  const customerName = clean(req.body?.customer_name, 100), email = clean(req.body?.email, 180), phone = clean(req.body?.phone, 40);
  const serviceId = id(req.body?.service_id), professionalId = id(req.body?.professional_id);
  const date = clean(req.body?.date, 10), time = clean(req.body?.time, 5);
  if (!customerName || !serviceId || !professionalId || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return res.status(400).json({ error: "Completa todos los campos obligatorios." });
  const validDate = new Date(date + "T00:00:00Z");
  const hour = Number(time.slice(0, 2)), minute = Number(time.slice(3, 5));
  if (Number.isNaN(validDate.getTime()) || validDate.toISOString().slice(0, 10) !== date || hour > 23 || minute > 59) return res.status(400).json({ error: "La fecha u hora no son válidas." });
  const service = db.prepare("SELECT s.id, s.duration_minutes, s.active, c.active AS category_active FROM services s LEFT JOIN categories c ON c.id=s.category_id WHERE s.id=?").get(serviceId);
  const professional = db.prepare("SELECT id, active FROM professionals WHERE id=?").get(professionalId);
  if (!service || !professional || !service.active || !professional.active || !service.category_active) return res.status(409).json({ error: "El servicio, su categoría o el profesional no está disponible." });
  const scheduleRow = db.prepare("SELECT schedule_json FROM professionals WHERE id=?").get(professionalId);
  if (!isWithinProfessionalSchedule(scheduleRow?.schedule_json, date, time, Math.max(1, Number(service.duration_minutes) || 30), BUSINESS_TIME_ZONE)) return res.status(409).json({ error: "El profesional no trabaja en ese horario o el servicio excede su jornada." });
  const nowParts = new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).reduce((o,p)=>(o[p.type]=p.value,o),{});
  const nowDate = nowParts.year + "-" + nowParts.month + "-" + nowParts.day;
  const requestedMinute = hour * 60 + minute;
  if (date < nowDate || (date === nowDate && requestedMinute <= Number(nowParts.hour) * 60 + Number(nowParts.minute))) return res.status(400).json({ error: "Elige una fecha y hora futuras." });
  try {
    const createBooking = db.transaction(() => {
      const existing = db.prepare("SELECT b.time, COALESCE(s.duration_minutes,30) AS duration FROM bookings b LEFT JOIN services s ON s.id=b.service_id WHERE b.professional_id=? AND b.date=? AND b.status IN ('pending','confirmed')").all(professionalId, date);
      const requestedEnd = requestedMinute + Math.max(1, Number(service.duration_minutes) || 30);
      const conflict = existing.some(item => {
        const startMinute = Number(item.time.slice(0,2)) * 60 + Number(item.time.slice(3,5));
        return requestedMinute < startMinute + item.duration && startMinute < requestedEnd;
      });
      if (conflict) throw new Error("BOOKING_TIME_CONFLICT");
      const result = db.prepare("INSERT INTO bookings (customer_name,email,phone,service_id,professional_id,date,time,status) VALUES (?,?,?,?,?,?,?,'pending')").run(customerName,email,phone,serviceId,professionalId,date,time);
      if (email || phone) {
        const existingCustomer = email ? db.prepare("SELECT id FROM customers WHERE email=? LIMIT 1").get(email) : db.prepare("SELECT id FROM customers WHERE phone=? LIMIT 1").get(phone);
        if (existingCustomer) db.prepare("UPDATE customers SET name=?,email=?,phone=? WHERE id=?").run(customerName,email,phone,existingCustomer.id);
        else db.prepare("INSERT INTO customers(name,email,phone) VALUES(?,?,?)").run(customerName,email,phone);
      }
      return result.lastInsertRowid;
    });
    const bookingId = createBooking.immediate();
    res.status(201).json({ id: bookingId, status: "pending" });
  } catch (e) {
    if (e.message === "BOOKING_TIME_CONFLICT" || String(e.code || "").startsWith("SQLITE_CONSTRAINT")) return res.status(409).json({ error: "Ese horario se cruza con otra reserva. Elige otro." });
    throw e;
  }
});

app.use(express.static(path.join(__dirname, "public")));
app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: "Error interno del servidor." }); });
app.listen(PORT, () => console.log("BLACK BLADE running on port " + PORT));