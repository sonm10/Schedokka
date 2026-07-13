function initTabs() {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((item) => item.classList.remove("active"));
      document.querySelectorAll(".view").forEach((view) => view.classList.remove("active"));
      tab.classList.add("active");
      el(tab.dataset.tab).classList.add("active");
    });
  });
}

function initEvents() {
  el("resetPlanner").addEventListener("click", resetPlanner);
  el("addTechnician").addEventListener("click", addTechnician);
  el("technicianName").addEventListener("keydown", (event) => {
    if (event.key === "Enter") addTechnician();
  });
  el("dailyHours").addEventListener("change", () => {
    invalidateScheduleResults();
    renderTechnicians();
  });
  el("startSetup").addEventListener("click", () => document.querySelector('[data-tab="setup"]').click());
  el("clearRoomMappings").addEventListener("click", clearManualRoomMappings);
  el("goToSchedule").addEventListener("click", () => document.querySelector('[data-tab="schedule"]').click());
  el("mappingStatusFilter").addEventListener("change", renderMappings);
  el("jobFile").addEventListener("change", onJobImport);
  el("roomFile").addEventListener("change", onRoomImport);
  el("downloadTemplate").addEventListener("click", downloadTemplate);
  el("exportJobs").addEventListener("click", exportJobs);
  el("addJobRow").addEventListener("click", addJobRow);
  el("generateSchedule").addEventListener("click", generateSchedule);
  el("generateScheduleTop").addEventListener("click", generateSchedule);
  el("exportSchedule").addEventListener("click", exportSchedule);
  el("exportScheduleTop").addEventListener("click", exportSchedule);
  ["jobSearch", "jobTradeFilter", "jobStatusFilter"].forEach((id) => el(id).addEventListener("input", renderJobs));
  ["roomSearch", "roomStatusFilter"].forEach((id) => el(id).addEventListener("input", renderRooms));
  ["scheduleSearch", "scheduleDateFilter"].forEach((id) => el(id).addEventListener("input", renderSchedule));
  el("addBlockedDate").addEventListener("click", () => {
    const value = el("blockedDateInput").value;
    if (value) state.blockedDates.add(value);
    renderBlockedDates();
  });
  el("clearBlockedDates").addEventListener("click", () => {
    state.blockedDates.clear();
    renderBlockedDates();
  });
}

function init() {
  document.documentElement.dataset.xlsx = typeof XLSX !== "undefined" ? "ready" : "missing";
  el("planStart").value = dateKey(new Date());
  renderWeekdays();
  renderWindowGrid();
  renderBlockedDates();
  renderTechnicians();
  initTabs();
  initEvents();
  renderJobs();
  renderRooms();
  renderMappings();
  renderSchedule();
  renderSummaries();
}

init();
