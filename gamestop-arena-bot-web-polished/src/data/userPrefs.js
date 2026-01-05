import fs from "fs";
import path from "path";

const DATA_DIR = path.resolve(process.cwd(), "src", "data");
const PREFS_FILE = path.join(DATA_DIR, "userPrefs.json");

function ensureFile() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(PREFS_FILE)) fs.writeFileSync(PREFS_FILE, JSON.stringify({}, null, 2));
}

function readAll() {
  ensureFile();
  try {
    return JSON.parse(fs.readFileSync(PREFS_FILE, "utf-8")) || {};
  } catch {
    return {};
  }
}

function writeAll(obj) {
  ensureFile();
  fs.writeFileSync(PREFS_FILE, JSON.stringify(obj, null, 2));
}

export default {
  /**
   * Membership model (purchase-based)
   * Stored by "accountId".
   * Recommended accountId: Telegram *user id* (msg.from.id). This is stable across chats.
   * all[accountId].membership = { level: "Silver"|"Gold"|"Platinum", status: "active"|"pending", method: "qris"|"cash", purchasedAt, approvedAt }
   */
  getMembershipRecord(accountId) {
    const all = readAll();
    return (all[String(accountId)] || {}).membership || null;
  },

  getActiveMembershipLevel(accountId) {
    const rec = this.getMembershipRecord(accountId);
    if (!rec) return "";
    if ((rec.status || "").toLowerCase() !== "active") return "";
    return rec.level || "";
  },

  requestMembership(accountId, level, method) {
    const all = readAll();
    const key = String(accountId);
    all[key] = all[key] || {};
    all[key].membership = {
      level,
      method,
      status: method === "qris" ? "active" : "pending",
      purchasedAt: new Date().toISOString(),
      approvedAt: method === "qris" ? new Date().toISOString() : ""
    };
    writeAll(all);
    return all[key].membership;
  },

  approveMembership(accountId) {
    const all = readAll();
    const key = String(accountId);
    if (!all[key] || !all[key].membership) return false;
    all[key].membership.status = "active";
    all[key].membership.approvedAt = new Date().toISOString();
    writeAll(all);
    return true;
  },

  clearMembership(accountId) {
    const all = readAll();
    const key = String(accountId);
    if (!all[key]) return false;
    delete all[key].membership;
    writeAll(all);
    return true;
  },

  // Admin utilities
  listAll() {
    return readAll();
  }
};
