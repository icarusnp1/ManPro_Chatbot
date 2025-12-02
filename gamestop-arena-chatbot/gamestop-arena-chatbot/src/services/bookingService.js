import parser from "../utils/parser.js";
import bookingDb from "../data/bookingDb.js";

// Helper: ubah "HH:MM" jadi menit dari 00:00
function parseTimeToMinutes(timeStr) {
  if (!timeStr) return null;

  const parts = timeStr.split(":");
  if (parts.length < 1) return null;

  const hours = parseInt(parts[0], 10);
  const minutes = parseInt(parts[1] || "0", 10);

  if (isNaN(hours) || isNaN(minutes)) return null;

  return hours * 60 + minutes;
}

// Helper: cek apakah rentang waktu bentrok
function isOverlap(startA, endA, startB, endB) {
  return startA < endB && endA > startB;
}

const bookingService = {
  async processBooking(text, from) {
    const parsed = parser.parseBooking(text);

    if (!parsed.success) {
      return {
        success: false,
        message:
          "❌ Format salah!\nGunakan format:\n*PESAN PS5 3 JAM 14:00*",
        booking: null
      };
    }

    const { consoleType, duration, startTime } = parsed;

    const startMinutes = parseTimeToMinutes(startTime);
    if (startMinutes === null) {
      return {
        success: false,
        message:
          "❌ Format jam tidak valid.\nGunakan format jam seperti *14:00* atau *19:30*.",
        booking: null
      };
    }

    const endMinutes = startMinutes + duration * 60;

    // Ambil semua booking yang sudah ada
    const existing = bookingDb.getBookings() || [];

    // Cek bentrok jadwal untuk console yang sama
    const conflict = existing.find((b) => {
      if ((b.consoleType || "").toUpperCase() !== consoleType.toUpperCase()) {
        return false;
      }

      const bStart = parseTimeToMinutes(b.startTime);
      if (bStart === null) return false;

      const bEnd = bStart + (b.duration || 0) * 60;

      return isOverlap(startMinutes, endMinutes, bStart, bEnd);
    });

    if (conflict) {
      return {
        success: false,
        message: `
❌ *Booking GAGAL — Jadwal Bentrok*

Console : ${consoleType}
Durasi  : ${duration} jam
Mulai   : ${startTime}

Sudah ada booking lain:
• Kode  : ${conflict.id}
• Mulai : ${conflict.startTime}
• Durasi: ${conflict.duration} jam

Silakan pilih jam lain ya. 😊
`,
        booking: null
      };
    }

    // Jika tidak bentrok → buat ID booking
    const bookingId = "BK-" + Math.floor(Math.random() * 999999)
      .toString()
      .padStart(6, "0");

    // Objek booking yang akan disimpan
    const booking = {
      id: bookingId,
      user: from,
      consoleType,
      duration,
      startTime,
      createdAt: new Date().toISOString()
    };

    // Simpan ke "database" sederhana (in-memory + file JSON)
    bookingDb.addBooking(booking);

    return {
      success: true,
      message: `
✅ *Booking Berhasil!*

Console : ${consoleType}
Durasi  : ${duration} jam
Mulai   : ${startTime}
Kode    : ${bookingId}

Tunjukkan kode ini saat datang!
`,
      booking
    };
  }
};

export default bookingService;
