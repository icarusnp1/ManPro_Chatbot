const $ = (id) => document.getElementById(id);

const snackCatalog = [
  { key: "INDOMIE", label: "Indomie", hint: "8K" },
  { key: "KENTANG", label: "Kentang Goreng", hint: "10K" },
  { key: "SOSIS", label: "Sosis Bakar", hint: "10K" },
  { key: "ROTI", label: "Roti Bakar", hint: "8K" },
  { key: "ESTEHM", label: "Es Teh Manis", hint: "5K" },
  { key: "KOPISUSU", label: "Kopi Susu", hint: "8K" },
  { key: "AIRMINERAL", label: "Air Mineral", hint: "4K" },
  { key: "MINUMANBOTOL", label: "Minuman Botol/Kaleng", hint: "9K" }
];

let state = {
  duration: 3,
  // Payment method for booking: qris auto-confirm, cash needs admin approval
  paymentMethod: "qris",
  snack: Object.fromEntries(snackCatalog.map(x => [x.key, 0])),
  lastQuote: null
};

function toast(msg) {
  const t = $("toast");
  const tx = $("toastText");
  tx.textContent = msg;
  t.classList.remove("hidden");
  setTimeout(() => t.classList.add("hidden"), 2500);
}

function isoDateToDDMMYYYY(iso) {
  if (!iso) return "";
  const [y,m,d] = iso.split("-");
  if (!y || !m || !d) return "";
  return `${d}/${m}/${y}`;
}

function ddmmyyyyToIso(s) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s || "");
  if (!m) return "";
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function setBadge(text, tone="neutral") {
  const b = $("badgeStatus");
  b.textContent = text;
  b.className = "text-xs px-3 py-1 rounded-full border bg-slate-800/70 border-slate-700 text-slate-200";
  if (tone === "ok") b.className = "text-xs px-3 py-1 rounded-full border bg-emerald-900/40 border-emerald-700 text-emerald-200";
  if (tone === "warn") b.className = "text-xs px-3 py-1 rounded-full border bg-amber-900/40 border-amber-700 text-amber-200";
  if (tone === "bad") b.className = "text-xs px-3 py-1 rounded-full border bg-rose-900/40 border-rose-700 text-rose-200";
}

function renderSnack() {
  const grid = $("snackGrid");
  grid.innerHTML = "";
  snackCatalog.forEach((s) => {
    const qty = state.snack[s.key] || 0;
    const card = document.createElement("div");
    card.className = "p-3 rounded-2xl border border-slate-800 bg-slate-950/50 flex items-center justify-between";
    card.innerHTML = `
      <div>
        <div class="font-medium">${s.label}</div>
        <div class="text-xs text-slate-400">${s.hint}</div>
      </div>
      <div class="flex items-center gap-2">
        <button class="btnMinus h-9 w-9 rounded-xl border border-slate-800 hover:border-slate-600 bg-slate-900/30">-</button>
        <div class="w-8 text-center font-semibold">${qty}</div>
        <button class="btnPlus h-9 w-9 rounded-xl border border-slate-800 hover:border-slate-600 bg-slate-900/30">+</button>
      </div>
    `;
    card.querySelector(".btnMinus").onclick = () => { state.snack[s.key] = Math.max(0, qty-1); renderSnack(); buildCommand(); };
    card.querySelector(".btnPlus").onclick = () => { state.snack[s.key] = qty+1; renderSnack(); buildCommand(); };
    grid.appendChild(card);
  });
}

function selectDuration(d) {
  state.duration = d;
  document.querySelectorAll(".durBtn").forEach(btn => {
    const on = Number(btn.dataset.duration) === d;
    btn.className = on
      ? "durBtn px-3 py-2 rounded-xl border border-indigo-500 bg-indigo-600/30 text-sm"
      : "durBtn px-3 py-2 rounded-xl border border-slate-800 bg-slate-950/50 hover:border-slate-600 text-sm";
  });
  buildCommand();
}

