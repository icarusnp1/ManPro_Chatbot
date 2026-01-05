const $ = (id) => document.getElementById(id);

let charts = { daily: null, console: null, snack: null };
let rawBookings = [];
let activeFilter = { qf: "", search: "", console: "", sort: "createdAtDesc" };

function toast(msg) {
  const t = $("toast");
  $("toastText").textContent = msg;
  t.classList.remove("hidden");
  setTimeout(() => t.classList.add("hidden"), 2500);
}

function token() {
  return ($("token").value || "").trim();
}

async function api(path, opts={}) {
  const headers = Object.assign({}, opts.headers || {}, { "X-Admin-Token": token() });
  const res = await fetch(path, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(data.message || "Unauthorized / request failed");
  return data;
}

function parseDateTime(dateStr, timeStr) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dateStr || "");
  const t = /^(\d{2}):(\d{2})$/.exec(timeStr || "");
  if (!m || !t) return 0;
  return new Date(Number(m[3]), Number(m[2])-1, Number(m[1]), Number(t[1]), Number(t[2]), 0, 0).getTime();
}

function applyFilters(bookings) {
  let out = bookings.slice();

  // quick filter
  const qf = activeFilter.qf;
  if (qf === "ps5") out = out.filter(b => String(b.consoleType||"").toUpperCase() === "PS5");
  if (qf === "snack") out = out.filter(b => (b.snackSummary || "").trim().length > 0);
  if (qf === "today") {
    const now = new Date();
    const todayStr = String(now.getDate()).padStart(2,"0") + "/" + String(now.getMonth()+1).padStart(2,"0") + "/" + now.getFullYear();
    out = out.filter(b => (b.date||"") === todayStr);
  }
  if (qf === "week") {
    const now = new Date();
    const end = now.getTime();
    const start = end - 7*24*60*60*1000;
    out = out.filter(b => {
      const dt = parseDateTime(b.date, b.startTime);
      return dt >= start && dt <= end + 7*24*60*60*1000; // include upcoming ~7d too
    });
  }

  // search
  const s = (activeFilter.search || "").toLowerCase().trim();
  if (s) {
    out = out.filter(b => {
      const hay = [
        b.id, b.user, b.consoleType, b.date, b.startTime, b.membership, b.snackSummary
      ].join(" ").toLowerCase();
      return hay.includes(s);
    });
  }

  // console filter
  const c = (activeFilter.console || "").toUpperCase();
  if (c) out = out.filter(b => String(b.consoleType||"").toUpperCase() === c);

  // sort
  const sort = activeFilter.sort;
  const byCreated = (a,b) => (new Date(a.createdAt||0).getTime()) - (new Date(b.createdAt||0).getTime());
  const byDateTime = (a,b) => parseDateTime(a.date,a.startTime) - parseDateTime(b.date,b.startTime);
  const byPrice = (a,b) => Number(a.totalPrice||0) - Number(b.totalPrice||0);

  if (sort === "createdAtAsc") out.sort(byCreated);
  if (sort === "createdAtDesc") out.sort((a,b)=>-byCreated(a,b));
  if (sort === "dateTimeAsc") out.sort(byDateTime);
  if (sort === "dateTimeDesc") out.sort((a,b)=>-byDateTime(a,b));
  if (sort === "priceAsc") out.sort(byPrice);
  if (sort === "priceDesc") out.sort((a,b)=>-byPrice(a,b));

  return out;
}

