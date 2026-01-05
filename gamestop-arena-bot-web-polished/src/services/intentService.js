const intentService = {
  detectIntent(text) {
    if (!text) return "UNKNOWN";
    const t = text.toLowerCase().trim();

    // Help / guidance intents (simple rule-based NLP)
    if (/^(help|bantuan|tolong|cara\s+pakai|panduan)$/.test(t)) return "HELP";
    if (/^(id|akun)$/.test(t)) return "ACCOUNT_ID";
    if (/(telegram\s*id|user\s*id|id\s*telegram|id\s*user|id\s*saya|akun\s*saya)/.test(t)) return "HELP_ID";
    if (/(gimana|bagaimana|cara).*(booking|pesan|sewa)/.test(t)) return "HELP_BOOKING";
    if (/(gimana|bagaimana|cara).*(bayar|pembayaran|qris|cash)/.test(t)) return "HELP_PAYMENT";
    if (/(gimana|bagaimana|cara).*(member|membership|diskon)/.test(t)) return "HELP_MEMBER";

    if (t === "admin") return "ADMIN_MENU";
    if (t.startsWith("list booking")) return "ADMIN_LIST";
    if (t.startsWith("list pending")) return "ADMIN_PENDING";
    if (t.startsWith("del ") || t.startsWith("hapus ")) return "ADMIN_DELETE";

    if (t.startsWith("cek ")) return "CHECK_AVAILABILITY";

    // Prioritas BOOKING: perintah PESAN/BOOKING harus menang walau ada kata "snack"
    if (/\bpesan\b/.test(t) || /\bbooking\b/.test(t)) return "BOOKING";

    if (t === "menu" || t.includes("menu")) return "MENU";
    if (t.includes("harga") || t.includes("price")) return "PRICE";

    // SNACK khusus jika command dimulai dengan "SNACK"
    if (/^snack\b/.test(t)) return "SNACK";

    if (t.startsWith("setmember") || t.startsWith("set member") || t.startsWith("ubah member")) return "SET_MEMBER";
    if (t.startsWith("clearmember") || t.startsWith("clear member") || t.startsWith("hapus member")) return "CLEAR_MEMBER";
    if (t.includes("member") || t.includes("membership")) return "MEMBER";

    return "UNKNOWN";
  },

  getMenu() {
    return `
🎮 *GAMESTOP ARENA MENU*
1. Harga sewa → ketik *HARGA*
2. Booking → ketik *PESAN PS4 3 JAM 14:00 09/12/2025* (boleh tambah *SNACK ...*)
3. Cek ketersediaan → ketik *CEK PS5 14:00 09/12/2025*
4. Snack & Minuman → ketik *SNACK*
5. Membership → ketik *MEMBER*
6. Lihat Telegram User ID → ketik *ID*

Catatan:
• Setelah *PESAN...*, bot akan minta metode pembayaran: *QRIS* atau *CASH*.
• QRIS (dummy) → booking *langsung confirmed* setelah klik *SUDAH BAYAR*.
• CASH → booking menunggu persetujuan admin.
• Ketik *BATAL* untuk membatalkan proses.
`;
  },

  getHelp() {
    return `
ℹ️ *BANTUAN CEPAT*

• Cara booking:
  *PESAN PS5 3 JAM 14:00 22/01/2026*
  (opsional snack) *... SNACK INDOMIE 1 ESTEHM 2*

• Setelah ringkasan muncul, pilih pembayaran:
  ketik *QRIS* atau *CASH*.

• Lihat Telegram User ID (untuk membership/diskon di web):
  ketik *ID*

Ketik *MENU* untuk daftar fitur.
`;
  },

  getHelpId() {
    return `
🪪 *Cara menemukan Telegram User ID*

Ketik *ID* di chat ini. Bot akan menampilkan *User ID* Anda.
User ID tersebut dipakai sebagai Account ID di website (membership & diskon).
`;
  },

  getHelpBooking() {
    return `
🧾 *Cara booking (Telegram)*

Format:
*PESAN <KONSOL> <DURASI> JAM <JAM_MULAI> <TANGGAL> [SNACK ...]*

Contoh:
*PESAN PS5 3 JAM 14:00 22/01/2026*
*PESAN PS5 3 JAM 14:00 22/01/2026 SNACK INDOMIE 1 ESTEHM 2*

Setelah itu, pilih pembayaran: *QRIS* atau *CASH*.
`;
  },

  getHelpPayment() {
    return `
💳 *Pembayaran*

• *QRIS* (dummy)
  Setelah pilih QRIS, klik tombol *SUDAH BAYAR* → booking otomatis *confirmed*.

• *CASH*
  Booking dibuat dengan status *waiting_admin* → admin harus approve dulu.
`;
  },

  getHelpMember() {
    return `
💳 *Membership & Diskon*

Membership harus dibeli terlebih dahulu via website.
Jika membership Anda *aktif*, diskon akan otomatis diterapkan ke *sewa console* (snack tidak didiskon).

Untuk pembelian di web Anda butuh Telegram User ID.
Ketik *ID* untuk melihat User ID Anda.
`;
  },

  getPriceList() {
    return `
📌 *DAFTAR HARGA (Per Jam & Paket)*

*PS4 Pro*
• 1 Jam: 8K
• 3 Jam: 21K
• 5 Jam: 35K
• 1 Hari (24 jam): 110K

*PS5*
• 1 Jam: 15K
• 3 Jam: 35K
• 5 Jam: 65K
• 1 Hari (24 jam): 210K

*Nintendo Switch V2*
• 1 Jam: 35K
• 3 Jam: 80K
• 5 Jam: 130K
• 1 Hari (24 jam): 220K

*VR Headset*
• 1 Jam: 30K
• 3 Jam: 75K

Contoh:
*PESAN PS5 3 JAM 14:00 09/12/2025*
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

Cara pesan snack bareng booking:
*PESAN PS5 3 JAM 14:00 09/12/2025 SNACK INDOMIE 1 ESTEHM 2*
`;
  },

  getMembershipInfo() {
    return `
💳 *MEMBERSHIP GAMESTOP ARENA*

Membership harus *dibeli terlebih dahulu* (via web).
Jika membership Anda *aktif*, diskon akan otomatis diterapkan ke *harga sewa console*.

Level & diskon:
• *Silver* → diskon 10% sewa
• *Gold* → diskon 20% sewa
• *Platinum* → diskon 30% sewa

Catatan:
• Diskon hanya untuk *sewa console* (snack tidak didiskon).
• Pembelian via *QRIS* (dummy) aktif otomatis; via *Cash* perlu approval admin.
• Untuk melihat Telegram User ID Anda: ketik *ID*.
`;
  },

  getAdminMenu() {
    return `
🛠 *ADMIN PANEL — GAMESTOP ARENA*

Perintah admin:
• *LIST BOOKING* → lihat semua booking
• *LIST PENDING* → booking cash menunggu approval
• *DEL BK-123456* → hapus booking berdasarkan kode
• *ADMIN* → lihat menu admin ini lagi
`;
  }
};

export default intentService;
