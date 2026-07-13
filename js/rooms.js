function classifyRoom(todayGuest, previousGuest) {
  const today = keyOf(todayGuest);
  const previous = keyOf(previousGuest);
  if (!today && !previous) return "Vacant";
  if (today && !previous) return "New arrival";
  if (today && previous && today === previous) return "Occupied";
  if (today && previous && today !== previous) return "Changeover";
  if (!today && previous) return "Checkout";
  return "Vacant";
}

function deriveRoomPlans(rows) {
  const normalized = rows.map((row) => ({
    Room: row.Room ?? "",
    ROOM_TYPE: row.ROOM_TYPE ?? "",
    ROOM_STATUS: row.ROOM_STATUS ?? "",
    ORA_DATE: row.ORA_DATE ?? "",
    CHAR_D: row.CHAR_D ?? "",
    DAY: row.DAY ?? "",
    GUEST: row.GUEST ?? "",
    PlanDate: parseDateValue(row.DAY) || parseDateValue(row.ORA_DATE)
  })).filter((row) => row.Room && row.PlanDate);

  const byRoom = new Map();
  normalized.forEach((row) => {
    const room = keyOf(row.Room);
    if (!byRoom.has(room)) byRoom.set(room, []);
    byRoom.get(room).push(row);
  });

  const output = [];
  byRoom.forEach((roomRows) => {
    roomRows.sort((a, b) => a.PlanDate.localeCompare(b.PlanDate));
    roomRows.forEach((row, index) => {
      const previous = roomRows[index - 1];
      const status = classifyRoom(row.GUEST, previous ? previous.GUEST : "");
      const window = state.maintenanceWindows[status] || ["", ""];
      output.push({
        Room: row.Room,
        Date: row.PlanDate,
        ROOM_TYPE: row.ROOM_TYPE,
        ROOM_STATUS: row.ROOM_STATUS,
        GUEST: row.GUEST,
        "Previous Guest": previous ? previous.GUEST : "",
        Availability: status,
        "Window Start": window[0],
        "Window End": window[1]
      });
    });
  });
  return output.sort((a, b) => a.Date.localeCompare(b.Date) || String(a.Room).localeCompare(String(b.Room)));
}

function rebuildRoomIndex() {
  state.roomByKey = new Map();
  state.rooms.forEach((room) => state.roomByKey.set(`${keyOf(room.Room)}|${room.Date}`, room));
}

function getFilteredRooms() {
  const q = keyOf(el("roomSearch").value);
  const status = el("roomStatusFilter").value;
  return state.rooms.filter((room) => {
    const matchesStatus = !status || room.Availability === status;
    const matchesSearch = !q || Object.values(room).some((v) => keyOf(v).includes(q));
    return matchesStatus && matchesSearch;
  });
}

function renderRooms() {
  const rows = getFilteredRooms();
  const counts = countBy(state.rooms, "Availability");
  renderMetricGrid("roomSummary", [
    { value: state.rooms.length, label: "Room-day rows" },
    { value: counts["Vacant"] || 0, label: "Vacant" },
    { value: counts["Changeover"] || 0, label: "Changeovers" },
    { value: counts["Occupied"] || 0, label: "Occupied" }
  ]);
  renderTable("roomTable", ["Date", "Room", "Availability", "Window Start", "Window End", "GUEST", "Previous Guest", "ROOM_TYPE", "ROOM_STATUS"], rows);
  renderSummaries();
}

function countBy(rows, field) {
  return rows.reduce((acc, row) => {
    const key = row[field] || "Blank";
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}
