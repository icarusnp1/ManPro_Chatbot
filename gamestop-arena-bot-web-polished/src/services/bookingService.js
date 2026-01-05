import parser from "../utils/parser.js";
import bookingDb from "../data/bookingDb.js";
import userPrefs from "../data/userPrefs.js";

const priceList = {
  PS4: { 1: 8, 3: 21, 5: 35, 24: 110 },
  PS5: { 1: 15, 3: 35, 5: 65, 24: 210 },
  SWITCH: { 1: 35, 3: 80, 5: 130, 24: 220 },
  VR: { 1: 30, 3: 75 }
};

const membershipDiscount = { Silver: 0.10, Gold: 0.20, Platinum: 0.30 };

const snackPrices = {
  INDOMIE: 8,
  KENTANG: 10,
  SOSIS: 10,
  ROTI: 8,
  ESTEHM: 5,
  KOPISUSU: 8,
  AIRMINERAL: 4,
  MINUMANBOTOL: 9
};

// Tidak ada jam operasional khusus.
// Arena libur di weekend (Sabtu/Minggu).
const SLOT_STEP_MIN = parseInt(process.env.SLOT_STEP_MIN || "30", 10); // rekomendasi slot alternatif

function isWeekendDDMMYYYY(dateStr) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dateStr || "");
  if (!m) return false;
  const d = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const y = parseInt(m[3], 10);
  const dt = new Date(y, mo - 1, d);
  const day = dt.getDay();
  return day === 0 || day === 6; // Minggu=0, Sabtu=6
}

function parseTimeToMinutes(timeStr) {
  if (!timeStr) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(timeStr);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (isNaN(h) || isNaN(mm) || h < 0 || h > 23 || mm < 0 || mm > 59) return null;
  return h * 60 + mm;
}

function minutesToTime(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
}

function isOverlap(startA, endA, startB, endB) {
  return startA < endB && endA > startB;
}

function calculateRentalPrice(consoleType, duration, membership = "") {
  const key = (consoleType || "").toUpperCase();
  if (!priceList[key] || !priceList[key][duration]) return NaN;
  let base = priceList[key][duration];
  const disc = membershipDiscount[membership];
  if (disc) base -= base * disc;
  return Math.round(base * 100) / 100;
}

function normalizeSnackName(name) {
  const up = (name || "").toUpperCase().replace(/[_\s]+/g, "");
  if (up === "ES" || up === "ESTEH" || up === "ESTEHMANIS") return "ESTEHM";
  if (up === "KENTANGGORENG") return "KENTANG";
  if (up === "ROTIBAKAR") return "ROTI";
  if (up === "KOPI" || up === "KOPISUSU") return "KOPISUSU";
  if (up === "AIR" || up === "MINERAL") return "AIRMINERAL";
  if (up === "BOTOL" || up === "KALENG" || up === "MINUMAN") return "MINUMANBOTOL";
  return up;
}

function calculateSnackTotal(snackItems = []) {
  let total = 0;
  const normalized = [];
  for (const it of snackItems) {
    const key = normalizeSnackName(it.name);
    const price = snackPrices[key];
    if (!price) return { ok: false, message: `❌ Snack/minuman *${it.name}* tidak dikenali. Ketik *SNACK* untuk lihat menu.` };
    total += price * it.qty;
    normalized.push({ name: key, qty: it.qty, price });
  }
  return { ok: true, total, items: normalized };
}

function summarizeSnack(items = []) {
  if (!items.length) return "";
  return items.map((x) => `${x.name} x${x.qty}`).join(", ");
}

function findConflict({ consoleType, startTime, date, duration }) {
  const startMinutes = parseTimeToMinutes(startTime);
  if (startMinutes === null) return { ok: false, message: "❌ Format jam tidak valid. Gunakan *14:00*." };
  const endMinutes = startMinutes + duration * 60;

  const existing = bookingDb.getBookings() || [];
  const conflict = existing.find((b) => {
    const st = (b.status || "confirmed").toLowerCase();
    if (st === "canceled" || st === "rejected") return false;
    if ((b.consoleType || "").toUpperCase() !== (consoleType || "").toUpperCase()) return false;
    if ((b.date || "") !== (date || "")) return false;
    const bStart = parseTimeToMinutes(b.startTime);
    if (bStart === null) return false;
    const bEnd = bStart + (b.duration || 0) * 60;
    return isOverlap(startMinutes, endMinutes, bStart, bEnd);
  });

  return { ok: true, conflict };
}

