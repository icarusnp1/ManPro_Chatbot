import parser from "../utils/parser.js";
import bookingDb from "../data/bookingDb.js";

// Fungsi untuk menghitung harga
function calculatePrice(consoleType, duration, membership = '') {
  console.log(`Calculating price for ${consoleType}, duration: ${duration}, membership: ${membership}`);

  // Periksa apakah konsol valid
  if (!priceList[consoleType]) {
    console.log(`Invalid console type: ${consoleType}`);
    return NaN; // Ganti dengan NaN jika konsol tidak valid
  }

  // Periksa apakah durasi valid
  if (!priceList[consoleType][duration]) {
    console.log(`Invalid duration: ${duration} for console ${consoleType}`);
    return NaN; // Ganti dengan NaN jika durasi tidak valid
  }

  let basePrice = priceList[consoleType][duration];
  console.log(`Base price for ${consoleType} (${duration} hours): ${basePrice}`);

  // Menghitung diskon jika ada membership
  if (membership && membershipDiscount[membership]) {
    const discount = basePrice * membershipDiscount[membership];
    console.log(`Applying ${membership} discount: ${discount}`);
    basePrice -= discount;
  }

  console.log(`Final price after discount: ${basePrice}`);
  return basePrice;  // Pastikan ini mengembalikan angka
}

// Struktur harga per konsol
const priceList = {
  PS4: {
    1: 8,   // 1 jam
    3: 21,  // 3 jam
    5: 35,  // 5 jam
    24: 110 // 1 hari (24 jam)
  },
  PS5: {
    1: 15,
    3: 35,
    5: 65,
    24: 210
  },
  Switch: {
    1: 35,
    3: 80,
    5: 130,
    24: 220
  },
  VR: {
    1: 30,
    3: 75
  }
};

// Diskon berdasarkan membership
const membershipDiscount = {
  Silver: 0.10,   // 10%
  Gold: 0.20,     // 20%
  Platinum: 0.30  // 30%
};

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
          "❌ Format salah!\nGunakan format:\n*PESAN PS5 3 JAM 14:00 09/12/2025*",
        booking: null
      };
    }

    const { consoleType, duration, startTime, date, membership } = parsed;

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

    // Cek bentrok jadwal untuk console & tanggal yang sama
    const conflict = existing.find((b) => {
      if ((b.consoleType || "").toUpperCase() !== consoleType.toUpperCase()) {
        return false;
      }

      // Jika salah satu punya tanggal dan lain tidak, anggap beda hari
      if (b.date || date) {
        if ((b.date || "") !== (date || "")) return false;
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
Tanggal : ${date || "- (tidak diisi)"}

Sudah ada booking lain:
• Kode    : ${conflict.id}
• Mulai   : ${conflict.startTime}
• Durasi  : ${conflict.duration} jam
• Tanggal : ${conflict.date || "- (tidak diisi)"}

Silakan pilih jam/tanggal lain ya. 😊
`,
        booking: null
      };
    }

    // Hitung harga total dengan kalkulasi harga
    const totalPrice = calculatePrice(consoleType, duration, membership);

    console.log(`Calculated totalPrice for ${consoleType}, ${duration} hours: ${totalPrice}`);

    if (isNaN(totalPrice)) {
      return {
        success: false,
        message: "❌ Terjadi kesalahan dalam perhitungan harga.",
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
      date: date || null,
      totalPrice,  // Pastikan totalPrice dimasukkan di sini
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
Tanggal : ${date || "- (tidak diisi)"}
Total Harga : ${totalPrice}K
Kode    : ${bookingId}

Tunjukkan kode ini saat datang!
`,
      booking
    };
  }
};

export default bookingService;
