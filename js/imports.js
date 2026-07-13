async function onJobImport(event) {
  if (typeof XLSX === "undefined") {
    setNotice("jobValidation", ["Excel engine did not load. Please use the rebuilt index.html file, not app.template.html."], "bad");
    return;
  }
  const file = event.target.files[0];
  if (!file) return;
  try {
    const rows = await readWorkbookFile(file);
    const missing = validateHeaders(rows, JOB_HEADERS);
    if (missing.length) {
      setNotice("jobValidation", [`Missing required columns: ${missing.join(", ")}`], "bad");
      return;
    }
    state.jobs = coerceRows(rows, JOB_HEADERS, OPTIONAL_JOB_HEADERS);
    setNotice("jobValidation", [`Imported ${state.jobs.length} jobs from ${file.name}.`], "");
    updateJobFilters();
    renderJobs();
    invalidateScheduleResults();
    renderMappings();
  } catch (error) {
    setNotice("jobValidation", [`Import failed: ${error.message}`], "bad");
  }
}

async function onRoomImport(event) {
  if (typeof XLSX === "undefined") {
    setNotice("roomValidation", ["Excel engine did not load. Please use the rebuilt index.html file, not app.template.html."], "bad");
    return;
  }
  const file = event.target.files[0];
  if (!file) return;
  try {
    const rows = await readWorkbookFile(file);
    const missing = validateHeaders(rows, ROOM_HEADERS);
    if (missing.length) {
      setNotice("roomValidation", [`Missing required columns: ${missing.join(", ")}`], "bad");
      return;
    }
    state.rooms = deriveRoomPlans(coerceRows(rows, ROOM_HEADERS));
    rebuildRoomIndex();
    setNotice("roomValidation", [`Imported ${state.rooms.length} room-day rows from ${file.name}.`], "");
    renderRooms();
    invalidateScheduleResults();
    renderMappings();
  } catch (error) {
    setNotice("roomValidation", [`Import failed: ${error.message}`], "bad");
  }
}
