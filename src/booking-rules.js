export function getBookingExpiryCutoff(now, timeZone, graceMinutes = 30) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime()) || !Number.isInteger(graceMinutes) || graceMinutes < 0) {
    throw new TypeError("Invalid booking cleanup clock or grace period.");
  }
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(now).reduce((out, part) => (out[part.type] = part.value, out), {});
  const localWallClock = new Date(Date.UTC(
    Number(parts.year), Number(parts.month) - 1, Number(parts.day),
    Number(parts.hour), Number(parts.minute) - graceMinutes
  ));
  return {
    date: localWallClock.toISOString().slice(0, 10),
    time: localWallClock.toISOString().slice(11, 16)
  };
}

export function isWithinProfessionalSchedule(scheduleJson, date, time, durationMinutes, timeZone) {
  let schedule;
  try { schedule = JSON.parse(scheduleJson || "{}"); } catch { return false; }
  if (!schedule || typeof schedule !== "object" || Array.isArray(schedule)) return false;
  if (Object.keys(schedule).length === 0) return true; // Empty schedule means no restrictions configured yet.
  const day = new Date(date + "T12:00:00Z");
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) return false;
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(day);
  const dayIndex = ({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 })[weekday];
  const slots = schedule[String(dayIndex)];
  if (!Array.isArray(slots)) return false;
  const toMinutes = value => {
    if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
    return Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  };
  const start = toMinutes(time);
  if (start === null || !Number.isInteger(durationMinutes) || durationMinutes < 1) return false;
  const end = start + durationMinutes;
  return slots.some(slot => {
    const slotStart = toMinutes(slot?.start), slotEnd = toMinutes(slot?.end);
    return slotStart !== null && slotEnd !== null && slotEnd > slotStart && start >= slotStart && end <= slotEnd;
  });
}

export function validateScheduleJson(value) {
  let schedule;
  try { schedule = JSON.parse(value || "{}"); } catch { return false; }
  if (!schedule || typeof schedule !== "object" || Array.isArray(schedule)) return false;
  return Object.entries(schedule).every(([day, slots]) =>
    /^[0-6]$/.test(day) && Array.isArray(slots) && slots.every(slot =>
      slot && typeof slot === "object" &&
      typeof slot.start === "string" && typeof slot.end === "string" &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(slot.start) &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(slot.end) &&
      slot.end > slot.start
    )
  );
}
