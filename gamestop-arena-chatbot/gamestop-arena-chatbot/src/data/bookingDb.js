// src/data/bookingDb.js
import fs from "fs";
import path from "path";

const bookings = [];
const filePath = path.resolve("bookings.json");

// Load data awal dari file (jika ada)
try {
  if (fs.existsSync(filePath)) {
    const raw = fs.readFileSync(filePath, "utf-8") || "[]";
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      bookings.push(...parsed);
      console.log(`📂 bookingDb: ${parsed.length} booking dimuat dari bookings.json`);
    }
  }
} catch (err) {
  console.error("⚠️ Gagal membaca bookings.json saat inisialisasi:", err.message);
}

/**
 * Simulasi "insert" ke database:
 * - Simpan ke array (in-memory)
 * - Tulis juga ke file bookings.json di root project
 */
function saveToFile() {
  try {
    fs.writeFileSync(filePath, JSON.stringify(bookings, null, 2));
    console.log("💾 bookings.json tersimpan");
  } catch (err) {
    console.error("⚠️ Gagal menyimpan ke file bookings.json:", err.message);
  }
}

function addBooking(booking) {
  bookings.push(booking);
  saveToFile();
}

function getBookings() {
  return bookings;
}

function deleteBookingById(id) {
  const index = bookings.findIndex((b) => b.id === id);
  if (index === -1) return false;

  bookings.splice(index, 1);
  saveToFile();
  return true;
}

const bookingDb = {
  addBooking,
  getBookings,
  deleteBookingById
};

export default bookingDb;
