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
    address: "Dirección de demostración · sustituir por la ubicación real", phone: "+509 0000-0000 · DEMO", email: "hola@blackblade.demo", opening_hours: "Lunes a sábado · 9:00 a. m. – 7:00 p. m.",
    hero_title: "Tu estilo. Tu presencia.", hero_text: "Barbería, uñas y belleza en un solo espacio."
  };
  const insertSetting = db.prepare("INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)");
  for (const [key,value] of Object.entries(settings)) insertSetting.run(key,value);
  db.prepare("UPDATE settings SET value=? WHERE key='address' AND value='Agrega aquí la dirección del negocio'").run(settings.address);
  db.prepare("UPDATE settings SET value=? WHERE key='opening_hours' AND value='Lun–Sáb · 9:00–18:00'").run(settings.opening_hours);

  if (db.prepare("SELECT COUNT(*) AS n FROM categories").get().n === 0) {
    const add = db.prepare("INSERT INTO categories(name,description,sort_order) VALUES(?,?,?)");
    add.run("Barbería", "Cortes de precisión, degradados y cuidado de barba.", 1);
    add.run("Manicura", "Manos cuidadas, uñas impecables y detalles elegantes.", 2);
    add.run("Belleza", "Peinados, maquillaje y experiencias de cuidado personal.", 3);
  }
  // Contenido de demostración para que la primera visita muestre un negocio completo.
  // Se inserta solo cuando cada colección está vacía; puede editarse desde /admin.
  const category = name => db.prepare("SELECT id FROM categories WHERE name=?").get(name)?.id;
  if (db.prepare("SELECT COUNT(*) AS n FROM services").get().n === 0) {
    const add = db.prepare("INSERT INTO services(category_id,name,description,price,duration_minutes,image_url,active) VALUES(?,?,?,?,?,?,1)");
    const barber = category("Barbería"), nails = category("Manicura"), beauty = category("Belleza");
    add.run(barber,"Corte clásico","Corte personalizado, acabado con tijera y styling.",18,40,"https://images.unsplash.com/photo-1503951914875-452162b0f3f1?w=900&q=85");
    add.run(barber,"Fade / degradado","Degradado preciso con contornos definidos.",22,45,"https://images.unsplash.com/photo-1621605815971-fbc98d665033?w=900&q=85");
    add.run(barber,"Corte + barba","Renueva tu look con corte y perfilado de barba.",30,60,"https://images.unsplash.com/photo-1622286342621-4bd786c2447c?w=900&q=85");
    add.run(barber,"Arreglo de barba","Perfilado, definición y acabado.",14,25,"https://images.unsplash.com/photo-1620122830785-2f2f2e4b7f0a?w=900&q=85");
    add.run(nails,"Manicura clásica","Limpieza, forma, cuidado de cutículas y esmalte.",20,45,"https://images.unsplash.com/photo-1604654894610-df63bc536371?w=900&q=85");
    add.run(nails,"Manicura gel","Color de larga duración con acabado brillante.",32,65,"https://images.unsplash.com/photo-1610992015732-2449b76344bc?w=900&q=85");
    add.run(beauty,"Peinado & styling","Peinado personalizado para tu ocasión.",35,60,"https://images.unsplash.com/photo-1562322140-8baeececf3df?w=900&q=85");
    add.run(beauty,"Maquillaje social","Maquillaje profesional para eventos y celebraciones.",45,75,"https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?w=900&q=85");
  }
  if (db.prepare("SELECT COUNT(*) AS n FROM professionals").get().n === 0) {
    const schedule = JSON.stringify({"1":[{"start":"09:00","end":"19:00"}],"2":[{"start":"09:00","end":"19:00"}],"3":[{"start":"09:00","end":"19:00"}],"4":[{"start":"09:00","end":"19:00"}],"5":[{"start":"09:00","end":"19:00"}],"6":[{"start":"10:00","end":"17:00"}]});
    const add = db.prepare("INSERT INTO professionals(name,bio,photo_url,specialties,schedule_json,active) VALUES(?,?,?,?,?,1)");
    add.run("Alex Morgan","Barbero demo · especialista en cortes de precisión y degradados.","https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=700&q=85","Fade · Corte clásico · Barba",schedule);
    add.run("Jordan Blake","Barbero demo · cuidado masculino y acabados detallados.","https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=700&q=85","Barba · Styling · Diseño",schedule);
    add.run("Sofia Laurent","Especialista demo en manicura y belleza.","https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=700&q=85","Manicura · Gel · Belleza",schedule);
  }
  if (db.prepare("SELECT COUNT(*) AS n FROM products").get().n === 0) {
    const add = db.prepare("INSERT INTO products(name,description,price,stock,image_url,active) VALUES(?,?,?,?,?,1)");
    add.run("Matte Styling Clay","Arcilla de acabado mate para textura y fijación flexible.",16,12,"https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=800&q=85");
    add.run("Beard Care Oil","Aceite de cuidado para barba. Producto de demostración.",14,10,"https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?w=800&q=85");
    add.run("Daily Grooming Kit","Selección de cuidado diario para mantener tu estilo.",28,8,"https://images.unsplash.com/photo-1608571423902-eed4a5ad8108?w=800&q=85");
  }
  if (db.prepare("SELECT COUNT(*) AS n FROM gallery").get().n === 0) {
    const add = db.prepare("INSERT INTO gallery(image_url,caption,active) VALUES(?,?,1)");
    add.run("https://images.unsplash.com/photo-1621605815971-fbc98d665033?w=1000&q=85","Fade de precisión · Imagen de referencia");
    add.run("https://images.unsplash.com/photo-1503951914875-452162b0f3f1?w=1000&q=85","Ambiente de barbería · Imagen de referencia");
    add.run("https://images.unsplash.com/photo-1604654894610-df63bc536371?w=1000&q=85","Manicura profesional · Imagen de referencia");
    add.run("https://images.unsplash.com/photo-1562322140-8baeececf3df?w=1000&q=85","Styling & beauty · Imagen de referencia");
  }
  if (db.prepare("SELECT COUNT(*) AS n FROM reviews").get().n === 0) {
    const add = db.prepare("INSERT INTO reviews(customer_name,rating,body,active) VALUES(?,?,?,1)");
    add.run("Cliente de demostración",5,"Un espacio cuidado, un servicio preciso y una experiencia excelente. Testimonio ficticio para la vista previa.");
    add.run("Experiencia de muestra",5,"Me encantó la atención al detalle y el acabado final. Reseña de demostración, no corresponde a un cliente real.");
    add.run("Reseña de demostración",5,"Un concepto moderno para cuidar tu estilo. Texto de ejemplo editable desde administración.");
  }
}