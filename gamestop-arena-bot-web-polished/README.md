# GameStop Arena — Telegram Bot + Web Dashboard

## Fitur
- Booking console (PS4/PS5/SWITCH/VR) dengan validasi bentrok
- Snack & minuman (bisa digabung dalam perintah booking)
- Membership discount
- Reminder Telegram otomatis 10 menit sebelum mulai (butuh chatId tersimpan)
- Web:
  - Public Booking page (quote, check availability, confirm)
  - Admin dashboard (analytics + grafik + table + delete + export CSV)

## Setup
1. Install:
   ```bash
   npm install
   ```
2. Buat `.env` dari `.env.example`
3. Jalankan Telegram bot:
   ```bash
   npm start
   ```
4. Jalankan Web:
   ```bash
   npm run web
   ```
   Buka:
   - http://localhost:3000/ (public)
   - http://localhost:3000/admin.html (admin)

## Admin Token
Set `WEB_ADMIN_TOKEN` di `.env`, lalu masukkan token tersebut di halaman admin.

## Catatan Reminder
Reminder akan dikirim ke Telegram jika booking memiliki `chatId` (diisi dari Telegram atau dari web).
