function makeOccurrences() {
  const planDates = getPlanDates();
  const start = new Date(`${planDates[0]}T00:00:00`);
  const end = new Date(`${planDates[planDates.length - 1]}T00:00:00`);
  const occurrences = [];

  state.jobs.forEach((job, sourceIndex) => {
    const dueKey = parseDateValue(job["Due Date"]);
    const duration = parseHours(job["Duration (h)"]);
    if (!dueKey) {
      occurrences.push({ job, sourceIndex, invalid: "Missing or invalid due date" });
      return;
    }
    if (duration <= 0) {
      occurrences.push({ job, sourceIndex, invalid: "Missing or invalid duration" });
      return;
    }

    const anchor = new Date(`${dueKey}T00:00:00`);
    if (anchor > end) {
      occurrences.push({ job, sourceIndex, dueKey, targetKey: dueKey, duration, invalid: "Due date is after the planning period" });
      return;
    }

    const targetKey = anchor < start ? planDates[0] : dueKey;
    occurrences.push({ job, sourceIndex, dueKey, targetKey, duration });
  });

  return occurrences;
}

function generateSchedule() {
  const planDates = getPlanDates();
  const globalDays = globalAllowedDayIndexes();
  const dailyCapacity = getDailyCapacityHours();
  const usesTechnicians = state.technicians.length > 0;
  const technicianUsage = createTechnicianUsage(planDates);
  const usedHours = Object.fromEntries(planDates.map((d) => [d, 0]));
  state.scheduled = [];
  state.exceptions = [];

  const occurrences = makeOccurrences();
  occurrences.sort((a, b) => {
    if (a.invalid && !b.invalid) return 1;
    if (!a.invalid && b.invalid) return -1;
    const byDue = String(a.targetKey || "").localeCompare(String(b.targetKey || ""));
    if (byDue) return byDue;
    const byPriority = priorityRank(a.job.Priority) - priorityRank(b.job.Priority);
    if (byPriority) return byPriority;
    return (a.duration || 0) - (b.duration || 0);
  });

  occurrences.forEach((occ) => {
    if (occ.invalid) {
      addException(occ, occ.invalid);
      return;
    }

    const jobDays = normalizeDayNames(occ.job["Allowed Days"]);
    const jobUnit = keyOf(occ.job.Unit);
    if (!jobUnit) {
      addException(occ, "Missing Unit room match field");
      return;
    }
    const mappedRoom = resolveMappedRoom(occ.job);
    const roomId = keyOf(mappedRoom);
    if (!roomId) {
      addException(occ, "No room mapping for Unit");
      return;
    }

    let placed = false;
    let lastReason = "No valid planning day found";
    let specificReason = "";
    const earliest = new Date(`${occ.targetKey}T00:00:00`);

    for (const dayKeyValue of planDates) {
      const dayDate = new Date(`${dayKeyValue}T00:00:00`);
      if (dayDate < earliest) {
        lastReason = "Before due date";
        continue;
      }
      if (state.blockedDates.has(dayKeyValue)) {
        lastReason = "Date is blocked";
        continue;
      }
      const dayIndex = dayDate.getDay();
      if (!globalDays.includes(dayIndex)) {
        lastReason = "Weekday is not globally allowed";
        continue;
      }
      if (jobDays.length && !jobDays.includes(dayIndex)) {
        lastReason = "Weekday is not allowed for this job";
        continue;
      }

      const roomPlan = state.roomByKey.get(`${roomId}|${dayKeyValue}`);
      if (!roomPlan) {
        if (!specificReason) specificReason = "No room-plan row for mapped Room and date";
        lastReason = "No room-plan row for mapped Room and date";
        continue;
      }
      const availableWindowHours = windowHours(roomPlan.Availability);
      if (availableWindowHours <= 0) {
        if (!specificReason) specificReason = `No maintenance window for ${roomPlan.Availability}`;
        lastReason = `No maintenance window for ${roomPlan.Availability}`;
        continue;
      }
      if (occ.duration > availableWindowHours) {
        if (!specificReason) specificReason = `Job duration exceeds ${roomPlan.Availability} window`;
        lastReason = `Job duration exceeds ${roomPlan.Availability} window`;
        continue;
      }
      let technician = null;
      if (usesTechnicians) {
        technician = selectTechnicianForJob(dayKeyValue, occ.duration, technicianUsage);
        if (!technician) {
          if (!specificReason) specificReason = "No technician has enough remaining daily hours";
          lastReason = "No technician has enough remaining daily hours";
          continue;
        }
      } else if (usedHours[dayKeyValue] + occ.duration > dailyCapacity) {
        if (!specificReason) specificReason = "Daily target hours exceeded";
        lastReason = "Daily target hours exceeded";
        continue;
      }

      reserveTechnicianHours(dayKeyValue, technician, occ.duration, technicianUsage);
      usedHours[dayKeyValue] += occ.duration;
      state.scheduled.push({
        Date: dayKeyValue,
        Day: WEEKDAYS[dayIndex],
        "PM Job ID": occ.job["PM Job ID"],
        Description: occ.job.Description,
        Unit: occ.job.Unit,
        "Mapped Room": roomPlan.Room,
        Technician: technician ? technician.name : "",
        Location: occ.job.Location,
        Trade: occ.job.Trade,
        Type: occ.job.Type,
        Priority: occ.job.Priority,
        Status: occ.job.Status,
        Frequency: occ.job.Frequency,
        "Due Date": occ.targetKey,
        "Duration (h)": occ.duration,
        "Room Availability": roomPlan.Availability,
        "Window Start": roomPlan["Window Start"],
        "Window End": roomPlan["Window End"],
        "Daily Hours Used": usedHours[dayKeyValue].toFixed(2),
        "Daily Hours Remaining": Math.max(0, dailyCapacity - usedHours[dayKeyValue]).toFixed(2)
      });
      placed = true;
      break;
    }

    if (!placed) addException(occ, specificReason || lastReason);
  });

  updateScheduleFilters();
  renderSchedule();
  renderSummaries();
  setNotice("scheduleValidation", [`Generated ${state.scheduled.length} scheduled jobs and ${state.exceptions.length} exceptions.`], state.exceptions.length ? "warn" : "");
  document.querySelector('[data-tab="schedule"]').click();
}