function renderTable() {
  const tbody = $("tbody");
  tbody.innerHTML = "";
  const filtered = applyFilters(rawBookings);

  $("count").textContent = `Menampilkan ${filtered.length} dari ${rawBookings.length} booking`;

  for (const b of filtered) {
    const tr = document.createElement("tr");
    tr.className = "hover:bg-slate-950/30";
    const snack = (b.snackSummary || "").trim() ? "✓" : "-";
    const reminder = b.reminderSentAt ? "Sent" : (b.chatId ? "Pending" : "N/A");
    const status = (b.status || "confirmed").toLowerCase();
    const pm = String(b.paymentMethod || "").toUpperCase();
    const ps = String(b.paymentStatus || (pm ? "pending" : "paid")).toLowerCase();

    const statusBadge = status === "confirmed"
      ? `<span class="text-xs px-2 py-1 rounded-full border bg-emerald-900/40 border-emerald-700 text-emerald-200">confirmed</span>`
      : status === "waiting_admin"
        ? `<span class="text-xs px-2 py-1 rounded-full border bg-amber-900/40 border-amber-700 text-amber-200">waiting_admin</span>`
        : `<span class="text-xs px-2 py-1 rounded-full border bg-slate-800/70 border-slate-700 text-slate-200">${status}</span>`;

    const payBadge = `<span class="text-xs px-2 py-1 rounded-full border border-slate-700 bg-slate-800/70 text-slate-200">${pm || "-"} • ${ps}</span>`;

    tr.innerHTML = `
      <td class="px-4 py-3 font-mono">${b.id || "-"}</td>
      <td class="px-4 py-3">${b.user || "-"}</td>
      <td class="px-4 py-3">${(b.consoleType||"-").toUpperCase()}</td>
      <td class="px-4 py-3">${b.date || "-"}</td>
      <td class="px-4 py-3">${b.startTime || "-"}</td>
      <td class="px-4 py-3">${b.duration || "-"}j</td>
      <td class="px-4 py-3">${snack}</td>
      <td class="px-4 py-3">${statusBadge}</td>
      <td class="px-4 py-3">${payBadge}</td>
      <td class="px-4 py-3">${Number(b.totalPrice||0)}K</td>
      <td class="px-4 py-3">${reminder}</td>
      <td class="px-4 py-3 text-right">
        <div class="inline-flex gap-2">
          <button class="btnDetail px-3 py-1.5 rounded-xl border border-slate-800 hover:border-slate-600 text-xs">Detail</button>
          ${status === "waiting_admin" ? `<button class="btnApprove px-3 py-1.5 rounded-xl bg-emerald-700/70 hover:bg-emerald-700 text-xs">Approve</button>
          <button class="btnReject px-3 py-1.5 rounded-xl bg-amber-700/70 hover:bg-amber-700 text-xs">Reject</button>` : ""}
          <button class="btnDel px-3 py-1.5 rounded-xl bg-rose-700/70 hover:bg-rose-700 text-xs">Delete</button>
        </div>
      </td>
    `;

    tr.querySelector(".btnDetail").onclick = () => showDetail(b);
    tr.querySelector(".btnDel").onclick = () => doDelete(b.id);
    const a = tr.querySelector(".btnApprove");
    const r = tr.querySelector(".btnReject");
    if (a) a.onclick = () => doApprove(b.id);
    if (r) r.onclick = () => doReject(b.id);

    tbody.appendChild(tr);
  }
}

