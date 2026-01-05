import dotenv from "dotenv";
import TelegramBot from "node-telegram-bot-api";
import intentService from "./services/intentService.js";
import bookingService from "./services/bookingService.js";
import bookingDb from "./data/bookingDb.js";
import userPrefs from "./data/userPrefs.js";

dotenv.config();

const token = process.env.TELEGRAM_BOT_TOKEN;
const adminChatId = process.env.ADMIN_CHAT_ID;

if (!token) {
  console.error("❌ TELEGRAM_BOT_TOKEN belum di-set atau tidak terbaca dari .env");
  process.exit(1);
}

const bot = new TelegramBot(token, { polling: true });

// Dedup untuk mencegah spam akibat delivery duplikat dari polling/restart
const lastMessageIdByChat = new Map();

/**
 * Reminder scheduler (web & bot share the same bookings.json)
 * Mengingatkan user 10 menit sebelum jam sewa dimulai.
 * Status reminder disimpan di booking.reminderSentAt agar tahan restart.
 */
function parseLocalBookingDateTime(dateStr, timeStr) {
  if (!dateStr || !timeStr) return null;
  const dm = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dateStr);
  const tm = /^(\d{2}):(\d{2})$/.exec(timeStr);
  if (!dm || !tm) return null;

  const dd = parseInt(dm[1], 10);
  const mm = parseInt(dm[2], 10);
  const yyyy = parseInt(dm[3], 10);
  const HH = parseInt(tm[1], 10);
  const MM = parseInt(tm[2], 10);

  return new Date(yyyy, mm - 1, dd, HH, MM, 0, 0);
}

async function runReminderSweep() {
  const now = new Date();
  const all = bookingDb.getBookings() || [];
  const TEN_MIN = 10 * 60 * 1000;

  for (const b of all) {
    if (!b.chatId) continue;
    if (b.reminderSentAt) continue;

    const startDt = parseLocalBookingDateTime(b.date, b.startTime);
    if (!startDt) continue;

    const msToStart = startDt.getTime() - now.getTime();
    if (msToStart <= TEN_MIN && msToStart > 0) {
      const msgText = `
⏰ *Reminder Booking*

Kode    : *${b.id}*
Console : ${b.consoleType}
Mulai   : ${b.startTime}
Tanggal : ${b.date}
Durasi  : ${b.duration} jam

Booking Anda akan dimulai *10 menit lagi*.
`.trim();

      try {
        await bot.sendMessage(b.chatId, msgText, { parse_mode: "Markdown" });
        bookingDb.updateBookingById(b.id, { reminderSentAt: new Date().toISOString() });
      } catch (e) {
        console.error("Reminder send failed:", b.id, e?.message);
      }
    }
  }
}

// Sweep tiap 30 detik + sekali saat startup
setInterval(() => {
  runReminderSweep().catch((e) => console.error("Reminder sweep error:", e?.message));
}, 30 * 1000);
runReminderSweep().catch(() => {});



/**
 * Pending confirmation store (in-memory)
 * Keyed by chatId. Expire otomatis.
 */
const pending = new Map();
const PENDING_TTL_MS = 10 * 60 * 1000; // 10 menit

function setPending(chatId, payload) {
  pending.set(chatId, { ...payload, expiresAt: Date.now() + PENDING_TTL_MS });
}
function getPending(chatId) {
  const p = pending.get(chatId);
  if (!p) return null;
  if (Date.now() > p.expiresAt) {
    pending.delete(chatId);
    return null;
  }
  return p;
}
function clearPending(chatId) {
  pending.delete(chatId);
}

function isAdminChat(chatId) {
  if (!adminChatId) return false;
  // adminChatId dari env biasanya string; samakan ke string
  return String(chatId) === String(adminChatId);
}

function paymentKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: "QRIS", callback_data: "pay:qris" },
        { text: "CASH", callback_data: "pay:cash" }
      ]
    ]
  };
}

function qrisPaidKeyboard() {
  return {
    inline_keyboard: [[{ text: "SUDAH BAYAR", callback_data: "pay:qris:paid" }]]
  };
}