function suggestNextSlots({ consoleType, date, duration, afterTime }) {
  const existing = bookingDb.getBookings() || [];
  const startAfter = parseTimeToMinutes(afterTime);
  if (startAfter === null) return [];

  // Tanpa jam operasional, dianggap 00:00 - 23:59
  const dayStart = 0;
  const dayEnd = 24 * 60;
  const maxStart = dayEnd - duration * 60;

  const suggestions = [];
  for (let t = Math.max(dayStart, startAfter); t <= maxStart; t += SLOT_STEP_MIN) {
    const startTime = minutesToTime(t);
    const startMinutes = t;
    const endMinutes = t + duration * 60;

    const conflict = existing.find((b) => {
      const st = (b.status || "confirmed").toLowerCase();
      if (st === "canceled" || st === "rejected") return false;
      if ((b.consoleType || "").toUpperCase() !== (consoleType || "").toUpperCase()) return false;
      if ((b.date || "") !== (date || "")) return false;
      const bStart = parseTimeToMinutes(b.startTime);
      if (bStart === null) return false;
      const bEnd = bStart + (b.duration || 0) * 60;
      return isOverlap(startMinutes, endMinutes, bStart, bEnd);
    });

    if (!conflict) {
      suggestions.push(startTime);
      if (suggestions.length >= 3) break;
    }
  }
  return suggestions;
}

