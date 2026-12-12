"use strict";

const PROCESS_COLORS = [
  "#6685e8",
  "#e99b4a",
  "#38a78c",
  "#c277cf",
  "#dc6977",
  "#4d9fbd",
  "#a58b39",
  "#6270bd"
];

const SAMPLE_PROCESSES = [
  { id: "P1", arrival: 0, burst: 5, priority: 2 },
  { id: "P2", arrival: 1, burst: 3, priority: 1 },
  { id: "P3", arrival: 2, burst: 1, priority: 3 },
  { id: "P4", arrival: 20, burst: 2, priority: 1 }
];

function makeResult(name, input) {
  return {
    name,
    processes: input.map((process) => ({ ...process, completion: 0 })),
    gantt: [],
    averageWaiting: 0,
    averageTurnaround: 0,
    utilization: 0
  };
}

function addSlice(gantt, id, start, end) {
  if (start >= end) return;
  const previous = gantt[gantt.length - 1];
  if (previous && previous.id === id && previous.end === start) {
    previous.end = end;
  } else {
    gantt.push({ id, start, end });
  }
}

function finishMetrics(result) {
  let totalWaiting = 0;
  let totalTurnaround = 0;
  let totalBurst = 0;
  let lastCompletion = 0;

  result.processes.forEach((process) => {
    process.turnaround = process.completion - process.arrival;
    process.waiting = process.turnaround - process.burst;
    totalWaiting += process.waiting;
    totalTurnaround += process.turnaround;
    totalBurst += process.burst;
    lastCompletion = Math.max(lastCompletion, process.completion);
  });

  result.averageWaiting = totalWaiting / result.processes.length;
  result.averageTurnaround = totalTurnaround / result.processes.length;
  result.utilization = lastCompletion > 0 ? (100 * totalBurst) / lastCompletion : 0;
  return result;
}

// FCFS sorts by arrival time and preserves input order for equal arrivals.
function fcfs(input) {
  const result = makeResult("FCFS", input);
  const order = result.processes
    .map((process, index) => ({ process, index }))
    .sort((a, b) => a.process.arrival - b.process.arrival || a.index - b.index);
  let time = 0;

  order.forEach(({ process }) => {
    if (time < process.arrival) {
      addSlice(result.gantt, "IDLE", time, process.arrival);
      time = process.arrival;
    }
    addSlice(result.gantt, process.id, time, time + process.burst);
    time += process.burst;
    process.completion = time;
  });

  return finishMetrics(result);
}

// SJF and Priority share a selection loop; ties use arrival, then input order.
function nonPreemptive(input, usePriority) {
  const name = usePriority ? "Priority (non-preemptive)" : "SJF (non-preemptive)";
  const result = makeResult(name, input);
  const done = result.processes.map(() => false);
  let finished = 0;
  let time = 0;

  while (finished < result.processes.length) {
    let best = -1;
    for (let index = 0; index < result.processes.length; index += 1) {
      const process = result.processes[index];
      if (done[index] || process.arrival > time) continue;

      if (best === -1) {
        best = index;
        continue;
      }

      const candidateKey = usePriority ? process.priority : process.burst;
      const bestProcess = result.processes[best];
      const bestKey = usePriority ? bestProcess.priority : bestProcess.burst;
      if (
        candidateKey < bestKey ||
        (candidateKey === bestKey && process.arrival < bestProcess.arrival)
      ) {
        best = index;
      }
    }

    if (best === -1) {
      let nextArrival = Infinity;
      for (let index = 0; index < result.processes.length; index += 1) {
        if (!done[index]) {
          nextArrival = Math.min(nextArrival, result.processes[index].arrival);
        }
      }
      addSlice(result.gantt, "IDLE", time, nextArrival);
      time = nextArrival;
      continue;
    }

    const process = result.processes[best];
    addSlice(result.gantt, process.id, time, time + process.burst);
    time += process.burst;
    process.completion = time;
    done[best] = true;
    finished += 1;
  }

  return finishMetrics(result);
}

function sjf(input) {
  // Choose the shortest process that has already arrived.
  return nonPreemptive(input, false);
}

function priority(input) {
  // Choose the highest-priority arrived process; smaller values rank first.
  return nonPreemptive(input, true);
}