function adminApprovalKeyboard(bookingId) {
  return {
    inline_keyboard: [
      [
        { text: "APPROVE", callback_data: `admin:approve:${bookingId}` },
        { text: "REJECT", callback_data: `admin:reject:${bookingId}` }
      ]
    ]
  };
}

function formatMembershipStatus(accountId) {
  const rec = userPrefs.getMembershipRecord(accountId);
  if (!rec) return "-";
  const lvl = rec.level || "-";
  const st = (rec.status || "").toLowerCase() || "-";
  return `${lvl} (${st})`;
}

function safeUpper(s) {
  return String(s || "").toUpperCase();
}

// /start & /menu
bot.onText(/\/start|\/menu/i, async (msg) => {
  const chatId = msg.chat.id;
  const name = msg.from?.first_name || "Gamer";
  const welcome = `
👋 Hai *${name}*, selamat datang di *GameStop Arena Bot*!

Ketik:
• *MENU* → lihat menu utama
• *HARGA* → daftar harga sewa
• *CEK PS5 14:00 09/12/2025* → cek ketersediaan
• *PESAN PS5 3 JAM 14:00 09/12/2025* → booking (bot akan minta pembayaran)
• *SNACK* → daftar snack & minuman
• *MEMBER* → info membership
• *ID* → tampilkan Telegram User ID (dipakai di website)
• *ADMIN* → menu admin (khusus pengelola)

Catatan singkat:
• Setelah *PESAN...*, pilih pembayaran: *QRIS* atau *CASH*.
• QRIS (dummy) → klik *SUDAH BAYAR* → booking *confirmed*.
• CASH → booking menunggu approval admin.
• Arena libur di *Sabtu/Minggu*.
`;
  await bot.sendMessage(chatId, welcome, { parse_mode: "Markdown" });
});

