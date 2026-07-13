function normalizeTechnicianHours(value) {
  const numeric = Number(String(value ?? "").trim());
  const hours = Math.round(numeric * 10) / 10;
  return Number.isFinite(hours) && hours > 0 ? hours : 0;
}

function totalTechnicianHours() {
  return state.technicians.reduce((total, technician) => total + technician.dailyHours, 0);
}

function getDailyCapacityHours() {
  if (state.technicians.length) return totalTechnicianHours();
  return Math.max(0, Number(el("dailyHours").value) || 0);
}

function createTechnicianUsage(planDates) {
  return Object.fromEntries(planDates.map((date) => [
    date,
    new Map(state.technicians.map((technician) => [technician.id, 0]))
  ]));
}

function selectTechnicianForJob(date, duration, usageByDate) {
  if (!state.technicians.length) return null;
  const dayUsage = usageByDate[date];
  return state.technicians
    .map((technician, index) => {
      const used = dayUsage.get(technician.id) || 0;
      return { technician, index, remaining: technician.dailyHours - used };
    })
    .filter((candidate) => candidate.remaining + 1e-9 >= duration)
    .sort((a, b) => a.remaining - b.remaining || a.index - b.index)[0]?.technician || null;
}

function reserveTechnicianHours(date, technician, duration, usageByDate) {
  if (!technician) return;
  const dayUsage = usageByDate[date];
  dayUsage.set(technician.id, (dayUsage.get(technician.id) || 0) + duration);
}

function addTechnician() {
  const name = el("technicianName").value.trim();
  const dailyHours = normalizeTechnicianHours(el("technicianHours").value);
  if (!name) {
    setNotice("technicianValidation", ["Enter a technician name."], "bad");
    return;
  }
  if (!dailyHours) {
    setNotice("technicianValidation", ["Daily hours must be greater than zero."], "bad");
    return;
  }
  if (state.technicians.some((technician) => keyOf(technician.name) === keyOf(name))) {
    setNotice("technicianValidation", ["Technician names must be unique."], "bad");
    return;
  }

  state.technicians.push({
    id: state.technicianSequence,
    name,
    dailyHours
  });
  state.technicianSequence += 1;
  el("technicianName").value = "";
  setNotice("technicianValidation", ["Technician added."], "");
  invalidateScheduleResults();
  renderTechnicians();
}

function updateTechnician(id, field, value) {
  const technician = state.technicians.find((item) => item.id === id);
  if (!technician) return;

  if (field === "name") {
    const name = String(value ?? "").trim();
    const duplicate = state.technicians.some((item) => item.id !== id && keyOf(item.name) === keyOf(name));
    if (!name || duplicate) {
      setNotice("technicianValidation", [!name ? "Technician name cannot be blank." : "Technician names must be unique."], "bad");
      renderTechnicians();
      return;
    }
    technician.name = name;
  }

  if (field === "dailyHours") {
    const dailyHours = normalizeTechnicianHours(value);
    if (!dailyHours) {
      setNotice("technicianValidation", ["Daily hours must be greater than zero."], "bad");
      renderTechnicians();
      return;
    }
    technician.dailyHours = dailyHours;
  }

  setNotice("technicianValidation", []);
  invalidateScheduleResults();
  renderTechnicians();
}

function removeTechnician(id) {
  state.technicians = state.technicians.filter((technician) => technician.id !== id);
  setNotice("technicianValidation", []);
  invalidateScheduleResults();
  renderTechnicians();
}

function renderTechnicians() {
  const table = el("technicianTable");
  const fallbackHours = Math.max(0, Number(el("dailyHours").value) || 0);
  const capacity = getDailyCapacityHours();
  const mode = state.technicians.length ? "Technician capacity" : "Fallback daily target";
  el("technicianSummary").innerHTML = [
    `<span class="badge blue">Technicians: ${state.technicians.length}</span>`,
    `<span class="badge good">Daily capacity: ${capacity.toFixed(1)} h</span>`,
    `<span class="muted">${mode}${state.technicians.length ? "" : ` (${fallbackHours.toFixed(1)} h)`}</span>`
  ].join("");

  const headers = ["Technician", "Daily hours", "Action"];
  const headerHtml = headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("");
  if (!state.technicians.length) {
    table.innerHTML = `<thead><tr>${headerHtml}</tr></thead><tbody><tr><td colspan="3" class="muted">No technicians added. Scheduling will use Daily target hours.</td></tr></tbody>`;
    return;
  }

  table.innerHTML = `
    <thead><tr>${headerHtml}</tr></thead>
    <tbody>
      ${state.technicians.map((technician) => `
        <tr>
          <td><input type="text" data-technician-id="${technician.id}" data-technician-field="name" value="${escapeHtml(technician.name)}" aria-label="Technician name"></td>
          <td><input type="number" min="0.1" step="0.1" data-technician-id="${technician.id}" data-technician-field="dailyHours" value="${technician.dailyHours.toFixed(1)}" aria-label="Daily hours for ${escapeHtml(technician.name)}"></td>
          <td><button type="button" class="secondary" data-remove-technician="${technician.id}">Remove</button></td>
        </tr>
      `).join("")}
    </tbody>
  `;

  table.querySelectorAll("[data-technician-field]").forEach((input) => {
    input.addEventListener("change", () => {
      updateTechnician(
        Number(input.dataset.technicianId),
        input.dataset.technicianField,
        input.value
      );
    });
  });

  table.querySelectorAll("[data-remove-technician]").forEach((button) => {
    button.addEventListener("click", () => removeTechnician(Number(button.dataset.removeTechnician)));
  });
}
