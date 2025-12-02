const intentService = {
  detectIntent(text) {
    if (!text) return "UNKNOWN";

    const t = text.toLowerCase().trim();

    // Admin intents
    if (t === "admin") return "ADMIN_MENU";
    if (t.startsWith("list booking")) return "ADMIN_LIST";
    if (t.startsWith("del ") || t.startsWith("hapus ")) return "ADMIN_DELETE";

    // CEK availability
    if (t.startsWith("cek ")) return "CHECK_AVAILABILITY";

    if (t.includes("menu")) return "MENU";
    if (t.includes("harga") || t.includes("price")) return "PRICE";
    if (t.includes("snack")) return "SNACK";
    if (t.includes("member") || t.includes("membership")) return "MEMBER";
    if (t.includes("pesan") || t.includes("booking")) return "BOOKING";

    return "UNKNOWN";
  },

  getMenu() {
    return `
🎮 *GAMESTOP ARENA MENU*
1. Harga sewa → ketik *HARGA*
2. Booking → ketik *PESAN PS4 3 JAM 14:00*
3. Cek ketersediaan → ketik *CEK PS5 14:00*
4. Snack & Minuman → ketik *SNACK*
5. Membership → ketik *MEMBER*
`;
  },

  getPriceList() {
    return `
📌 *DAFTAR HARGA (Per Jam & Paket)*

*PS4 Pro*
• 1 Jam: 8K
• 3 Jam: 21K
• 5 Jam: 35K
• 1 Hari: 110K

*PS5*
• 1 Jam: 15K
• 3 Jam: 35K
• 5 Jam: 65K
• 1 Hari: 210K

*Nintendo Switch V2*
• 1 Jam: 35K
• 3 Jam: 80K
• 5 Jam: 130K
• 1 Hari: 220K

*VR Headset*
• 1 Jam: 30K
• 3 Jam: 75K

Ketik: *PESAN PS5 3 JAM 14:00* untuk booking.
`;
  },

  getSnackMenu() {
    return `
🍟 *SNACK & MINUMAN GAMESTOP ARENA* 🥤

*Snack:*
• Indomie Rebus/Goreng : 8K
• Kentang Goreng        : 10K
• Sosis Bakar           : 10K
• Roti Bakar            : 8K

*Minuman:*
• Es Teh Manis          : 5K
• Kopi Susu             : 8K
• Air Mineral           : 4K
• Minuman Botol/Kaleng  : 8K–10K

Ketik *PESAN PS5 3 JAM 14:00* untuk sekalian booking konsol. 😉
`;
  },

  getMembershipInfo() {
    return `
💳 *MEMBERSHIP GAMESTOP ARENA*

*Silver – 100K / bulan*
• Diskon 10% sewa
• 1x Indomie + minuman

*Gold – 190K / bulan*
• Diskon 20% sewa
• 2x makanan

*Platinum – 270K / bulan*
• Diskon 30% sewa
• 4x makanan
• Prioritas booking (antrian diprioritaskan)

Ketik *PESAN PS5 3 JAM 14:00* untuk booking,
atau tanya admin untuk daftar membership. 🎮
`;
  },

  getAdminMenu() {
    return `
🛠 *ADMIN PANEL — GAMESTOP ARENA*

Perintah admin:
• *LIST BOOKING* → lihat semua booking
• *DEL BK-123456* → hapus booking berdasarkan kode
• *ADMIN* → lihat menu admin ini lagi
`;
  }
};

export default intentService;
