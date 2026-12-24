import { getBookingExpiryCutoff, isWithinProfessionalSchedule, validateScheduleJson } from "../src/booking-rules.js";
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import bcrypt from "bcryptjs";

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", resolve).once("error", reject));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

test("HTTP integration: auth, bookings, conflicts, admin updates and deletion", async t => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), "black-blade-test-"));
  const port = await freePort();
  const password = "Test-Password-9381";
  const hash = await bcrypt.hash(password, 4);
  const child = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, NODE_ENV: "test",
      SESSION_SECRET: "integration-test-secret-which-is-long-enough",
      ADMIN_USERNAME: "admin", ADMIN_PASSWORD_HASH: hash, BUSINESS_TIME_ZONE: "UTC" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let logs = "";
  child.stdout.on("data", chunk => logs += chunk.toString());
  child.stderr.on("data", chunk => logs += chunk.toString());
  const base = `http://127.0.0.1:${port}`;
  let cookie = "";
  try {
    let ready = false;
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error("Server exited early: " + logs);
      try {
        const response = await fetch(base + "/api/public");
        if (response.ok) { ready = true; break; }
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    assert.equal(ready, true, "server should become ready");

    const unauthorized = await fetch(base + "/api/admin/bookings");
    assert.equal(unauthorized.status, 401);

    const login = await fetch(base + "/api/login", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "admin", password })
    });
    assert.equal(login.status, 200);
    cookie = login.headers.get("set-cookie")?.split(";")[0] || "";
    assert.ok(cookie, "login should set a session cookie");

    const call = (url, method = "GET", body) => fetch(base + url, {
      method, headers: { cookie, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    const serviceResponse = await call("/api/admin/services", "POST", {
      category_id: 1, name: "Test Cut", description: "Integration test",
      price: 20, duration_minutes: 60, active: 1
    });
    assert.equal(serviceResponse.status, 201);
    const service = await serviceResponse.json();

    const professionalResponse = await call("/api/admin/professionals", "POST", {
      name: "Test Professional", active: 1, schedule_json: '{"4":[{"start":"09:00","end":"18:00"}]}'
    });
    assert.equal(professionalResponse.status, 201);
    const professional = await professionalResponse.json();

    const bookingData = {
      customer_name: "Test Customer", email: "test@example.com", phone: "000000",
      service_id: service.id, professional_id: professional.id,
      date: "2099-01-15", time: "10:00"
    };
    const invalidSchedule = await call("/api/admin/professionals/"+professional.id, "PATCH", { schedule_json: "{bad json" });
    assert.equal(invalidSchedule.status, 400, "invalid professional schedules must be rejected");

    const outsideHours = await call("/api/bookings", "POST", { ...bookingData, time: "18:00" });
    assert.equal(outsideHours.status, 409, "appointments must fit inside professional working hours");

    const first = await call("/api/bookings", "POST", bookingData);
    assert.equal(first.status, 201);
    const firstBooking = await first.json();

    const overlap = await call("/api/bookings", "POST", { ...bookingData, time: "10:30" });
    assert.equal(overlap.status, 409, "overlapping appointments must be rejected");

    const nonOverlap = await call("/api/bookings", "POST", { ...bookingData, time: "11:00" });
    assert.equal(nonOverlap.status, 201);

    const invalidReschedule = await call(`/api/admin/bookings/${firstBooking.id}`, "PATCH", {
      date: "2099-01-15", time: "10:30"
    });
    assert.equal(invalidReschedule.status, 409, "rescheduling into an occupied interval must fail");

    const cancel = await call(`/api/admin/bookings/${firstBooking.id}`, "PATCH", { status: "cancelled" });
    assert.equal(cancel.status, 200);
    const reuseSlot = await call("/api/bookings", "POST", bookingData);
    assert.equal(reuseSlot.status, 201, "a cancelled time slot must be reusable");

    const deleteBooking = await call(`/api/admin/bookings/${(await reuseSlot.json()).id}`, "DELETE");
    assert.equal(deleteBooking.status, 200);
    assert.deepEqual(await deleteBooking.json(), { deleted: true });

    const scheduleTestBooking = await call("/api/bookings", "POST", { ...bookingData, time: "12:00" });
    assert.equal(scheduleTestBooking.status, 201);
    const scheduleTestId = (await scheduleTestBooking.json()).id;
    const rescheduleOutsideHours = await call(`/api/admin/bookings/${scheduleTestId}`, "PATCH", { time: "18:00" });
    assert.equal(rescheduleOutsideHours.status, 409, "admin rescheduling must respect professional hours");

    const deactivateCategory = await call("/api/admin/categories/1", "PATCH", { active: 0 });
    assert.equal(deactivateCategory.status, 200);
    const inactiveCategoryBooking = await call("/api/bookings", "POST", { ...bookingData, time: "13:00" });
    assert.equal(inactiveCategoryBooking.status, 409, "inactive categories must reject new bookings");
    await call("/api/admin/categories/1", "PATCH", { active: 1 });

    const badDate = await call("/api/bookings", "POST", { ...bookingData, date: "2099-02-31" });
    assert.equal(badDate.status, 400, "invalid calendar dates must be rejected");

    const publicData = await (await fetch(base + "/api/public")).json();
    assert.deepEqual(publicData.categories.map(x => x.name), ["Barbería", "Manicura", "Belleza"]);
  } finally {
    child.kill("SIGTERM");
    await new Promise(resolve => {
      if (child.exitCode !== null) return resolve();
      child.once("exit", resolve);
      setTimeout(resolve, 3000).unref();
    });
    await rm(dataDir, { recursive: true, force: true });
  }
});

test("booking expiry cutoff removes a booking at its scheduled time plus 30 minutes", () => {
  const cutoff = getBookingExpiryCutoff(new Date("2026-12-23T15:30:00.000Z"), "America/Port-au-Prince", 30);
  assert.deepEqual(cutoff, { date: "2026-12-23", time: "10:00" });
});

test("booking expiry cutoff handles crossing midnight in the business timezone", () => {
  const cutoff = getBookingExpiryCutoff(new Date("2026-12-23T05:15:00.000Z"), "America/Port-au-Prince", 30);
  assert.deepEqual(cutoff, { date: "2026-12-22", time: "23:45" });
});

test("professional schedule validates weekday, time ranges and full service duration", () => {
  const schedule = '{"4":[{"start":"09:00","end":"18:00"}]}';
  assert.equal(validateScheduleJson(schedule), true);
  assert.equal(isWithinProfessionalSchedule(schedule, "2099-01-15", "17:00", 60, "UTC"), true);
  assert.equal(isWithinProfessionalSchedule(schedule, "2099-01-15", "18:00", 60, "UTC"), false);
  assert.equal(isWithinProfessionalSchedule(schedule, "2099-01-16", "10:00", 30, "UTC"), false);
  assert.equal(validateScheduleJson("{broken"), false);
});
