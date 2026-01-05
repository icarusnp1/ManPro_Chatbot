import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";

import bookingService from "../services/bookingService.js";
import bookingDb from "../data/bookingDb.js";
import userPrefs from "../data/userPrefs.js";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, "public");

const PORT = parseInt(process.env.WEB_PORT || "3000", 10);
const ADMIN_TOKEN = process.env.WEB_ADMIN_TOKEN || "";

// Static files
app.use("/", express.static(PUBLIC_DIR, { extensions: ["html"] }));

function requireAdmin(req, res, next) {
  const token = (req.headers["x-admin-token"] || "").toString();
  if (!ADMIN_TOKEN || token !== ADMIN_TOKEN) {
    return res.status(401).json({ ok: false, message: "Unauthorized" });
  }
  return next();
}

function computeAnalytics(bookings = []) {
  const byDate = new Map(); // date -> {count, revenue}
  const consoleCounts = new Map();
  const snackCounts = new Map(); // item -> qty
  let totalRevenue = 0;
  let totalSnackRevenue = 0;

  for (const b of bookings) {
    const d = b.date || "UNKNOWN";
    const total = Number(b.totalPrice || 0);
    totalRevenue += total;

    const current = byDate.get(d) || { date: d, count: 0, revenue: 0 };
    current.count += 1;
    current.revenue = Math.round((current.revenue + total) * 100) / 100;
    byDate.set(d, current);

    const c = (b.consoleType || "UNKNOWN").toUpperCase();
    consoleCounts.set(c, (consoleCounts.get(c) || 0) + 1);

    // snackSummary format: "INDOMIE x1, ESTEHM x2"
    const ss = (b.snackSummary || "").trim();
    if (ss) {
      const parts = ss.split(",").map((x) => x.trim()).filter(Boolean);
      for (const p of parts) {
        const m = /^(.+?)\s*x(\d+)$/i.exec(p);
        if (!m) continue;
        const name = m[1].trim().toUpperCase();
        const qty = parseInt(m[2], 10);
        if (!qty || qty <= 0) continue;
        snackCounts.set(name, (snackCounts.get(name) || 0) + qty);
      }
      // optional: if snackPrice exists in quote, but booking stored doesn't
      // We'll approximate snack revenue from totalPrice? Not available; keep 0.
    }
  }

  const dateSeries = Array.from(byDate.values()).sort((a, b) => {
    // sort by dd/mm/yyyy
    const parse = (s) => {
      const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
      if (!m) return 0;
      return new Date(parseInt(m[3],10), parseInt(m[2],10)-1, parseInt(m[1],10)).getTime();
    };
    return parse(a.date) - parse(b.date);
  });

  const consoleSeries = Array.from(consoleCounts.entries()).map(([label, value]) => ({ label, value }))
    .sort((a,b)=>b.value-a.value);

  const snackSeries = Array.from(snackCounts.entries()).map(([label, value]) => ({ label, value }))
    .sort((a,b)=>b.value-a.value)
    .slice(0, 10);

  // Today's quick metrics (by local date)
  const now = new Date();
  const todayStr = String(now.getDate()).padStart(2, "0") + "/" + String(now.getMonth()+1).padStart(2, "0") + "/" + now.getFullYear();
  const todays = bookings.filter((b) => (b.date || "") === todayStr);
  const todaysRevenue = todays.reduce((s,b)=>s+Number(b.totalPrice||0),0);

  return {
    totalBookings: bookings.length,
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    todayStr,
    todaysBookings: todays.length,
    todaysRevenue: Math.round(todaysRevenue * 100) / 100,
    dateSeries,
    consoleSeries,
    snackSeries
  };
}

// Health
app.get("/api/health", (req,res)=>res.json({ok:true}));

// Public: quote booking using same text command
app.post("/api/quote", async (req, res) => {
  const { text, from, accountId, chatId } = req.body || {};
  // Membership is keyed by accountId (recommended: Telegram User ID).
  const key = (accountId ?? chatId ?? "").toString();
  const activeMembership = key ? userPrefs.getActiveMembershipLevel(key) : "";
  const result = await bookingService.quoteBooking(String(text || ""), {
    from: from || "web-user",
    defaultMembership: activeMembership
  });
  return res.json(result);
});

// Public: confirm booking (requires quote object)
app.post("/api/confirm", async (req, res) => {
  const { quote, from, chatId, paymentMethod, markPaid } = req.body || {};
  const result = await bookingService.confirmBooking(quote, {
    from: from || "web-user",
    chatId: chatId ?? null,
    paymentMethod: paymentMethod || "qris",
    markPaid: !!markPaid
  });
  return res.json(result);
});