function selectPayment(method) {
  state.paymentMethod = method;
  document.querySelectorAll(".payBtn").forEach(btn => {
    const on = (btn.dataset.pay || "") === method;
    btn.className = on
      ? "payBtn px-4 py-2 rounded-xl border border-indigo-500 bg-indigo-600/30 text-sm"
      : "payBtn px-4 py-2 rounded-xl border border-slate-800 bg-slate-950/50 hover:border-slate-600 text-sm";
  });
}

function buildSnackCommandPart() {
  const parts = [];
  for (const s of snackCatalog) {
    const qty = state.snack[s.key] || 0;
    if (qty > 0) {
      // use friendly names in command
      const name = s.label.toUpperCase();
      parts.push(name, String(qty));
    }
  }
  if (!parts.length) return "";
  return " SNACK " + parts.join(" ");
}

function buildCommand() {
  const consoleType = $("consoleType").value;
  const duration = state.duration;
  const time = $("time").value || "14:00";
  const date = isoDateToDDMMYYYY($("date").value);
  const snack = buildSnackCommandPart();

  // Membership tidak ditulis di command; diskon otomatis kalau Account ID (Telegram User ID) punya membership aktif.
  const cmd = `PESAN ${consoleType} ${duration} JAM ${time} ${date}${snack}`.trim();
  $("command").value = cmd;
}

function resetAll() {
  state.duration = 3;
  state.paymentMethod = "qris";
  state.lastQuote = null;
  for (const k in state.snack) state.snack[k] = 0;
  $("from").value = "";
  $("chatId").value = "";
  $("consoleType").value = "PS5";
  $("time").value = "14:00";
  // keep date
  selectDuration(3);
  selectPayment("qris");
  renderSnack();
  buildCommand();
  hidePanel();
  setBadge("Siap");
}

function showPanel(text) {
  $("panelText").textContent = text;
  $("panel").classList.remove("hidden");
}

function hidePanel() {
  $("panel").classList.add("hidden");
}

async function api(path, opts) {
  const res = await fetch(path, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Request failed");
  return data;
}

async function doQuote() {
  setBadge("Menghitung...", "warn");
  const text = $("command").value;
  const from = ($("from").value || "").trim() || "web-user";
  const chatIdRaw = ($("chatId").value || "").trim();
  // Single input field: gunakan Telegram User ID sebagai Account ID.
  const accountId = chatIdRaw ? Number(chatIdRaw) : null;
  const result = await api("/api/quote", {
    method: "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({ text, from, accountId })
  });

  if (!result.success) {
    setBadge("Perlu perbaikan", "bad");
    showPanel(result.message || "Gagal");
    return;
  }

  state.lastQuote = result.quote;
  const q = result.quote;
  const lines = [
    "🧾 RINGKASAN PESANAN (Preview)",
    "",
    `Console : ${q.consoleType}`,
    `Tanggal : ${q.date}`,
    `Mulai   : ${q.startTime}`,
    `Durasi  : ${q.duration} jam`,
    `Member  : ${q.membership || "-"}`,
    `Snack   : ${q.snackSummary || "-"}`,
    "",
    `Total Harga: ${q.totalPrice}K`,
  ].join("\n");

  setBadge("Preview siap", "ok");
  showPanel(lines);
  toast("Preview berhasil dibuat.");
}

async function doCheck() {
  setBadge("Cek ketersediaan...", "warn");
  const consoleType = $("consoleType").value;
  const startTime = $("time").value;
  const date = isoDateToDDMMYYYY($("date").value);
  const durationHours = state.duration;

  const result = await api("/api/check", {
    method:"POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({ consoleType, startTime, date, durationHours })
  });

  setBadge("Cek selesai", result.message.includes("✅") ? "ok" : "bad");
  showPanel(result.message);
}

async function doPayAndBook({ markPaid }) {
  if (!state.lastQuote) {
    await doQuote();
    if (!state.lastQuote) return;
  }
  setBadge("Memproses...", "warn");

  const from = ($("from").value || "").trim() || "web-user";
  const chatIdRaw = ($("chatId").value || "").trim();
  // Untuk reminder Telegram di chat privat, Chat ID umumnya sama dengan User ID.
  // Kita gunakan input ini sebagai Chat ID juga.
  const chatId = chatIdRaw ? Number(chatIdRaw) : null;

  const result = await api("/api/confirm", {
    method:"POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({
      quote: state.lastQuote,
      from,
      chatId,
      paymentMethod: state.paymentMethod,
      markPaid: !!markPaid
    })
  });

  if (!result.success) {
    setBadge("Gagal", "bad");
    showPanel(result.message || "Gagal menyimpan booking");
    return;
  }

  // QRIS: confirmed langsung. Cash: menunggu admin.
  if ((result.booking?.status || "").toLowerCase() === "waiting_admin") {
    setBadge("Menunggu admin", "warn");
    toast("Booking cash dibuat. Menunggu persetujuan admin.");
  } else {
    setBadge("Booking confirmed", "ok");
    toast("Booking berhasil dikonfirmasi.");
  }
  showPanel(result.message);
  state.lastQuote = null;
}

