const parser = {
  parseBooking(text) {
    try {
      // Contoh format:
      // "PESAN PS5 3 JAM 14:00 09/12/2025"
      // atau versi lama:
      // "PESAN PS5 3 JAM 14:00"
      const parts = text.trim().split(/\s+/);

      // cari kata 'pesan'
      const idx = parts.findIndex((p) => p.toLowerCase() === "pesan");
      if (idx === -1) return { success: false };

      // Minimal tetap butuh: pesan <console> <durasi> jam <waktu>
      if (parts.length < idx + 4) {
        return { success: false };
      }

      const consoleType = parts[idx + 1]?.toUpperCase();
      const duration = parseInt(parts[idx + 2]);

      // contoh: parts[idx+3] = 'jam', parts[idx+4] = '14:00'
      const timeToken = parts[idx + 4] || parts[idx + 3];

      if (!consoleType || isNaN(duration) || !timeToken) {
        return { success: false };
      }

      // Cari token yang mirip tanggal (dd/mm/yyyy) setelah timeToken
      let bookingDate = null;
      for (let i = idx + 5; i < parts.length; i++) {
        const token = parts[i];
        if (/^\d{2}\/\d{2}\/\d{4}$/.test(token)) {
          bookingDate = token;
          break;
        }
      }

      return {
        success: true,
        consoleType,
        duration,
        startTime: timeToken,
        date: bookingDate // bisa null kalau tidak diisi
      };
    } catch (err) {
      return { success: false };
    }
  }
};

export default parser;
