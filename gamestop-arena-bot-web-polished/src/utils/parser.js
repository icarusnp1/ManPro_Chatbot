const MEMBERSHIPS = new Set(["SILVER", "GOLD", "PLATINUM"]);

function normalizeTime(token) {
  if (!token) return null;
  if (/^\d{1,2}$/.test(token)) return token.padStart(2, "0") + ":00";
  if (/^\d{1,2}\.\d{2}$/.test(token)) return token.replace(".", ":");
  if (/^\d{1,2}:\d{2}$/.test(token)) return token.padStart(5, "0");
  return token;
}

function isDate(token) {
  return /^\d{2}\/\d{2}\/\d{4}$/.test(token);
}

const parser = {
  parseBooking(text) {
    try {
      const parts = (text || "").trim().split(/\s+/);
      const idx = parts.findIndex((p) => p.toLowerCase() === "pesan");
      if (idx === -1) return { success: false };

      const consoleType = (parts[idx + 1] || "").toUpperCase();
      const duration = parseInt(parts[idx + 2] || "", 10);
      const jamToken = (parts[idx + 3] || "").toLowerCase();

      if (!consoleType || isNaN(duration) || jamToken !== "jam") return { success: false };

      const timeTokenRaw = parts[idx + 4] || "";
      const startTime = normalizeTime(timeTokenRaw);

      let date = null;
      for (let i = idx + 5; i < parts.length; i++) {
        if (isDate(parts[i])) { date = parts[i]; break; }
      }

      let membership = "";
      for (let i = idx + 5; i < parts.length; i++) {
        const up = (parts[i] || "").toUpperCase();
        if (MEMBERSHIPS.has(up)) {
          membership = up[0] + up.slice(1).toLowerCase();
          break;
        }
      }

      // Snack parsing yang lebih fleksibel:
      // mendukung nama multi-kata seperti "es teh manis" tanpa perlu underscore.
      // Format: SNACK <nama...> <qty> <nama...> <qty> ...
      const snackItems = [];
      const snackIdx = parts.findIndex((p) => p.toLowerCase() === "snack");
      if (snackIdx !== -1) {
        let i = snackIdx + 1;
        while (i < parts.length) {
          // kumpulkan token nama sampai bertemu angka qty
          const nameTokens = [];
          while (i < parts.length && !/^[0-9]+$/.test(parts[i])) {
            // berhenti jika user mulai mengetik field lain (membership) setelah snack
            const up = (parts[i] || "").toUpperCase();
            if (MEMBERSHIPS.has(up)) break;
            // juga berhenti jika token terlihat seperti tanggal
            if (isDate(parts[i])) break;
            nameTokens.push(parts[i]);
            i += 1;
          }

          if (!nameTokens.length) break;
          const qtyStr = parts[i];
          const qty = parseInt(qtyStr, 10);
          if (!qtyStr || isNaN(qty) || qty <= 0) break;

          snackItems.push({ name: nameTokens.join(" ").toUpperCase(), qty });
          i += 1;
        }
      }

      return { success: true, consoleType, duration, startTime, date, membership, snackItems };
    } catch {
      return { success: false };
    }
  }
};

export default parser;