export default {
  quoteSnack(text) {
    const parts = (text || "").trim().split(/\s+/);
    const snackIdx = parts.findIndex((p) => p.toLowerCase() === "snack");
    if (snackIdx === -1) {
      return { success: false, message: "Ketik *SNACK* untuk lihat menu atau *SNACK INDOMIE 1 ESTEHM 2* untuk menghitung total." };
    }

    // Reuse parser logic (nama multi-kata) secara ringan
    const fakeBooking = `PESAN PS5 1 JAM 10:00 01/01/2099 ${parts.slice(snackIdx).join(" ")}`;
    const parsed = parser.parseBooking(fakeBooking);
    const snackItems = (parsed && parsed.snackItems) || [];
    if (!snackItems.length) {
      return { success: false, message: "Format snack belum lengkap. Contoh: *SNACK Es Teh Manis 2 Indomie 1*" };
    }

    const snackCalc = calculateSnackTotal(snackItems);
    if (!snackCalc.ok) return { success: false, message: snackCalc.message };

    const summary = summarizeSnack(snackCalc.items || []);
    return {
      success: true,
      message: `\n🧾 *RINGKASAN SNACK*\n\n${summary || "-"}\n\nTotal snack: *${snackCalc.total}K*\n`,
      total: snackCalc.total,
      items: snackCalc.items
    };
  },
  async checkAvailability({ consoleType, startTime, date, durationHours = 1 }) {
    const startMinutes = parseTimeToMinutes(startTime);
    if (startMinutes === null) return { success: false, message: "❌ Format jam tidak valid. Gunakan format *14:00*." };
    const endMinutes = startMinutes + durationHours * 60;

    const existing = bookingDb.getBookings() || [];
    const conflict = existing.find((b) => {
      const st = (b.status || "confirmed").toLowerCase();
      if (st === "canceled" || st === "rejected") return false;
      if ((b.consoleType || "").toUpperCase() !== (consoleType || "").toUpperCase()) return false;
      if ((b.date || "") !== (date || "")) return false;
      const bStart = parseTimeToMinutes(b.startTime);
      if (bStart === null) return false;
      const bEnd = bStart + (b.duration || 0) * 60;
      return isOverlap(startMinutes, endMinutes, bStart, bEnd);
    });

    if (conflict) {
      return { success: true, message: `
🚫 *TIDAK TERSEDIA*

Console : ${consoleType.toUpperCase()}
Jam     : ${startTime} (cek ${durationHours} jam)
Tanggal : ${date || "-"}

Slot ini sudah dibooking:
• Kode    : ${conflict.id}
• Mulai   : ${conflict.startTime}
• Durasi  : ${conflict.duration} jam
• Tanggal : ${conflict.date || "-"}
` };
    }

    return { success: true, message: `
✅ *TERSEDIA*

Console : ${consoleType.toUpperCase()}
Jam     : ${startTime} (cek ${durationHours} jam)
Tanggal : ${date || "-"}

Belum ada booking yang bentrok pada jam dan tanggal ini.
` };
  },

  async quoteBooking(text, { from, defaultMembership = "" }) {
    const parsed = parser.parseBooking(text);
    if (!parsed.success) return { success: false, message: "❌ Format salah!\nGunakan format:\n*PESAN PS5 3 JAM 14:00 09/12/2025*", quote: null };

    const { consoleType, duration, startTime, date, snackItems } = parsed;
    // Membership hanya berlaku jika sudah dibeli (disuplai dari server via defaultMembership)
    const effectiveMembership = defaultMembership || "";

    if (!date) return { success: false, message: "❌ Tanggal wajib diisi.\nContoh:\n*PESAN PS5 3 JAM 14:00 09/12/2025*", quote: null };
    if (isWeekendDDMMYYYY(date)) {
      return { success: false, message: "❌ Arena libur di akhir pekan (Sabtu/Minggu). Silakan pilih hari Senin–Jumat.", quote: null };
    }

    const startMinutes = parseTimeToMinutes(startTime);
    if (startMinutes === null) return { success: false, message: "❌ Format jam tidak valid.\nGunakan format jam seperti *14:00* atau *19:30*.", quote: null };

    const conflictCheck = findConflict({ consoleType, startTime, date, duration });
    if (!conflictCheck.ok) return { success: false, message: conflictCheck.message, quote: null };
    if (conflictCheck.conflict) {
      const c = conflictCheck.conflict;
      const suggestions = suggestNextSlots({ consoleType, date, duration, afterTime: startTime });
      const sText = suggestions.length
        ? `\n\nAlternatif jam tersedia (perkiraan): *${suggestions.join(", ")}*\n(ubah jam lalu kirim ulang PESAN ...)`
        : "";
      return { success: false, message: `
❌ *Jadwal Bentrok*

Console : ${consoleType}
Durasi  : ${duration} jam
Mulai   : ${startTime}
Tanggal : ${date}

Sudah ada booking:
• Kode    : ${c.id}
• Mulai   : ${c.startTime}
• Durasi  : ${c.duration} jam
${sText}
`, quote: null };
    }

    const rental = calculateRentalPrice(consoleType, duration, effectiveMembership);
    if (isNaN(rental)) return { success: false, message: "❌ Konsol/durasi tidak valid. Cek *HARGA*.", quote: null };

    const snackCalc = calculateSnackTotal(snackItems || []);
    if (!snackCalc.ok) return { success: false, message: snackCalc.message, quote: null };

    const totalPrice = Math.round((rental + snackCalc.total) * 100) / 100;

    const quote = {
      user: from,
      consoleType,
      duration,
      startTime,
      date,
      membership: effectiveMembership || "",
      snackItems: snackCalc.items || [],
      snackSummary: summarizeSnack(snackCalc.items || []),
      rentalPrice: rental,
      snackPrice: snackCalc.total,
      totalPrice
    };

    return { success: true, message: "OK", quote };
  },

  async confirmBooking(quote, { from, chatId, paymentMethod = "cash", markPaid = false }) {
    if (!quote) return { success: false, message: "❌ Tidak ada data booking untuk dikonfirmasi.", booking: null };

    const pm = (paymentMethod || "cash").toLowerCase();
    const paid = pm === "qris" ? true : !!markPaid;
    const status = pm === "qris" ? "confirmed" : "waiting_admin";

    const bookingId = "BK-" + Math.floor(Math.random() * 999999).toString().padStart(6, "0");

    const booking = {
      id: bookingId,
      user: from || quote.user || "unknown",
      chatId: Number(chatId) || null,
      reminderSentAt: "",
      status,
      paymentMethod: pm,
      paymentStatus: paid ? "paid" : "pending",
      paidAt: paid ? new Date().toISOString() : "",
      consoleType: quote.consoleType,
      duration: quote.duration,
      startTime: quote.startTime,
      date: quote.date,
      membership: quote.membership || "",
      snackSummary: quote.snackSummary || "",
      totalPrice: quote.totalPrice,
      createdAt: new Date().toISOString()
    };

    bookingDb.addBooking(booking);
return { success: true, message: `
✅ *Booking Dibuat!*

Console : ${booking.consoleType}
Durasi  : ${booking.duration} jam
Mulai   : ${booking.startTime}
Tanggal : ${booking.date}
Member  : ${booking.membership || "-"}
Snack   : ${booking.snackSummary || "-"}
Pembayaran  : ${booking.paymentMethod.toUpperCase()} (${booking.paymentStatus})
Status      : *${booking.status}*
Total Harga : ${booking.totalPrice}K
Kode    : *${booking.id}*

Tunjukkan kode ini saat datang!
`, booking };
  }
};