function copyCommand() {
  $("command").select();
  document.execCommand("copy");
  toast("Command disalin.");
}

function initDefaults() {
  // set date today
  const now = new Date();
  const iso = now.toISOString().slice(0,10);
  $("date").value = iso;
  selectDuration(3);
  selectPayment("qris");
  renderSnack();
  buildCommand();
}

function isWeekendISO(iso) {
  if (!iso) return false;
  const dt = new Date(iso + "T00:00:00");
  const day = dt.getDay();
  return day === 0 || day === 6;
}

async function refreshMembershipBadge() {
  const chatId = ($("chatId").value || "").trim();
  if (!chatId) {
    $("memberBadge").textContent = "Belum ada";
    $("memberBadge").className = "text-xs px-3 py-1 rounded-full border border-slate-700 bg-slate-800/70 text-slate-200";
    return;
  }
  const data = await api(`/api/membership/status?accountId=${encodeURIComponent(chatId)}`);
  const m = data.membership;
  if (!m) {
    $("memberBadge").textContent = "Belum ada";
    $("memberBadge").className = "text-xs px-3 py-1 rounded-full border border-slate-700 bg-slate-800/70 text-slate-200";
    return;
  }
  const st = (m.status || "").toLowerCase();
  if (st === "active") {
    $("memberBadge").textContent = `${m.level} (aktif)`;
    $("memberBadge").className = "text-xs px-3 py-1 rounded-full border bg-emerald-900/40 border-emerald-700 text-emerald-200";
  } else {
    $("memberBadge").textContent = `${m.level} (pending)`;
    $("memberBadge").className = "text-xs px-3 py-1 rounded-full border bg-amber-900/40 border-amber-700 text-amber-200";
  }
}

async function buyMembership() {
  const chatIdRaw = ($("chatId").value || "").trim();
  if (!chatIdRaw) {
    toast("Isi Telegram User ID untuk membeli membership.");
    return;
  }
  const level = $("memberPlan").value;
  const method = $("memberPayMethod").value;
  if (!level) {
    toast("Pilih plan membership.");
    return;
  }
  const res = await api("/api/membership/purchase", {
    method: "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({ accountId: Number(chatIdRaw), level, method })
  });
  if (!res.ok && res.message) {
    toast(res.message);
    return;
  }
  await refreshMembershipBadge();
  if ((res.membership?.status || "").toLowerCase() === "pending") {
    toast("Pembelian membership via cash menunggu approve admin.");
  } else {
    toast("Membership aktif. Diskon akan otomatis diterapkan.");
  }
  // perubahan membership memengaruhi harga
  state.lastQuote = null;
  setBadge("Siap");
}