// Callback handler untuk tombol aksi penting (pembayaran & approval)
bot.on("callback_query", async (cq) => {
  try {
    const data = cq.data || "";
    const chatId = cq.message?.chat?.id;
    const fromUserId = cq.from?.id;

    // Helper: jawab callback agar loading spinner Telegram berhenti
    if (cq.id) {
      bot.answerCallbackQuery(cq.id).catch(() => {});
    }

    // USER: pilih metode pembayaran
    if (data === "pay:qris" || data === "pay:cash") {
      const p = getPending(chatId);
      if (!p || p.stage !== "AWAIT_PAYMENT") {
        await bot.sendMessage(chatId, "Tidak ada draft booking yang menunggu pembayaran. Kirim *PESAN ...* terlebih dahulu.", { parse_mode: "Markdown" });
        return;
      }

      const method = data.split(":")[1];
      if (method === "qris") {
        setPending(chatId, { ...p, stage: "AWAIT_QRIS_CONFIRM" });
        const q = p.quote;
        const msgText = `
💳 *Pembayaran QRIS (Dummy)*

Total: *${q.totalPrice}K*

Silakan lakukan pembayaran QRIS (dummy), lalu klik tombol di bawah ini.
Jika ingin membatalkan, ketik *BATAL*.
`.trim();
        await bot.sendMessage(chatId, msgText, { parse_mode: "Markdown", reply_markup: qrisPaidKeyboard() });
        return;
      }

      // CASH: buat booking waiting_admin
      const q = p.quote;
      const confirmResult = await bookingService.confirmBooking(q, {
        from: q.user,
        chatId,
        paymentMethod: "cash",
        markPaid: false
      });

      clearPending(chatId);
      await bot.sendMessage(chatId, confirmResult.message, { parse_mode: "Markdown" });

      // Notifikasi admin dengan tombol approval
      if (adminChatId && confirmResult.success) {
        const b = confirmResult.booking;
        const adminMsg = `
🛎 *BOOKING CASH — MENUNGGU APPROVAL*

Kode    : *${b.id}*
User    : ${b.user}
Console : ${b.consoleType}
Tanggal : ${b.date}
Mulai   : ${b.startTime}
Durasi  : ${b.duration} jam
Total   : ${b.totalPrice}K
Status  : *${b.status}*
`.trim();
        await bot.sendMessage(adminChatId, adminMsg, { parse_mode: "Markdown", reply_markup: adminApprovalKeyboard(b.id) });
      }
      return;
    }

    // USER: konfirmasi sudah bayar QRIS
    if (data === "pay:qris:paid") {
      const p = getPending(chatId);
      if (!p || p.stage !== "AWAIT_QRIS_CONFIRM") {
        await bot.sendMessage(chatId, "Tidak ada pembayaran QRIS yang menunggu konfirmasi. Kirim *PESAN ...* terlebih dahulu.", { parse_mode: "Markdown" });
        return;
      }

      const q = p.quote;
      const confirmResult = await bookingService.confirmBooking(q, {
        from: q.user,
        chatId,
        paymentMethod: "qris",
        markPaid: true
      });

      clearPending(chatId);
      await bot.sendMessage(chatId, confirmResult.message, { parse_mode: "Markdown" });

      if (adminChatId && confirmResult.success) {
        const b = confirmResult.booking;
        const adminMsg = `
✅ *BOOKING QRIS — CONFIRMED*

Kode    : *${b.id}*
User    : ${b.user}
Console : ${b.consoleType}
Tanggal : ${b.date}
Mulai   : ${b.startTime}
Durasi  : ${b.duration} jam
Total   : ${b.totalPrice}K
`.trim();
        await bot.sendMessage(adminChatId, adminMsg, { parse_mode: "Markdown" });
      }
      return;
    }

    // ADMIN: approve/reject booking CASH
    if (data.startsWith("admin:")) {
      if (!isAdminChat(chatId)) {
        await bot.sendMessage(chatId, "❌ Anda tidak memiliki akses admin.");
        return;
      }

      const parts = data.split(":");
      const action = parts[1];
      const bookingId = parts[2];
      if (!bookingId) return;

      const all = bookingDb.getBookings() || [];
      const b = all.find((x) => x.id === bookingId);
      if (!b) {
        await bot.sendMessage(chatId, `⚠️ Booking *${bookingId}* tidak ditemukan.`, { parse_mode: "Markdown" });
        return;
      }

      if (action === "approve") {
        bookingDb.updateBookingById(bookingId, { status: "confirmed" });
        await bot.sendMessage(chatId, `✅ Booking *${bookingId}* di-approve.`, { parse_mode: "Markdown" });
        if (b.chatId) {
          await bot.sendMessage(b.chatId, `✅ Booking CASH Anda *${bookingId}* sudah di-approve admin. Booking berstatus *confirmed*.` , { parse_mode: "Markdown" });
        }
        return;
      }

      if (action === "reject") {
        bookingDb.updateBookingById(bookingId, { status: "canceled" });
        await bot.sendMessage(chatId, `❌ Booking *${bookingId}* ditolak (canceled).`, { parse_mode: "Markdown" });
        if (b.chatId) {
          await bot.sendMessage(b.chatId, `❌ Booking CASH Anda *${bookingId}* ditolak admin.`, { parse_mode: "Markdown" });
        }
        return;
      }
    }
  } catch (err) {
    console.error("Callback error:", err);
  }
});

// Handler ADMIN DELETE
function handleAdminDelete(textRaw) {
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

// Handler CHECK AVAILABILITY
async function handleCheckAvailability(textRaw) {
  // Format: CEK PS5 14:00 09/12/2025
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

  // Tanggal opsional (tapi disarankan)
  let date = null;
  for (let i = 3; i < parts.length; i++) {
    const token = parts[i];
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(token)) {
      date = token;
      break;
    }
  }

  const result = await bookingService.checkAvailability({
    consoleType,
    startTime: time,
    date,
    durationHours: 1
  });

  return result.message;
}

