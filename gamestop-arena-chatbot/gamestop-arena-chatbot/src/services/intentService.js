const intentService = {
  detectIntent(text) {
    if (!text) return "UNKNOWN";

    const t = text.toLowerCase();

    if (t.includes("menu")) return "MENU";
    if (t.includes("harga") || t.includes("price")) return "PRICE";
    if (t.includes("pesan") || t.includes("booking")) return "BOOKING";

    return "UNKNOWN";
  },

  getMenu() {
    return `
🎮 *GAMESTOP ARENA MENU*
1. Harga sewa → ketik *HARGA*
2. Booking → ketik *PESAN PS4 3 JAM 14:00*
3. Snack & Minuman → ketik *SNACK*
4. Membership → ketik *MEMBER*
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
  }
};

export default intentService;