// Public: membership purchase (dummy)
app.post("/api/membership/purchase", (req, res) => {
  const { accountId, chatId, level, method } = req.body || {};
  const key = (accountId ?? chatId ?? "").toString();
  if (!key) return res.status(400).json({ ok: false, message: "accountId wajib (gunakan Telegram User ID)" });
  const lvl = (level || "").toLowerCase();
  const normalized = lvl ? (lvl[0].toUpperCase() + lvl.slice(1)) : "";
  if (!normalized || !["Silver", "Gold", "Platinum"].includes(normalized)) {
    return res.status(400).json({ ok: false, message: "Level membership tidak valid" });
  }
  const m = (method || "qris").toLowerCase();
  if (!["qris", "cash"].includes(m)) return res.status(400).json({ ok: false, message: "Method tidak valid" });
  const rec = userPrefs.requestMembership(key, normalized, m);
  return res.json({ ok: true, membership: rec });
});

app.get("/api/membership/status", (req, res) => {
  const accountId = req.query.accountId;
  const chatId = req.query.chatId; // backward compat
  const key = (accountId ?? chatId ?? "").toString();
  if (!key) return res.json({ ok: true, membership: null });
  return res.json({ ok: true, membership: userPrefs.getMembershipRecord(key) });
});

// Public: check availability
app.post("/api/check", async (req, res) => {
  const { consoleType, startTime, date, durationHours } = req.body || {};
  const result = await bookingService.checkAvailability({
    consoleType,
    startTime,
    date,
    durationHours: Number(durationHours || 1)
  });
  return res.json(result);
});

// Admin: list bookings
app.get("/api/admin/bookings", requireAdmin, (req, res) => {
  const all = bookingDb.getBookings() || [];
  res.json({ ok: true, bookings: all });
});

// Admin: approve/reject cash bookings
app.post("/api/admin/bookings/:id/approve", requireAdmin, (req, res) => {
  const id = req.params.id;
  const ok = bookingDb.updateBookingById(id, {
    status: "confirmed",
    paymentStatus: "paid",
    paidAt: new Date().toISOString()
  });
  res.json({ ok, id });
});

app.post("/api/admin/bookings/:id/reject", requireAdmin, (req, res) => {
  const id = req.params.id;
  const ok = bookingDb.updateBookingById(id, { status: "canceled" });
  res.json({ ok, id });
});

// Admin: list memberships
app.get("/api/admin/memberships", requireAdmin, (req, res) => {
  const all = userPrefs.listAll();
  const items = Object.entries(all)
    .map(([accountId, v]) => ({ accountId, membership: v.membership || null }))
    .filter((x) => x.membership);
  res.json({ ok: true, items });
});

app.post("/api/admin/memberships/:accountId/approve", requireAdmin, (req, res) => {
  const accountId = req.params.accountId;
  const ok = userPrefs.approveMembership(accountId);
  res.json({ ok, accountId });
});

// Admin: delete
app.delete("/api/admin/bookings/:id", requireAdmin, (req,res)=>{
  const id = req.params.id;
  const ok = bookingDb.deleteBookingById(id);
  res.json({ ok, id });
});

// Admin: analytics
app.get("/api/admin/analytics", requireAdmin, (req,res)=>{
  const all = bookingDb.getBookings() || [];
  res.json({ ok: true, analytics: computeAnalytics(all) });
});

// Admin: export CSV
app.get("/api/admin/export.csv", requireAdmin, (req,res)=>{
  const all = bookingDb.getBookings() || [];
  const headers = ["id","user","chatId","consoleType","duration","startTime","date","membership","snackSummary","totalPrice","reminderSentAt","createdAt"];
  const escape = (v) => {
    const s = String(v ?? "");
    if (/[",\n]/.test(s)) return '"' + s.replace(/"/g,'""') + '"';
    return s;
  };
  const lines = [headers.join(",")].concat(all.map((b)=>headers.map((h)=>escape(b[h])).join(",")));
  res.setHeader("Content-Type","text/csv; charset=utf-8");
  res.setHeader("Content-Disposition","attachment; filename=bookings.csv");
  res.send(lines.join("\n"));
});

app.listen(PORT, () => {
  console.log(`🌐 Web server running on http://localhost:${PORT}`);
  console.log(`🔐 Admin token ${ADMIN_TOKEN ? "is set" : "is NOT set (set WEB_ADMIN_TOKEN in .env)"}`);
});
