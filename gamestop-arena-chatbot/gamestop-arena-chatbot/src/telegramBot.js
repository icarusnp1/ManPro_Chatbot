import dotenv from "dotenv";
import TelegramBot from "node-telegram-bot-api";
import intentService from "./services/intentService.js";
import bookingService from "./services/bookingService.js";
import bookingDb from "./data/bookingDb.js";

dotenv.config();

const token = process.env.TELEGRAM_BOT_TOKEN;
const adminChatId = process.env.ADMIN_CHAT_ID;

if (!token) {
  console.error("❌ TELEGRAM_BOT_TOKEN belum di-set atau tidak terbaca dari .env");
  process.exit(1);
}

console.log("✅ TELEGRAM_BOT_TOKEN terdeteksi, inisialisasi bot...");

const bot = new TelegramBot(token, { polling: true });

console.log("🤖 Telegram bot GameStop Arena sedang berjalan...");

bot.on("polling_error", (err) => {
  console.error("🚨 POLLING ERROR:", err.message);
});

// Helper: ubah "HH:MM" jadi menit
function parseTimeToMinutes(timeStr) {
  if (!timeStr) return null;
  const parts = timeStr.split(":");
  if (parts.length < 1) return null;

  const hours = parseInt(parts[0], 10);
  const minutes = parseInt(parts[1] || "0", 10);

  if (isNaN(hours) || isNaN(minutes)) return null;

  return hours * 60 + minutes;
}

// Helper CEK ketersediaan berbasis bookingDb
// Helper CEK ketersediaan berbasis bookingDb + tanggal
function handleCheckAvailability(textRaw) {
  // Format yang diharapkan:
  // "CEK PS5 14:00 09/12/2025" atau
  // "CEK PS5 14:00"
  const parts = textRaw.trim().split(/\s+/);

  if (parts.length < 3) {
    return `
❌ Format CEK salah!

Gunakan format:
*CEK PS5 14:00 09/12/2025*

Contoh lain:
*CEK PS4 19:30 10/12/2025*
`;
  }

  const consoleType = (parts[1] || "").toUpperCase();
  const time = parts[2] || "";

  // Cari tanggal (opsional)
  let date = null;
  for (let i = 3; i < parts.length; i++) {
    const token = parts[i];
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(token)) {
      date = token;
      break;
    }
  }

  const startMinutes = parseTimeToMinutes(time);
  if (startMinutes === null) {
    return `
❌ Format jam tidak valid.

Gunakan format:
*CEK PS5 14:00 09/12/2025*
`;
  }

  // Asumsi: CEK mengecek slot 1 jam
  const duration = 1;
  const endMinutes = startMinutes + duration * 60;

  const existing = bookingDb.getBookings() || [];

  const conflict = existing.find((b) => {
    if ((b.consoleType || "").toUpperCase() !== consoleType) return false;

    // Kalau CEK pakai tanggal, bandingkan dengan booking di tanggal yang sama.
    // Kalau CEK tanpa tanggal, hanya cek booking yang juga tidak punya tanggal.
    if (date || b.date) {
      if ((b.date || "") !== (date || "")) return false;
    }

    const bStart = parseTimeToMinutes(b.startTime);
    if (bStart === null) return false;

    const bEnd = bStart + (b.duration || 0) * 60;

    // overlap?
    return startMinutes < bEnd && endMinutes > bStart;
  });

  if (conflict) {
    return `
🚫 *TIDAK TERSEDIA*

Console : ${consoleType}
Jam     : ${time} (cek 1 jam)
Tanggal : ${date || "- (tidak diisi)"}

Slot ini sudah dibooking:
• Kode    : ${conflict.id}
• Mulai   : ${conflict.startTime}
• Durasi  : ${conflict.duration} jam
• Tanggal : ${conflict.date || "- (tidak diisi)"}
`;
  }

  return `
✅ *TERSEDIA (berdasarkan data booking)*

Console : ${consoleType}
Jam     : ${time} (cek 1 jam)
Tanggal : ${date || "- (tidak diisi)"}

Belum ada booking yang bentrok pada jam dan tanggal ini.
`;
}