function addException(occ, reason) {
  state.exceptions.push({
    "PM Job ID": occ.job["PM Job ID"] ?? "",
    Description: occ.job.Description ?? "",
    Unit: occ.job.Unit ?? "",
    "Mapped Room": resolveMappedRoom(occ.job),
    Technician: "",
    Trade: occ.job.Trade ?? "",
    Priority: occ.job.Priority ?? "",
    Frequency: occ.job.Frequency ?? "",
    "Due Date": occ.targetKey || occ.dueKey || occ.job["Due Date"] || "",
    "Duration (h)": occ.duration || occ.job["Duration (h)"] || "",
    Reason: reason
  });
}

function getFilteredSchedule() {
  const q = keyOf(el("scheduleSearch").value);
  const date = el("scheduleDateFilter").value;
  return state.scheduled.filter((row) => {
    const matchesDate = !date || row.Date === date;
    const matchesSearch = !q || Object.values(row).some((v) => keyOf(v).includes(q));
    return matchesDate && matchesSearch;
  });
}

function updateScheduleFilters() {
  updateSelectOptions("scheduleDateFilter", state.scheduled.map((row) => row.Date), "All dates");
}

function renderSchedule() {
  const rows = getFilteredSchedule();
  const hours = rows.reduce((sum, row) => sum + Number(row["Duration (h)"] || 0), 0);
  const uniqueDates = new Set(rows.map((row) => row.Date)).size;
  renderMetricGrid("dailySummary", [
    { value: rows.length, label: "Visible scheduled jobs" },
    { value: hours.toFixed(1), label: "Visible hours" },
    { value: uniqueDates, label: "Scheduled dates" },
    { value: state.exceptions.length, label: "Exceptions" }
  ]);
  renderTable("scheduleTable", ["Date", "Day", "PM Job ID", "Description", "Unit", "Mapped Room", "Technician", "Trade", "Priority", "Duration (h)", "Room Availability", "Window Start", "Window End", "Due Date", "Status"], rows);
  renderTable("exceptionTable", ["PM Job ID", "Description", "Unit", "Mapped Room", "Technician", "Trade", "Priority", "Frequency", "Due Date", "Duration (h)", "Reason"], state.exceptions);
}

function exportSchedule() {
  workbookDownload("daily-jobs-schedule.xlsx", [
    { name: "Scheduled Jobs", rows: state.scheduled },
    { name: "Exceptions", rows: state.exceptions },
    { name: "Room Mappings", rows: getMappingRows().map((row) => ({
      "Job Unit": row.unit,
      "Job Location(s)": row.locations,
      "Jobs": row.jobCount,
      "Match Type": row.status,
      "Room Plan Room": row.room
    })) },
    { name: "Plan Summary", rows: [
      ["Setting", "Value"],
      ["Plan start", el("planStart").value],
      ["Plan days", el("planDays").value],
      ["Daily target hours (fallback)", el("dailyHours").value],
      ["Capacity mode", state.technicians.length ? "Technician daily hours" : "Fallback daily target"],
      ["Daily capacity", getDailyCapacityHours().toFixed(1)],
      ["Technicians", state.technicians.map((technician) => `${technician.name} (${technician.dailyHours.toFixed(1)} h)`).join(", ")],
      ["Allowed weekdays", globalAllowedDayIndexes().map((i) => WEEKDAYS[i]).join(", ")],
      ["Blocked dates", Array.from(state.blockedDates).sort().join(", ")]
    ] }
  ]);
}
