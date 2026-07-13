function downloadTemplate() {
  const instructions = [
    ["Field", "Instruction"],
    ["PM Job ID", "Unique job identifier."],
    ["Description", "Plain-language work description."],
    ["Location", "Site, building, or area text."],
    ["Unit", "Room number or room code. This is matched to Room Plans Room."],
    ["Type", "Job type or category."],
    ["Duration (h)", "Estimated job duration in hours, for example 1.5."],
    ["Frequency", "Optional reference only. Scheduling ignores this field."],
    ["Due Date", "First due date or recurrence anchor date."],
    ["Priority", "Numeric priority or text such as High, Medium, Low."],
    ["Trade", "Trade or crew required."],
    ["Status", "Current job status. All statuses are included in scheduling."]
  ];
  workbookDownload("job-list-template.xlsx", [
    { name: "Job List", rows: [JOB_HEADERS] },
    { name: "Instructions", rows: instructions }
  ]);
}

function exportJobs() {
  workbookDownload("edited-job-list.xlsx", [{ name: "Job List", rows: state.jobs, headers: activeJobHeaders() }]);
}

function addJobRow() {
  const row = {};
  JOB_HEADERS.forEach((header) => row[header] = "");
  state.jobs.push(row);
  updateJobFilters();
  renderJobs();
  renderMappings();
  renderSummaries();
}

function getFilteredJobs() {
  const q = keyOf(el("jobSearch").value);
  const trade = el("jobTradeFilter").value;
  const status = el("jobStatusFilter").value;
  return state.jobs.filter((job) => {
    const matchesSearch = !q || activeJobHeaders().some((h) => keyOf(job[h]).includes(q));
    const matchesTrade = !trade || String(job.Trade ?? "") === trade;
    const matchesStatus = !status || String(job.Status ?? "") === status;
    return matchesSearch && matchesTrade && matchesStatus;
  });
}

function updateSelectOptions(selectId, values, firstLabel) {
  const select = el(selectId);
  const current = select.value;
  const unique = Array.from(new Set(values.map((v) => String(v ?? "").trim()).filter(Boolean))).sort();
  select.innerHTML = `<option value="">${firstLabel}</option>${unique.map((v) => `<option>${escapeHtml(v)}</option>`).join("")}`;
  if (unique.includes(current)) select.value = current;
}

function updateJobFilters() {
  updateSelectOptions("jobTradeFilter", state.jobs.map((j) => j.Trade), "All trades");
  updateSelectOptions("jobStatusFilter", state.jobs.map((j) => j.Status), "All statuses");
}

function renderJobs() {
  const rows = getFilteredJobs();
  renderTable("jobTable", activeJobHeaders(), rows, {
    editable: true,
    onEdit: (_job, field) => {
      if (field === "Unit") invalidateScheduleResults();
      if (field === "Unit" || field === "Location") renderMappings();
    }
  });
  const totalHours = state.jobs.reduce((sum, job) => sum + parseHours(job["Duration (h)"]), 0);
  const invalid = state.jobs.filter((job) => !parseDateValue(job["Due Date"]) || parseHours(job["Duration (h)"]) <= 0).length;
  renderMetricGrid("jobSummary", [
    { value: state.jobs.length, label: "Total jobs" },
    { value: rows.length, label: "Visible rows" },
    { value: totalHours.toFixed(1), label: "Total hours" },
    { value: invalid, label: "Rows needing attention" }
  ]);
  renderSummaries();
}