// New arrivals join the ready queue before the interrupted process is requeued.
function roundRobin(input, quantum) {
  const result = makeResult(`Round Robin (q=${quantum})`, input);
  const order = result.processes
    .map((process, index) => ({ process, index }))
    .sort((a, b) => a.process.arrival - b.process.arrival || a.index - b.index)
    .map(({ index }) => index);
  const remaining = result.processes.map((process) => process.burst);
  const ready = [];
  let next = 0;
  let finished = 0;
  let time = 0;

  function admitArrivals() {
    while (
      next < order.length &&
      result.processes[order[next]].arrival <= time
    ) {
      ready.push(order[next]);
      next += 1;
    }
  }

  while (finished < result.processes.length) {
    admitArrivals();
    if (ready.length === 0) {
      const nextArrival = result.processes[order[next]].arrival;
      addSlice(result.gantt, "IDLE", time, nextArrival);
      time = nextArrival;
      admitArrivals();
    }

    const index = ready.shift();
    const run = Math.min(quantum, remaining[index]);
    const process = result.processes[index];
    addSlice(result.gantt, process.id, time, time + run);
    time += run;
    remaining[index] -= run;
    admitArrivals();

    if (remaining[index] > 0) {
      ready.push(index);
    } else {
      process.completion = time;
      finished += 1;
    }
  }

  return finishMetrics(result);
}

function compareAll(input, quantum) {
  return [
    fcfs(input),
    sjf(input),
    priority(input),
    roundRobin(input, quantum)
  ];
}