document.addEventListener("DOMContentLoaded", () => {
  initDefaults();

  // Initial membership badge
  refreshMembershipBadge().catch(() => {});

  document.querySelectorAll(".durBtn").forEach(btn => btn.onclick = () => { selectDuration(Number(btn.dataset.duration)); state.lastQuote = null; });
  document.querySelectorAll(".payBtn").forEach(btn => btn.onclick = () => selectPayment(btn.dataset.pay || "qris"));

  ["consoleType","time"].forEach(id => $(id).addEventListener("change", () => { buildCommand(); state.lastQuote = null; }));
  $("date").addEventListener("change", () => {
    const iso = $("date").value;
    if (isWeekendISO(iso)) {
      $("date").value = "";
      toast("Arena libur Sabtu/Minggu. Pilih hari Senin–Jumat.");
    }
    buildCommand();
    state.lastQuote = null;
  });
  ["from"].forEach(id => $(id).addEventListener("input", () => { buildCommand(); state.lastQuote = null; }));
  $("chatId").addEventListener("input", () => {
    buildCommand();
    state.lastQuote = null;
    refreshMembershipBadge().catch(() => {});
  });

  $("btnQuote").onclick = () => doQuote().catch(e => { setBadge("Error", "bad"); showPanel(e.message); });
  $("btnCheck").onclick = () => doCheck().catch(e => { setBadge("Error", "bad"); showPanel(e.message); });
  $("btnPayAndBook").onclick = () => {
    if (state.paymentMethod === "qris") {
      // Open modal; user will mark paid
      const total = state.lastQuote ? `${state.lastQuote.totalPrice}K` : "-";
      $("payTotal").textContent = total;
      const m = $("payModal");
      m.classList.remove("hidden");
      m.classList.add("flex");
    } else {
      doPayAndBook({ markPaid: false }).catch(e => { setBadge("Error", "bad"); showPanel(e.message); });
    }
  };

  $("btnCopyCmd").onclick = copyCommand;
  $("btnCopyCmd2").onclick = copyCommand;
  $("btnReset").onclick = resetAll;
  $("btnClearSnack").onclick = () => { for (const k in state.snack) state.snack[k] = 0; renderSnack(); buildCommand(); toast("Snack dibersihkan."); };

  $("btnClosePanel").onclick = hidePanel;

  $("btnQuickPS5").onclick = () => { $("consoleType").value="PS5"; selectDuration(3); buildCommand(); toast("Preset PS5 diterapkan."); };
  $("btnQuickToday").onclick = () => { $("date").value = new Date().toISOString().slice(0,10); buildCommand(); toast("Tanggal diset hari ini."); };

  // Membership purchase
  $("btnBuyMember").onclick = () => buyMembership().catch(e => toast(e.message || "Gagal"));

  // QRIS modal controls
  const payModal = $("payModal");
  $("btnClosePayModal").onclick = () => { payModal.classList.add("hidden"); payModal.classList.remove("flex"); };
  payModal.addEventListener("click", (e) => { if (e.target === payModal) { payModal.classList.add("hidden"); payModal.classList.remove("flex"); }});
  $("btnMarkPaid").onclick = () => {
    doPayAndBook({ markPaid: true }).catch(e => { setBadge("Error", "bad"); showPanel(e.message); });
    payModal.classList.add("hidden");
    payModal.classList.remove("flex");
  };

  // modal
  const modal = $("modal");
  $("btnDarkHint").onclick = () => modal.classList.remove("hidden"), modal.classList.add("flex");
  $("btnCloseModal").onclick = () => modal.classList.add("hidden"), modal.classList.remove("flex");
  modal.addEventListener("click", (e) => { if (e.target === modal) { modal.classList.add("hidden"); modal.classList.remove("flex"); }});
});
