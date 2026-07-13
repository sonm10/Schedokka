const JOB_HEADERS = ["PM Job ID", "Description", "Location", "Unit", "Type", "Duration (h)", "Frequency", "Due Date", "Priority", "Trade", "Status"];
const OPTIONAL_JOB_HEADERS = ["Allowed Days"];
const ROOM_HEADERS = ["Room", "ROOM_TYPE", "ROOM_STATUS", "ORA_DATE", "CHAR_D", "DAY", "GUEST"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DEFAULT_WINDOWS = {
  "Changeover": ["09:00", "15:00"],
  "New arrival": ["08:00", "15:00"],
  "Vacant": ["08:00", "15:30"],
  "Checkout": ["09:00", "15:30"],
  "Occupied": ["", ""]
};
const state = {
  jobs: [],
  rooms: [],
  roomByKey: new Map(),
  roomMappings: new Map(),
  technicians: [],
  technicianSequence: 1,
  scheduled: [],
  exceptions: [],
  blockedDates: new Set(),
  maintenanceWindows: structuredClone(DEFAULT_WINDOWS)
};

const el = (id) => document.getElementById(id);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
const keyOf = (value) => String(value ?? "").trim().toLowerCase();
const pad2 = (n) => String(n).padStart(2, "0");
const dateKey = (date) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
const addDays = (date, days) => {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + days);
  return next;
};

function parseDateValue(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return dateKey(value);
  if (typeof value === "number" && Number.isFinite(value)) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
  }
  const text = String(value ?? "").trim();
  if (!text) return "";
  const iso = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) return `${iso[1]}-${pad2(iso[2])}-${pad2(iso[3])}`;
  const aus = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (aus) {
    const year = aus[3].length === 2 ? `20${aus[3]}` : aus[3];
    return `${year}-${pad2(aus[2])}-${pad2(aus[1])}`;
  }
  const d = new Date(text);
  if (!Number.isNaN(d.getTime())) return dateKey(d);
  return "";
}

