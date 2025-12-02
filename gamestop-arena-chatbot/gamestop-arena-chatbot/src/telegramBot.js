import dotenv from "dotenv";
import TelegramBot from "node-telegram-bot-api";
import intentService from "./services/intentService.js";
import bookingService from "./services/bookingService.js";

dotenv.config();

const token = process.env.TELEGRAM_BOT_TOKEN;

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
`;

  bot.sendMessage(chatId, welcome, { parse_mode: "Markdown" });
});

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

      case "BOOKING":
        reply = await bookingService.processBooking(
          textRaw,
          msg.from?.username || msg.from?.id
        );
        break;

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
