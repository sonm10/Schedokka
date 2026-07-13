function resetPlanner() {
  const confirmed = window.confirm(
    "Reset the planner? This clears all imported jobs, room plans, mappings, technicians, schedule results, and settings."
  );
  if (!confirmed) return;

  state.jobs = [];
  state.rooms = [];
  state.roomByKey = new Map();
  state.roomMappings = new Map();
  state.technicians = [];
  state.technicianSequence = 1;
  state.scheduled = [];
  state.exceptions = [];
  state.blockedDates = new Set();
  state.maintenanceWindows = structuredClone(DEFAULT_WINDOWS);

  el("planStart").value = dateKey(new Date());
  el("planDays").value = "14";
  el("dailyHours").value = "7.5";
  el("blockedDateInput").value = "";
  el("technicianName").value = "";
  el("technicianHours").value = "7.5";
  el("jobFile").value = "";
  el("roomFile").value = "";
  el("jobSearch").value = "";
  el("jobTradeFilter").value = "";
  el("jobStatusFilter").value = "";
  el("roomSearch").value = "";
  el("roomStatusFilter").value = "";
  el("mappingStatusFilter").value = "";
  el("scheduleSearch").value = "";
  el("scheduleDateFilter").value = "";

  ["technicianValidation", "jobValidation", "roomValidation", "scheduleValidation"].forEach((id) => setNotice(id, []));
  renderWeekdays();
  renderWindowGrid();
  renderBlockedDates();
  renderTechnicians();
  updateJobFilters();
  renderJobs();
  renderRooms();
  renderMappings();
  updateScheduleFilters();
  renderSchedule();
  renderSummaries();
  document.querySelector('[data-tab="setup"]').click();
}
function renderSummaries() {
  el("metricJobs").textContent = state.jobs.length;
  el("metricRooms").textContent = state.rooms.length;
  el("metricScheduled").textContent = state.scheduled.length;
  el("metricExceptions").textContent = state.exceptions.length;
}

function renderBlockedDates() {
  const dates = Array.from(state.blockedDates).sort();
  el("blockedDates").innerHTML = dates.length
    ? dates.map((d) => `<span class="badge warn">${escapeHtml(formatDateLabel(d))}</span>`).join("")
    : `<span class="muted">No blocked dates.</span>`;
}

function renderWeekdays() {
  el("globalWeekdays").innerHTML = WEEKDAYS.map((day, index) => `
    <label class="check-pill"><input type="checkbox" data-weekday="${index}" ${index >= 1 && index <= 5 ? "checked" : ""}> ${day}</label>
  `).join("");
}

function renderWindowGrid() {
  const statuses = ["Changeover", "New arrival", "Vacant", "Checkout", "Occupied"];
  el("windowGrid").innerHTML = `
    <div class="head">Status</div><div class="head">Start</div><div class="head">End</div>
    ${statuses.map((status) => `
      <label>${status}</label>
      <input type="time" data-window-status="${status}" data-window-part="0" value="${state.maintenanceWindows[status][0]}">
      <input type="time" data-window-status="${status}" data-window-part="1" value="${state.maintenanceWindows[status][1]}">
    `).join("")}
  `;
  el("windowGrid").querySelectorAll("input").forEach((input) => {
    input.addEventListener("change", () => {
      const status = input.dataset.windowStatus;
      const part = Number(input.dataset.windowPart);
      state.maintenanceWindows[status][part] = input.value;
      state.rooms = state.rooms.map((row) => {
        const window = state.maintenanceWindows[row.Availability] || ["", ""];
        return { ...row, "Window Start": window[0], "Window End": window[1] };
      });
      rebuildRoomIndex();
      renderRooms();
    });
  });
}