function formatDateLabel(key) {
  if (!key) return "";
  const d = new Date(`${key}T00:00:00`);
  if (Number.isNaN(d.getTime())) return key;
  return d.toLocaleDateString(undefined, { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
}

function parseHours(value) {
  const number = Number(String(value ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(number) ? number : 0;
}

function minutesFromTime(value) {
  if (!value) return null;
  const match = String(value).match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function windowHours(status) {
  const window = state.maintenanceWindows[status] || ["", ""];
  const start = minutesFromTime(window[0]);
  const end = minutesFromTime(window[1]);
  if (start == null || end == null || end <= start) return 0;
  return (end - start) / 60;
}

function normalizeDayNames(value) {
  const text = String(value ?? "").trim();
  if (!text) return [];
  const parts = text.split(/[,;/|]+|\s{2,}/).map((p) => p.trim()).filter(Boolean);
  return parts.map((part) => {
    const lower = part.toLowerCase().slice(0, 3);
    const index = WEEKDAYS.findIndex((d) => d.toLowerCase().startsWith(lower));
    return index >= 0 ? index : null;
  }).filter((v) => v != null);
}

function priorityRank(value) {
  const text = String(value ?? "").trim().toLowerCase();
  const numeric = Number(text);
  if (Number.isFinite(numeric)) return numeric;
  if (["critical", "urgent", "high"].includes(text)) return 1;
  if (["medium", "med", "normal"].includes(text)) return 2;
  if (["low"].includes(text)) return 3;
  return 9;
}

function getPlanDates() {
  const startKey = el("planStart").value || dateKey(new Date());
  const days = Math.max(1, Number(el("planDays").value) || 1);
  const start = new Date(`${startKey}T00:00:00`);
  return Array.from({ length: days }, (_, i) => dateKey(addDays(start, i)));
}

function globalAllowedDayIndexes() {
  return Array.from(document.querySelectorAll("[data-weekday]:checked")).map((input) => Number(input.dataset.weekday));
}

function setNotice(containerId, messages, type = "warn") {
  const container = el(containerId);
  if (!messages || messages.length === 0) {
    container.innerHTML = "";
    return;
  }
  container.innerHTML = `<div class="notice ${type}">${messages.map(escapeHtml).join("<br>")}</div>`;
}

function invalidateScheduleResults() {
  state.scheduled = [];
  state.exceptions = [];
  updateScheduleFilters();
  renderSchedule();
  renderSummaries();
}

function readWorkbookFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.onload = () => {
      try {
        const data = new Uint8Array(reader.result);
        const wb = XLSX.read(data, { type: "array", cellDates: true });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(sheet, { defval: "", raw: false });
        resolve(rows);
      } catch (error) {
        reject(error);
      }
    };
    reader.readAsArrayBuffer(file);
  });
}

function normalizeRowKeys(row) {
  return Object.fromEntries(Object.entries(row || {}).map(([key, value]) => [String(key).trim(), value]));
}

function validateHeaders(rows, required) {
  const headers = rows[0] ? Object.keys(normalizeRowKeys(rows[0])) : [];
  return required.filter((h) => !headers.includes(h));
}

function coerceRows(rows, headers, optionalHeaders = []) {
  return rows.map((row) => {
    const normalized = normalizeRowKeys(row);
    const clean = {};
    headers.forEach((header) => clean[header] = normalized[header] ?? "");
    optionalHeaders.forEach((header) => {
      if (Object.prototype.hasOwnProperty.call(normalized, header)) clean[header] = normalized[header] ?? "";
    });
    return clean;
  });
}

function activeJobHeaders() {
  const optional = OPTIONAL_JOB_HEADERS.filter((header) => state.jobs.some((job) => Object.prototype.hasOwnProperty.call(job, header)));
  return [...JOB_HEADERS, ...optional];
}

function renderMetricGrid(containerId, metrics) {
  el(containerId).innerHTML = metrics.map((metric) => `
    <div class="metric">
      <strong>${escapeHtml(metric.value)}</strong>
      <span>${escapeHtml(metric.label)}</span>
    </div>
  `).join("");
}

function renderTable(tableId, headers, rows, options = {}) {
  const table = el(tableId);
  if (!rows.length) {
    table.innerHTML = `<thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody><tr><td colspan="${headers.length}" class="muted">No rows to display.</td></tr></tbody>`;
    return;
  }
  table.innerHTML = `
    <thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead>
    <tbody>
      ${rows.map((row, rowIndex) => `<tr>${headers.map((header) => {
        const editable = options.editable ? ` contenteditable="true" data-row="${rowIndex}" data-field="${escapeHtml(header)}"` : "";
        return `<td${editable}>${escapeHtml(row[header])}</td>`;
      }).join("")}</tr>`).join("")}
    </tbody>
  `;
  if (options.editable) {
    table.querySelectorAll("td[contenteditable]").forEach((cell) => {
      cell.addEventListener("input", () => {
        const visibleRows = getFilteredJobs();
        const source = visibleRows[Number(cell.dataset.row)];
        if (!source) return;
        source[cell.dataset.field] = cell.textContent.trim();
        updateJobFilters();
        renderSummaries();
        if (typeof options.onEdit === "function") options.onEdit(source, cell.dataset.field);
      });
    });
  }
}

function workbookDownload(filename, sheets) {
  const wb = XLSX.utils.book_new();
  sheets.forEach((sheet) => {
    const ws = Array.isArray(sheet.rows[0])
      ? XLSX.utils.aoa_to_sheet(sheet.rows)
      : XLSX.utils.json_to_sheet(sheet.rows, { header: sheet.headers || undefined });
    XLSX.utils.book_append_sheet(wb, ws, sheet.name);
  });
  XLSX.writeFile(wb, filename);
}