if (typeof document !== "undefined") {
  const rowContainer = document.getElementById("process-rows");
  const form = document.getElementById("simulation-form");
  const algorithmSelect = document.getElementById("algorithm");
  const quantumField = document.getElementById("quantum-field");
  const quantumInput = document.getElementById("quantum");
  const quantumError = document.getElementById("quantum-error");
  const formError = document.getElementById("form-error");
  const resultsContent = document.getElementById("results-content");
  const themeToggle = document.getElementById("theme-toggle");
  let nextRowId = 0;
  let hasSubmitted = true;

  function addProcessRow(process = { id: "", arrival: "", burst: "", priority: "" }) {
    const rowId = nextRowId;
    nextRowId += 1;
    const row = document.createElement("tr");
    row.dataset.rowId = String(rowId);

    [
      ["id", "ID", "text", "text"],
      ["arrival", "Arrival", "text", "numeric"],
      ["burst", "Burst", "text", "numeric"],
      ["priority", "Priority", "text", "text"]
    ].forEach(([field, label, type, inputmode]) => {
      const cell = document.createElement("td");
      const input = document.createElement("input");
      const error = document.createElement("span");
      const inputId = `process-${rowId}-${field}`;
      input.id = inputId;
      input.name = field;
      input.type = type;
      input.inputMode = inputmode;
      input.autocomplete = "off";
      input.className = `process-input${field === "id" ? " process-id" : ""}`;
      input.value = process[field] ?? "";
      input.setAttribute("aria-label", `${label}, process ${rowId + 1}`);
      input.setAttribute("aria-describedby", `${inputId}-error`);
      input.dataset.field = field;
      error.id = `${inputId}-error`;
      error.className = "field-error";
      error.dataset.errorFor = field;
      cell.append(input, error);
      row.append(cell);
    });

    const actionCell = document.createElement("td");
    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "delete-button";
    deleteButton.textContent = "×";
    deleteButton.setAttribute("aria-label", `Delete process ${rowId + 1}`);
    deleteButton.addEventListener("click", () => {
      row.remove();
      validateAndMaybeRun();
    });
    actionCell.append(deleteButton);
    row.append(actionCell);
    rowContainer.append(row);
  }

  function setFieldError(input, message) {
    input.setAttribute("aria-invalid", message ? "true" : "false");
    const error = document.getElementById(`${input.id}-error`);
    if (error) error.textContent = message;
  }

  function readProcesses() {
    const rows = [...rowContainer.querySelectorAll("tr")];
    const seenIds = new Set();
    const errors = [];
    const processes = rows.map((row, index) => {
      const fields = Object.fromEntries(
        [...row.querySelectorAll("input")].map((input) => [input.dataset.field, input])
      );
      const id = fields.id.value.trim();
      const arrivalText = fields.arrival.value.trim();
      const burstText = fields.burst.value.trim();
      const priorityText = fields.priority.value.trim();
      let arrival;
      let burst;
      let priorityValue;

      if (!id) {
        setFieldError(fields.id, "Enter a process ID.");
        errors.push(`Process ${index + 1} needs an ID.`);
      } else if (seenIds.has(id)) {
        setFieldError(fields.id, "Process IDs must be unique.");
        errors.push(`Process ID "${id}" is used more than once.`);
      } else {
        setFieldError(fields.id, "");
        seenIds.add(id);
      }

      if (!/^\d+$/.test(arrivalText)) {
        setFieldError(fields.arrival, "Use a whole number ≥ 0.");
        errors.push(`Process ${index + 1} arrival must be a whole number ≥ 0.`);
      } else {
        arrival = Number(arrivalText);
        if (!Number.isSafeInteger(arrival)) {
          setFieldError(fields.arrival, "Enter a safe whole number.");
          errors.push(`Process ${index + 1} arrival is too large.`);
        } else {
          setFieldError(fields.arrival, "");
        }
      }

      if (!/^\d+$/.test(burstText) || Number(burstText) <= 0) {
        setFieldError(fields.burst, "Use a whole number greater than 0.");
        errors.push(`Process ${index + 1} burst must be a whole number greater than 0.`);
      } else {
        burst = Number(burstText);
        if (!Number.isSafeInteger(burst)) {
          setFieldError(fields.burst, "Enter a safe whole number.");
          errors.push(`Process ${index + 1} burst is too large.`);
        } else {
          setFieldError(fields.burst, "");
        }
      }

      if (!/^-?\d+$/.test(priorityText)) {
        setFieldError(fields.priority, "Use a whole number.");
        errors.push(`Process ${index + 1} priority must be a whole number.`);
      } else {
        priorityValue = Number(priorityText);
        if (!Number.isSafeInteger(priorityValue)) {
          setFieldError(fields.priority, "Enter a safe whole number.");
          errors.push(`Process ${index + 1} priority is too large.`);
        } else {
          setFieldError(fields.priority, "");
        }
      }

      return { id, arrival, burst, priority: priorityValue };
    });

    if (rows.length === 0) {
      errors.push("Add at least one process to run a simulation.");
    }
    formError.textContent = [...new Set(errors)].join(" ");
    return errors.length === 0 ? processes : null;
  }

  function readQuantum() {
    const value = quantumInput.value.trim();
    if (!/^\d+$/.test(value) || Number(value) <= 0 || !Number.isSafeInteger(Number(value))) {
      quantumInput.setAttribute("aria-invalid", "true");
      quantumError.textContent = "Enter a whole number greater than 0.";
      return null;
    }
    quantumInput.setAttribute("aria-invalid", "false");
    quantumError.textContent = "";
    return Number(value);
  }

  function processColor(processes, id) {
    const index = processes.findIndex((process) => process.id === id);
    if (index < 0) return "#aeb8c7";
    return index < PROCESS_COLORS.length
      ? PROCESS_COLORS[index]
      : `hsl(${(index * 137.508) % 360} 62% 55%)`;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]);
  }

  function renderGantt(result, processes) {
    const longestLabel = Math.max(...result.gantt.map((slice) => slice.id.length));
    const widthPerUnit = Math.max(42, longestLabel * 8 + 22);
    const chartWidth = Math.max(720, result.gantt[result.gantt.length - 1].end * widthPerUnit);
    const plotY = 12;
    const plotHeight = 38;
    const scale = chartWidth / result.gantt[result.gantt.length - 1].end;
    const rects = result.gantt.map((slice) => {
      const x = slice.start * scale;
      const segmentWidth = (slice.end - slice.start) * scale;
      const fill = slice.id === "IDLE" ? "#dce2eb" : processColor(processes, slice.id);
      return `
        <g>
          <rect x="${x}" y="${plotY}" width="${segmentWidth}" height="${plotHeight}" rx="5"
            fill="${fill}" stroke="var(--surface)" stroke-width="2"></rect>
          <text x="${x + segmentWidth / 2}" y="${plotY + 24}" text-anchor="middle" class="gantt-label">
            ${escapeHtml(slice.id)}
          </text>
        </g>`;
    }).join("");
    const markers = result.gantt.map((slice) => {
      const x = slice.start * scale;
      return `
        <g>
          <line x1="${x}" y1="${plotY + plotHeight + 3}" x2="${x}" y2="${plotY + plotHeight + 8}"
            class="gantt-marker"></line>
          <text x="${x}" y="${plotY + plotHeight + 25}" text-anchor="middle" class="gantt-time">
            ${slice.start}
          </text>
        </g>`;
    }).join("");
    const lastEnd = result.gantt[result.gantt.length - 1].end;

    const description = result.gantt
      .map((slice) => `${slice.id} from ${slice.start} to ${slice.end}`)
      .join("; ");

    return `
      <div class="chart-heading">
        <h4>Gantt chart</h4>
        <span>Time units</span>
      </div>
      <div class="gantt-scroll" role="img" aria-label="${escapeHtml(`${result.name} Gantt chart: ${description}`)}">
        <svg class="gantt-svg" width="${chartWidth + 1}" height="88" viewBox="0 0 ${chartWidth + 1} 88"
          xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          ${rects}
          ${markers}
          <line x1="${chartWidth}" y1="${plotY + plotHeight + 3}" x2="${chartWidth}" y2="${plotY + plotHeight + 8}"
            class="gantt-marker"></line>
          <text x="${chartWidth}" y="${plotY + plotHeight + 25}" text-anchor="middle" class="gantt-time">
            ${lastEnd}
          </text>
        </svg>
      </div>
      <p class="chart-caption">Each block is labeled with its process ID; idle CPU time is shown as IDLE.</p>`;
  }

  function renderResult(result, processes) {
    const rows = result.processes.map((process) => `
      <tr>
        <td><span class="process-name">
          <span class="process-dot" style="--process-color:${processColor(processes, process.id)}" aria-hidden="true"></span>
          ${escapeHtml(process.id)}
        </span></td>
        <td>${process.arrival}</td>
        <td>${process.burst}</td>
        <td>${process.priority}</td>
        <td>${process.completion}</td>
        <td>${process.turnaround}</td>
        <td>${process.waiting}</td>
      </tr>`).join("");

    return `
      <article class="result-card">
        <div class="result-title-row">
          <h3>${escapeHtml(result.name)}</h3>
          <span class="pill">${result.processes.length} processes</span>
        </div>
        <div class="table-scroll result-table-scroll">
          <table class="result-table">
            <caption class="sr-only">${escapeHtml(result.name)} process completion and timing results</caption>
            <thead><tr>
              <th scope="col">ID</th><th scope="col">Arrival</th><th scope="col">Burst</th>
              <th scope="col">Priority</th><th scope="col">Completion</th>
              <th scope="col">Turnaround</th><th scope="col">Waiting</th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        ${renderGantt(result, processes)}
        <div class="metrics-grid" aria-label="Performance metrics">
          <div class="metric"><span class="metric-label">Average waiting time</span>
            <span class="metric-value">${result.averageWaiting.toFixed(2)}</span></div>
          <div class="metric"><span class="metric-label">Average turnaround time</span>
            <span class="metric-value">${result.averageTurnaround.toFixed(2)}</span></div>
          <div class="metric"><span class="metric-label">CPU utilization</span>
            <span class="metric-value">${result.utilization.toFixed(2)}%</span></div>
        </div>
      </article>`;
  }

  function bestIndex(results, metric) {
    return results.reduce(
      (best, result, index) => result[metric] < results[best][metric] ? index : best,
      0
    );
  }

  function renderBarChart(results, metric, title, winner) {
    const maximum = Math.max(...results.map((result) => result[metric]), 0);
    const rows = results.map((result, index) => {
      const width = maximum === 0 ? 0 : (100 * result[metric]) / maximum;
      return `
        <div class="bar-row${index === winner ? " is-best" : ""}">
          <span class="bar-label">${escapeHtml(result.name)}</span>
          <span class="bar-track" aria-hidden="true"><span class="bar-fill" style="width:${width}%"></span></span>
          <span class="bar-value">${result[metric].toFixed(2)}</span>
        </div>`;
    }).join("");

    return `<section class="bar-chart" aria-label="${title} bar chart">
      <h4>${title}</h4>${rows}
    </section>`;
  }

  function renderComparison(results) {
    const bestWaiting = bestIndex(results, "averageWaiting");
    const bestTurnaround = bestIndex(results, "averageTurnaround");
    const rows = results.map((result, index) => `
      <tr>
        <td>${escapeHtml(result.name)}</td>
        <td class="${index === bestWaiting ? "best-cell" : ""}">
          ${result.averageWaiting.toFixed(2)}
          ${index === bestWaiting ? '<span class="best-badge">Best</span>' : ""}
        </td>
        <td class="${index === bestTurnaround ? "best-cell" : ""}">
          ${result.averageTurnaround.toFixed(2)}
          ${index === bestTurnaround ? '<span class="best-badge">Best</span>' : ""}
        </td>
        <td>${result.utilization.toFixed(2)}%</td>
      </tr>`).join("");

    return `
      <article class="result-card">
        <div class="result-title-row">
          <h3>Algorithm comparison</h3>
          <span class="pill">Lower averages are better</span>
        </div>
        <div class="table-scroll">
          <table class="comparison-table">
            <caption class="sr-only">Performance comparison across all scheduling algorithms</caption>
            <thead><tr>
              <th scope="col">Algorithm</th><th scope="col">Avg waiting</th>
              <th scope="col">Avg turnaround</th><th scope="col">CPU utilization</th>
            </tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        <div class="comparison-charts">
          ${renderBarChart(results, "averageWaiting", "Average waiting time", bestWaiting)}
          ${renderBarChart(results, "averageTurnaround", "Average turnaround time", bestTurnaround)}
        </div>
        <p class="chart-caption">Best algorithms are highlighted in green and marked in the comparison table.</p>
      </article>
      ${results.map((result) => renderResult(result, results[0].processes)).join("")}`;
  }

  function showEmptyState(message) {
    resultsContent.innerHTML = `<div class="empty-state"><strong>Results unavailable</strong>${escapeHtml(message)}</div>`;
  }

  function runSimulation() {
    const processes = readProcesses();
    const needsQuantum = algorithmSelect.value === "rr" || algorithmSelect.value === "compare";
    const quantum = needsQuantum ? readQuantum() : 1;
    if (!processes || quantum === null) {
      showEmptyState("Correct the highlighted inputs, then run the simulation again.");
      return;
    }

    if (algorithmSelect.value === "compare") {
      resultsContent.innerHTML = renderComparison(compareAll(processes, quantum));
      return;
    }

    const algorithms = { fcfs, sjf, priority };
    const result = algorithmSelect.value === "rr"
      ? roundRobin(processes, quantum)
      : algorithms[algorithmSelect.value](processes);
    resultsContent.innerHTML = renderResult(result, processes);
  }

  function validateAndMaybeRun() {
    if (hasSubmitted) runSimulation();
    else readProcesses();
  }

  rowContainer.addEventListener("input", validateAndMaybeRun);
  document.getElementById("add-process").addEventListener("click", () => {
    addProcessRow();
    validateAndMaybeRun();
    rowContainer.lastElementChild.querySelector("input").focus();
  });

  document.getElementById("load-sample").addEventListener("click", () => {
    rowContainer.replaceChildren();
    SAMPLE_PROCESSES.forEach((process) => addProcessRow(process));
    formError.textContent = "";
    if (hasSubmitted) runSimulation();
  });

  algorithmSelect.addEventListener("change", () => {
    const needsQuantum = algorithmSelect.value === "rr" || algorithmSelect.value === "compare";
    quantumField.hidden = !needsQuantum;
    if (hasSubmitted) runSimulation();
  });
  quantumInput.addEventListener("input", () => {
    if (hasSubmitted && (algorithmSelect.value === "rr" || algorithmSelect.value === "compare")) {
      runSimulation();
    }
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    hasSubmitted = true;
    runSimulation();
  });

  themeToggle.addEventListener("click", () => {
    const isDark = document.documentElement.dataset.theme !== "dark";
    document.documentElement.dataset.theme = isDark ? "dark" : "light";
    themeToggle.setAttribute("aria-pressed", String(isDark));
    themeToggle.querySelector(".theme-label").textContent = isDark ? "Light mode" : "Dark mode";
    document.querySelector('meta[name="theme-color"]').content = isDark ? "#101725" : "#f4f7fb";
  });

  SAMPLE_PROCESSES.forEach((process) => addProcessRow(process));
  runSimulation();
}
