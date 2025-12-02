const parser = {
  parseBooking(text) {
    try {
      // Contoh: "pesan ps5 3 jam 14:00"
      const parts = text.trim().split(/\s+/);

      // cari kata 'pesan'
      const idx = parts.findIndex((p) => p.toLowerCase() === "pesan");
      if (idx === -1) return { success: false };

      // Minimal: pesan <console> <durasi> jam <waktu>
      if (parts.length < idx + 4) {
        return { success: false };
      }

      const consoleType = parts[idx + 1]?.toUpperCase();
      const duration = parseInt(parts[idx + 2]);
      // contoh: parts[idx+3] = 'jam', parts[idx+4] = '14:00'
      const startTime = parts[idx + 4] || parts[idx + 3];

      if (!consoleType || isNaN(duration) || !startTime) {
        return { success: false };
      }

      return {
        success: true,
        consoleType,
        duration,
        startTime
      };
    } catch (err) {
      return { success: false };
    }
  }
};

export default parser;