// /start khusus welcome
bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  const name = msg.from?.first_name || "Gamer";

  const welcome = `
👋 Hai *${name}*, selamat datang di *GameStop Arena Bot*! 🎮

Ketik:
- *MENU* → lihat menu utama
- *HARGA* → daftar harga sewa
- *PESAN PS5 3 JAM 14:00* → contoh format booking
- *SNACK* → daftar snack & minuman
- *MEMBER* → info membership
- *CEK PS5 14:00* → cek ketersediaan
- *ADMIN* → menu admin (khusus pengelola)
`;

  bot.sendMessage(chatId, welcome, { parse_mode: "Markdown" });
});

// Handler ADMIN DELETE
function handleAdminDelete(textRaw) {
  // Contoh: "DEL BK-123456" atau "HAPUS BK-123456"
  const parts = textRaw.trim().split(/\s+/);
  if (parts.length < 2) {
    return `
❌ Format salah.

Gunakan:
*DEL BK-123456*
atau:
*HAPUS BK-123456*
`;
  }

  const id = parts[1].trim();
  if (!id.startsWith("BK-")) {
    return `
❌ Kode booking tidak valid.

Gunakan:
*DEL BK-123456*
`;
  }

  const ok = bookingDb.deleteBookingById(id);
  if (!ok) {
    return `
⚠️ Booking dengan kode *${id}* tidak ditemukan.
`;
  }

  return `
✅ Booking dengan kode *${id}* berhasil dihapus dari database.
`;
}

// Handler semua pesan teks lain
bot.on("message", async (msg) => {
  const chatId = msg.chat.id;
  const textRaw = msg.text || "";

  // /start sudah di-handle di atas
  if (textRaw.startsWith("/start")) return;

  const text = textRaw.trim().toLowerCase();
  console.log("📩 Incoming from Telegram:", chatId, "text:", text);

  const intent = intentService.detectIntent(text);
  let reply = "";

  try {
    switch (intent) {
      case "MENU":
        reply = intentService.getMenu();
        break;

      case "PRICE":
        reply = intentService.getPriceList();
        break;

      case "SNACK":
        reply = intentService.getSnackMenu();
        break;

      case "MEMBER":
        reply = intentService.getMembershipInfo();
        break;

      case "CHECK_AVAILABILITY":
        reply = handleCheckAvailability(textRaw);
        break;

      case "ADMIN_MENU":
        reply = intentService.getAdminMenu();
        break;

      case "ADMIN_LIST": {
        const all = bookingDb.getBookings() || [];
        if (all.length === 0) {
          reply = "📁 *Database Booking kosong.*";
        } else {
          const lines = all
        .map(
          (b) =>
            `• ${b.id} | ${b.consoleType} | ${b.startTime} | ${b.duration} jam | ${b.date || "-"}`
        )
        .join("\n");

          reply = `
📁 *DAFTAR BOOKING (Total: ${all.length})*

${lines}

Gunakan:
*DEL <KODE>* untuk menghapus.
`;
        }
        break;
      }

      case "ADMIN_DELETE":
        reply = handleAdminDelete(textRaw);
        break;

      case "BOOKING": {
        const result = await bookingService.processBooking(
          textRaw,
          msg.from?.username || msg.from?.id
        );

        if (result.success) {
          const booking = result.booking;

          // Debugging: Periksa apakah totalPrice ada
          console.log(`Booking details: totalPrice = ${booking.totalPrice}`);

          // Pastikan totalPrice ada dan bukan undefined
          if (booking.totalPrice === undefined) {
            console.log("Error: totalPrice is undefined.");
            reply = "❌ Terjadi kesalahan dalam perhitungan harga.";
          } else {
            reply = `
        ✅ *Booking Berhasil!*

        Console : ${booking.consoleType}
        Durasi  : ${booking.duration} jam
        Mulai   : ${booking.startTime}
        Tanggal : ${booking.date || "- (tidak diisi)"}
        Total Harga : ${booking.totalPrice}K
        Kode    : ${booking.id}

        Tunjukkan kode ini saat datang!
        `;
          }
        }
 else {
          reply = result.message;
        }
        break;
      }




      default:
        reply = "Maaf, saya tidak mengerti. Ketik *MENU* untuk melihat pilihan.";
    }
  } catch (err) {
    console.error("Telegram bot error:", err);
    reply = "Terjadi kesalahan server. Silakan coba lagi nanti.";
  }

  if (!reply) return;

  await bot.sendMessage(chatId, reply, {
    parse_mode: "Markdown"
  });
});
