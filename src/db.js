import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const dataDir = process.env.DATA_DIR || "./data";
fs.mkdirSync(dataDir, { recursive: true });
export const db = new Database(path.join(dataDir, "black-blade.sqlite"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT DEFAULT '', active INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS services (id INTEGER PRIMARY KEY, category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL, name TEXT NOT NULL, description TEXT DEFAULT '', price REAL NOT NULL DEFAULT 0, duration_minutes INTEGER NOT NULL DEFAULT 30, image_url TEXT DEFAULT '', active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS professionals (id INTEGER PRIMARY KEY, name TEXT NOT NULL, bio TEXT DEFAULT '', photo_url TEXT DEFAULT '', specialties TEXT DEFAULT '', schedule_json TEXT DEFAULT '{}', active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT DEFAULT '', price REAL NOT NULL DEFAULT 0, stock INTEGER NOT NULL DEFAULT 0, image_url TEXT DEFAULT '', active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT DEFAULT '', phone TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS bookings (id INTEGER PRIMARY KEY, customer_name TEXT NOT NULL, email TEXT DEFAULT '', phone TEXT DEFAULT '', service_id INTEGER REFERENCES services(id), professional_id INTEGER REFERENCES professionals(id), date TEXT NOT NULL, time TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(professional_id,date,time));
CREATE TABLE IF NOT EXISTS gallery (id INTEGER PRIMARY KEY, image_url TEXT NOT NULL, caption TEXT DEFAULT '', active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY, customer_name TEXT NOT NULL, rating INTEGER NOT NULL DEFAULT 5, body TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
`);

const bookingSchema = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='bookings'").get()?.sql || "";
if (bookingSchema.includes("UNIQUE(professional_id,date,time)")) {
  db.transaction(() => {
    db.exec(`
      CREATE TABLE bookings_migrated (
        id INTEGER PRIMARY KEY, customer_name TEXT NOT NULL, email TEXT DEFAULT '', phone TEXT DEFAULT '',
        service_id INTEGER REFERENCES services(id), professional_id INTEGER REFERENCES professionals(id),
        date TEXT NOT NULL, time TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO bookings_migrated(id,customer_name,email,phone,service_id,professional_id,date,time,status,created_at)
      SELECT id,customer_name,email,phone,service_id,professional_id,date,time,status,created_at FROM bookings;
      DROP TABLE bookings;
      ALTER TABLE bookings_migrated RENAME TO bookings;
    `);
  })();
}
db.exec("CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(date,time)");
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_active_slot ON bookings(professional_id,date,time) WHERE status IN ('pending','confirmed')");

export function seed() {
  const settings = {
    business_name: "BLACK BLADE", tagline: "Grooming & Beauty Studio", currency: "USD",
    address: "Agrega aquí la dirección del negocio", phone: "", email: "", opening_hours: "Lun–Sáb · 9:00–18:00",
    hero_title: "Tu estilo. Tu presencia.", hero_text: "Barbería, uñas y belleza en un solo espacio."
  };
  const insertSetting = db.prepare("INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)");
  for (const [key,value] of Object.entries(settings)) insertSetting.run(key,value);
  if (db.prepare("SELECT COUNT(*) AS n FROM categories").get().n === 0) {
    const add = db.prepare("INSERT INTO categories(name,description,sort_order) VALUES(?,?,?)");
    add.run("Barbería", "Cortes, barba y cuidado masculino.", 1);
    add.run("Manicura", "Cuidado de manos y uñas.", 2);
    add.run("Belleza", "Maquillaje, peinados y tratamientos.", 3);
  }
}