function showDetail(b) {
  const modal = $("modal");
  $("modalText").textContent = JSON.stringify(b, null, 2);
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function closeModal() {
  const modal = $("modal");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
}

async function doDelete(id) {
  if (!confirm(`Hapus booking ${id}?`)) return;
  try {
    await api(`/api/admin/bookings/${encodeURIComponent(id)}`, { method: "DELETE" });
    rawBookings = rawBookings.filter(b => b.id !== id);
    renderTable();
    toast("Booking dihapus.");
  } catch (e) {
    toast(e.message);
  }
}

async function doApprove(id) {
  if (!confirm(`Approve booking ${id} (cash)?`)) return;
  try {
    await api(`/api/admin/bookings/${encodeURIComponent(id)}/approve`, { method: "POST" });
    // refresh bookings
    const bookings = await api("/api/admin/bookings");
    rawBookings = bookings.bookings || [];
    renderTable();
    toast("Booking disetujui.");
  } catch (e) {
    toast(e.message);
  }
}

async function doReject(id) {
  if (!confirm(`Reject booking ${id}?`)) return;
  try {
    await api(`/api/admin/bookings/${encodeURIComponent(id)}/reject`, { method: "POST" });
    const bookings = await api("/api/admin/bookings");
    rawBookings = bookings.bookings || [];
    renderTable();
    toast("Booking ditolak.");
  } catch (e) {
    toast(e.message);
  }
}

function renderMembers(items) {
  const tbody = $("memberTbody");
  if (!tbody) return;
  tbody.innerHTML = "";
  for (const it of items) {
    const tr = document.createElement("tr");
    tr.className = "hover:bg-slate-950/30";
    const m = it.membership || {};
    const st = String(m.status || "").toLowerCase();
    const statusBadge = st === "active"
      ? `<span class="text-xs px-2 py-1 rounded-full border bg-emerald-900/40 border-emerald-700 text-emerald-200">active</span>`
      : `<span class="text-xs px-2 py-1 rounded-full border bg-amber-900/40 border-amber-700 text-amber-200">pending</span>`;

    tr.innerHTML = `
      <td class="px-4 py-3 font-mono">${it.accountId}</td>
      <td class="px-4 py-3">${m.level || "-"}</td>
      <td class="px-4 py-3">${String(m.method || "-").toUpperCase()}</td>
      <td class="px-4 py-3">${statusBadge}</td>
      <td class="px-4 py-3">${(m.purchasedAt || "").slice(0,19).replace("T"," ") || "-"}</td>
      <td class="px-4 py-3 text-right">
        ${st === "pending" ? `<button class="btnApproveMember px-3 py-1.5 rounded-xl bg-emerald-700/70 hover:bg-emerald-700 text-xs">Approve</button>` : `<span class="text-xs text-slate-500">-</span>`}
      </td>
    `;
    const btn = tr.querySelector(".btnApproveMember");
    if (btn) btn.onclick = () => doApproveMember(it.accountId);
    tbody.appendChild(tr);
  }
}

async function loadMembers() {
  try {
    const res = await api("/api/admin/memberships");
    const items = res.items || [];
    renderMembers(items);
  } catch (e) {
    toast(e.message);
  }
}

async function doApproveMember(accountId) {
  if (!confirm(`Approve membership untuk accountId ${accountId}?`)) return;
  try {
    await api(`/api/admin/memberships/${encodeURIComponent(accountId)}/approve`, { method: "POST" });
    await loadMembers();
    toast("Membership diaktifkan.");
  } catch (e) {
    toast(e.message);
  }
}

function destroyCharts() {
  for (const k of Object.keys(charts)) {
    if (charts[k]) { charts[k].destroy(); charts[k] = null; }
  }
}

function renderCharts(analytics) {
  destroyCharts();

  const labels = analytics.dateSeries.map(x => x.date);
  const counts = analytics.dateSeries.map(x => x.count);
  const revenue = analytics.dateSeries.map(x => x.revenue);

  charts.daily = new Chart($("chartDaily"), {
    type: "bar",
    data: {
      labels,
      datasets: [
        { label: "Bookings", data: counts },
        { label: "Revenue (K)", data: revenue }
      ]
    },
    options: {
      responsive: true,
      scales: { y: { beginAtZero: true } }
    }
  });

  charts.console = new Chart($("chartConsole"), {
    type: "doughnut",
    data: {
      labels: analytics.consoleSeries.map(x => x.label),
      datasets: [{ label: "Console", data: analytics.consoleSeries.map(x => x.value) }]
    },
    options: { responsive: true }
  });

  charts.snack = new Chart($("chartSnack"), {
    type: "bar",
    data: {
      labels: analytics.snackSeries.map(x => x.label),
      datasets: [{ label: "Qty", data: analytics.snackSeries.map(x => x.value) }]
    },
    options: {
      responsive: true,
      scales: { y: { beginAtZero: true } }
    }
  });
}

function renderMetrics(a) {
  $("mTotalBookings").textContent = a.totalBookings ?? "-";
  $("mTotalRevenue").textContent = (a.totalRevenue ?? "-") + "K";
  $("mTodayBookings").textContent = a.todaysBookings ?? "-";
  $("mTodayRevenue").textContent = (a.todaysRevenue ?? "-") + "K";
}

async function loadAll() {
  const analytics = await api("/api/admin/analytics");
  renderMetrics(analytics.analytics);
  renderCharts(analytics.analytics);

  const bookings = await api("/api/admin/bookings");
  rawBookings = bookings.bookings || [];
  renderTable();

  await loadMembers();
}

function setQuickFilter(qf) {
  activeFilter.qf = qf;
  renderTable();
}

function clearFilters() {
  activeFilter.qf = "";
  activeFilter.search = "";
  activeFilter.console = "";
  activeFilter.sort = "createdAtDesc";
  $("search").value = "";
  $("filterConsole").value = "";
  $("sort").value = "createdAtDesc";
  renderTable();
  toast("Filter dibersihkan.");
}

document.addEventListener("DOMContentLoaded", () => {
  $("btnLoad").onclick = () => loadAll().then(()=>toast("Dashboard loaded.")).catch(e=>toast(e.message));
  $("btnRefresh").onclick = () => loadAll().then(()=>toast("Refreshed.")).catch(e=>toast(e.message));
  const rm = $("btnReloadMembers");
  if (rm) rm.onclick = () => loadMembers().then(()=>toast("Membership reloaded.")).catch(e=>toast(e.message));
  $("btnClearFilters").onclick = clearFilters;

  $("btnExport").onclick = () => {
    const t = token();
    if (!t) return toast("Masukkan admin token dulu.");
    // download csv
    const a = document.createElement("a");
    a.href = "/api/admin/export.csv";
    a.target = "_blank";
    // attach token via fetch then blob to include header; easiest: use fetch
    fetch("/api/admin/export.csv", { headers: { "X-Admin-Token": t } })
      .then(r => {
        if (!r.ok) throw new Error("Unauthorized");
        return r.blob();
      })
      .then(blob => {
        const url = URL.createObjectURL(blob);
        a.href = url;
        a.download = "bookings.csv";
        a.click();
        setTimeout(()=>URL.revokeObjectURL(url), 1500);
      })
      .catch(()=>toast("Gagal export (cek token)."));
  };

  $("search").addEventListener("input", (e)=>{ activeFilter.search = e.target.value; renderTable(); });
  $("filterConsole").addEventListener("change", (e)=>{ activeFilter.console = e.target.value; renderTable(); });
  $("sort").addEventListener("change", (e)=>{ activeFilter.sort = e.target.value; renderTable(); });

  document.querySelectorAll(".qf").forEach(btn => btn.onclick = ()=>setQuickFilter(btn.dataset.qf || ""));

  $("btnCloseModal").onclick = closeModal;
  $("modal").addEventListener("click", (e)=>{ if (e.target === $("modal")) closeModal(); });
});
