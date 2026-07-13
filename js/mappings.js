function getRoomOptions() {
  const roomsByKey = new Map();
  state.rooms.forEach((room) => {
    const label = String(room.Room ?? "").trim();
    const key = keyOf(label);
    if (key && !roomsByKey.has(key)) roomsByKey.set(key, label);
  });
  return Array.from(roomsByKey, ([key, label]) => ({ key, label }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

function getJobUnitGroups() {
  const unitsByKey = new Map();
  state.jobs.forEach((job) => {
    const unit = String(job.Unit ?? "").trim();
    const key = keyOf(unit);
    if (!unitsByKey.has(key)) {
      unitsByKey.set(key, {
        key,
        unit: unit || "(Blank Unit)",
        jobCount: 0,
        locations: new Set()
      });
    }
    const group = unitsByKey.get(key);
    group.jobCount += 1;
    const location = String(job.Location ?? "").trim();
    if (location) group.locations.add(location);
  });

  return Array.from(unitsByKey.values())
    .map((group) => ({
      ...group,
      locations: Array.from(group.locations).sort().join(", ") || "No Location value"
    }))
    .sort((a, b) => {
      if (!a.key) return 1;
      if (!b.key) return -1;
      return a.unit.localeCompare(b.unit, undefined, { numeric: true });
    });
}

function syncRoomMappings() {
  const jobKeys = new Set(getJobUnitGroups().map((group) => group.key).filter(Boolean));
  const roomKeys = new Set(getRoomOptions().map((room) => room.key));
  Array.from(state.roomMappings.entries()).forEach(([jobKey, roomKey]) => {
    if (!jobKeys.has(jobKey) || !roomKeys.has(roomKey) || roomKeys.has(jobKey)) {
      state.roomMappings.delete(jobKey);
    }
  });
}

function getMappingRows() {
  syncRoomMappings();
  const roomsByKey = new Map(getRoomOptions().map((room) => [room.key, room]));
  return getJobUnitGroups().map((group) => {
    if (!group.key) {
      return { ...group, type: "missing", status: "Missing Unit", roomKey: "", room: "" };
    }
    if (roomsByKey.has(group.key)) {
      const exactRoom = roomsByKey.get(group.key);
      return { ...group, type: "exact", status: "Exact match", roomKey: exactRoom.key, room: exactRoom.label };
    }
    const manualRoomKey = state.roomMappings.get(group.key);
    if (manualRoomKey && roomsByKey.has(manualRoomKey)) {
      const manualRoom = roomsByKey.get(manualRoomKey);
      return { ...group, type: "manual", status: "Manual match", roomKey: manualRoom.key, room: manualRoom.label };
    }
    return { ...group, type: "unmatched", status: "Needs mapping", roomKey: "", room: "" };
  });
}

function resolveMappedRoom(job) {
  const jobKey = keyOf(job.Unit);
  if (!jobKey) return "";
  const roomsByKey = new Map(getRoomOptions().map((room) => [room.key, room.label]));
  if (roomsByKey.has(jobKey)) return roomsByKey.get(jobKey);
  const manualRoomKey = state.roomMappings.get(jobKey);
  return manualRoomKey && roomsByKey.has(manualRoomKey) ? roomsByKey.get(manualRoomKey) : "";
}


function clearManualRoomMappings() {
  if (!state.roomMappings.size) return;
  state.roomMappings.clear();
  invalidateScheduleResults();
  renderMappings();
}

function renderMappings() {
  const table = el("mappingTable");
  const allRows = getMappingRows();
  const selectedStatus = el("mappingStatusFilter").value;
  const rows = selectedStatus ? allRows.filter((row) => row.type === selectedStatus) : allRows;
  const roomOptions = getRoomOptions();
  const exactCount = allRows.filter((row) => row.type === "exact").length;
  const manualCount = allRows.filter((row) => row.type === "manual").length;
  const needsMapping = allRows.filter((row) => row.type === "unmatched" || row.type === "missing").length;
  el("clearRoomMappings").disabled = manualCount === 0;
  el("goToSchedule").disabled = !state.jobs.length || !state.rooms.length;

  renderMetricGrid("mappingSummary", [
    { value: allRows.length, label: "Job units" },
    { value: exactCount, label: "Exact matches" },
    { value: manualCount, label: "Manual matches" },
    { value: needsMapping, label: "Needs attention" }
  ]);

  if (!state.jobs.length) {
    setNotice("mappingValidation", ["Import a job list to create mapping rows."], "warn");
  } else if (!state.rooms.length) {
    setNotice("mappingValidation", ["Import a room plan to enable exact and manual matching."], "warn");
  } else if (needsMapping) {
    const noun = needsMapping === 1 ? "job unit" : "job units";
    setNotice("mappingValidation", [needsMapping + " " + noun + " still need attention."], "warn");
  } else {
    setNotice("mappingValidation", ["All job units are mapped to room-plan rooms."], "");
  }

  const headers = ["Job Unit", "Job Location(s)", "Jobs", "Status", "Room Plan Room"];
  const headerHtml = headers.map((header) => "<th>" + escapeHtml(header) + "</th>").join("");
  if (!rows.length) {
    const emptyMessage = allRows.length ? "No mappings match this filter." : "No rows to display.";
    table.innerHTML = '<thead><tr>' + headerHtml + '</tr></thead><tbody><tr><td colspan="' + headers.length + '" class="muted">' + emptyMessage + '</td></tr></tbody>';
    return;
  }

  const bodyHtml = rows.map((row, rowIndex) => {
    const statusClass = { exact: "good", manual: "blue", unmatched: "warn", missing: "bad" }[row.type];
    let roomControl = '<span class="muted">Edit Unit in the Job List.</span>';
    if (row.type === "exact") {
      roomControl = '<strong class="mapping-room">' + escapeHtml(row.room) + '</strong>';
    } else if (row.type !== "missing") {
      const options = roomOptions.map((room) => {
        const selected = row.roomKey === room.key ? " selected" : "";
        return '<option value="' + escapeHtml(room.key) + '"' + selected + '>' + escapeHtml(room.label) + '</option>';
      }).join("");
      roomControl = '<select data-mapping-row="' + rowIndex + '" aria-label="Map ' + escapeHtml(row.unit) + ' to a room"><option value="">Select a room...</option>' + options + '</select>';
    }
    return "<tr>" +
      "<td><strong>" + escapeHtml(row.unit) + "</strong></td>" +
      "<td>" + escapeHtml(row.locations) + "</td>" +
      "<td>" + row.jobCount + "</td>" +
      '<td><span class="badge ' + statusClass + '">' + escapeHtml(row.status) + '</span></td>' +
      "<td>" + roomControl + "</td>" +
      "</tr>";
  }).join("");

  table.innerHTML = "<thead><tr>" + headerHtml + "</tr></thead><tbody>" + bodyHtml + "</tbody>";

  table.querySelectorAll("select[data-mapping-row]").forEach((select) => {
    select.addEventListener("change", () => {
      const row = rows[Number(select.dataset.mappingRow)];
      if (!row) return;
      if (select.value) state.roomMappings.set(row.key, select.value);
      else state.roomMappings.delete(row.key);
      invalidateScheduleResults();
      renderMappings();
    });
  });
}
