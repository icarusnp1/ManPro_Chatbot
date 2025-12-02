import parser from "../utils/parser.js";

const bookingService = {
  async processBooking(text, from) {
    const parsed = parser.parseBooking(text);

    if (!parsed.success) {
      return "❌ Format salah!\nGunakan format:\n*PESAN PS5 3 JAM 14:00*";
    }

    const { consoleType, duration, startTime } = parsed;

    // Mock ID booking
    const bookingId = "BK-" + Math.floor(Math.random() * 999999)
      .toString()
      .padStart(6, "0");

    // Di sini nanti bisa disimpan ke DB / Google Sheets jika mau

    return `
✅ *Booking Berhasil!*

Console : ${consoleType}
Durasi  : ${duration} jam
Mulai   : ${startTime}
Kode    : ${bookingId}

Tunjukkan kode ini saat datang!
`;
  }
};

export default bookingService;