// Handler utama
bot.on("message", async (msg) => {
  const chatId = msg.chat.id;
  const accountId = msg.from?.id || chatId; // membership key: Telegram user id
  const textRaw = msg.text || "";

  // Abaikan jika pesan ini sudah pernah diproses (dedup)
  if (typeof msg.message_id === "number") {
    const lastId = lastMessageIdByChat.get(chatId) || 0;
    if (msg.message_id <= lastId) return;
    lastMessageIdByChat.set(chatId, msg.message_id);
  }


  // /start /menu sudah di-handle di atas
  if (textRaw.startsWith("/start") || textRaw.startsWith("/menu")) return;

  const text = textRaw.trim();
  const intent = intentService.detectIntent(text);

  try {
    // Global command untuk cancel pending
    if (/^batal$/i.test(text)) {
      clearPending(chatId);
      await bot.sendMessage(chatId, "✅ Draft/konfirmasi booking dibatalkan.", { parse_mode: "Markdown" });
      return;
    }

    // Helper: tampilkan Telegram IDs (berguna untuk web)
    if (/^(id|akun)$/i.test(text)) {
      const uid = msg.from?.id;
      const uname = msg.from?.username ? `@${msg.from.username}` : "-";
      const info = `🪪 *Info Akun*

Username : ${uname}
User ID  : *${uid ?? "-"}*
Chat ID  : *${chatId}*

Gunakan *User ID* sebagai Account ID di website (membership & diskon).`;
      await bot.sendMessage(chatId, info, { parse_mode: "Markdown" });
      return;
    }

    // Jika ada draft booking yang menunggu metode pembayaran, user boleh ketik QRIS/CASH
    const pNow = getPending(chatId);
    if (pNow && pNow.stage === "AWAIT_PAYMENT") {
      if (/^qris$/i.test(text)) {
        setPending(chatId, { ...pNow, stage: "AWAIT_QRIS_CONFIRM" });
        const q = pNow.quote;
        const msgText = `
💳 *Pembayaran QRIS (Dummy)*

Total: *${q.totalPrice}K*

Klik tombol *SUDAH BAYAR* setelah selesai.
Ketik *BATAL* untuk membatalkan.
`.trim();
        await bot.sendMessage(chatId, msgText, { parse_mode: "Markdown", reply_markup: qrisPaidKeyboard() });
        return;
      }

      if (/^cash$/i.test(text)) {
        const q = pNow.quote;
        const confirmResult = await bookingService.confirmBooking(q, {
          from: q.user,
          chatId,
          paymentMethod: "cash",
          markPaid: false
        });

        clearPending(chatId);
        await bot.sendMessage(chatId, confirmResult.message, { parse_mode: "Markdown" });

        if (adminChatId && confirmResult.success) {
          const b = confirmResult.booking;
          const adminMsg = `
🛎 *BOOKING CASH — MENUNGGU APPROVAL*

Kode    : *${b.id}*
User    : ${b.user}
Console : ${b.consoleType}
Tanggal : ${b.date}
Mulai   : ${b.startTime}
Durasi  : ${b.duration} jam
Total   : ${b.totalPrice}K
Status  : *${b.status}*
`.trim();
          await bot.sendMessage(adminChatId, adminMsg, { parse_mode: "Markdown", reply_markup: adminApprovalKeyboard(b.id) });
        }

        return;
      }
    }

    let reply = "";
    let replyMarkup = null;

    switch (intent) {
      case "HELP":
        reply = intentService.getHelp();
        break;
      case "HELP_ID":
        reply = intentService.getHelpId();
        break;
      case "HELP_BOOKING":
        reply = intentService.getHelpBooking();
        break;
      case "HELP_PAYMENT":
        reply = intentService.getHelpPayment();
        break;
      case "HELP_MEMBER":
        reply = intentService.getHelpMember();
        break;
      case "MENU":
        reply = intentService.getMenu();
        break;

      case "PRICE":
        reply = intentService.getPriceList();
        break;

      case "SNACK":
        // Jika user mengetik SNACK dengan item, tampilkan ringkasan + total snack
        if (/^snack\b/i.test(textRaw) && /\d/.test(textRaw)) {
          const snackQuote = bookingService.quoteSnack(textRaw);
          reply = snackQuote.success ? snackQuote.message : snackQuote.message;
        } else {
          reply = intentService.getSnackMenu();
        }
        break;
      case "SET_MEMBER": {
        // Membership sekarang purchase-based (harus beli dulu). Tidak bisa set manual via command.
        const active = userPrefs.getActiveMembershipLevel(accountId);
        reply = active
          ? `✅ Membership Anda saat ini: *${active}* (aktif).`
          : "ℹ️ Membership tidak bisa di-set manual. Untuk aktifkan diskon, lakukan pembelian membership melalui web (metode QRIS/Cash).";
        break;
      }

      case "CLEAR_MEMBER":
        reply = "ℹ️ Membership tidak bisa dihapus via command. Silakan kelola membership melalui admin web (approve/reject) atau reset data userPrefs.json bila diperlukan.";
        break;

      case "MEMBER":
        {
          const rec = userPrefs.getMembershipRecord(accountId);
          const active = userPrefs.getActiveMembershipLevel(accountId);
          const base = intentService.getMembershipInfo();
          const statusLine = rec
            ? `Status Anda: *${formatMembershipStatus(accountId)}*`
            : "Status Anda: *- (belum ada membership)*";
          const hint = `\n\nUntuk pembelian di web, gunakan Telegram *User ID* Anda. Ketik *ID*.`;
          reply = `${statusLine}${active ? "\nDiskon aktif akan diterapkan otomatis saat booking." : "\nDiskon belum aktif."}\n${base}${hint}`;
        }
        break;

      case "CHECK_AVAILABILITY":
        reply = await handleCheckAvailability(textRaw);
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
                `• ${b.id} | ${b.consoleType} | ${b.startTime} | ${b.duration} jam | ${b.date || "-"} | ${b.totalPrice ?? "-"}K`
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

      case "ADMIN_PENDING": {
        const all = (bookingDb.getBookings() || []).filter((b) => String(b.status || "").toLowerCase() === "waiting_admin");
        if (all.length === 0) {
          reply = "✅ Tidak ada booking CASH yang menunggu approval.";
        } else {
          const lines = all
            .map((b) => `• ${b.id} | ${b.consoleType} | ${b.startTime} | ${b.duration} jam | ${b.date || "-"} | ${b.totalPrice ?? "-"}K`)
            .join("\n");

          reply = `
⏳ *PENDING CASH (Total: ${all.length})*

${lines}

Approve/Reject via tombol pada notifikasi admin, atau gunakan *DEL <KODE>* untuk menghapus.
`;
        }
        break;
      }

      case "ADMIN_DELETE":
        reply = handleAdminDelete(textRaw);
        break;

      case "BOOKING": {
        // Quote dulu (sesuai AC: total harga sebelum pemesanan)
        // Membership kini purchase-based: hanya membership yang statusnya ACTIVE yang memberi diskon.
        const defaultMembership = userPrefs.getActiveMembershipLevel(accountId);
        const quoteResult = await bookingService.quoteBooking(textRaw, {
          from: msg.from?.username || msg.from?.id || "unknown",
          defaultMembership
        });

        if (!quoteResult.success) {
          reply = quoteResult.message;
          break;
        }

        // simpan pending untuk memilih metode pembayaran
        setPending(chatId, { quote: quoteResult.quote, stage: "AWAIT_PAYMENT" });

        reply = `
🧾 *RINGKASAN PESANAN (Belum diproses)*

Console : ${quoteResult.quote.consoleType}
Tanggal : ${quoteResult.quote.date}
Mulai   : ${quoteResult.quote.startTime}
Durasi  : ${quoteResult.quote.duration} jam
Member  : ${quoteResult.quote.membership || "-"}
Snack   : ${quoteResult.quote.snackSummary || "-"}

Harga Sewa (setelah diskon): *${quoteResult.quote.rentalPrice}K*
Harga Snack               : *${quoteResult.quote.snackPrice}K*
Total                     : *${quoteResult.quote.totalPrice}K*

Pilih metode pembayaran:
• Klik tombol *QRIS* / *CASH* di bawah, atau ketik *QRIS* / *CASH*.

Ketik *BATAL* untuk membatalkan.
`;
        replyMarkup = paymentKeyboard();
        break;
      }

      default:
        reply = "Maaf, saya tidak mengerti. Ketik *MENU* untuk melihat pilihan.";
    }

    if (reply) {
      const opts = { parse_mode: "Markdown" };
      if (replyMarkup) opts.reply_markup = replyMarkup;
      await bot.sendMessage(chatId, reply, opts);
    }
  } catch (err) {
    console.error("Telegram bot error:", err);
    await bot.sendMessage(chatId, "Terjadi kesalahan server. Silakan coba lagi nanti.");
  }
});