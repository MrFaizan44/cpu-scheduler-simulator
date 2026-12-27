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


/* =====================================================================
   INTERFACE
   Everything above this line is the scheduling engine (fcfs, sjf,
   priority, roundRobin, compareAll). Everything below draws the page.
   ===================================================================== */
const INKS = ["#2f5da8", "#2e7d62", "#a8571c", "#6e449a", "#a8365a", "#2f7e99", "#7a6a1f", "#4652a0"];
const SHORT_NAMES = { "FCFS": "FCFS", "SJF (non-preemptive)": "SJF", "Priority (non-preemptive)": "Priority" };

if (typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);
  const rows = $("process-rows");
  const formError = $("form-error");
  const quantumField = $("quantum-field");
  const quantumInput = $("quantum");
  const quantumError = $("quantum-error");
  const chartBox = $("chart-scroll");
  const scrub = $("scrub");
  const clock = $("clock");
  const playButton = $("play");
  const stateBox = $("state");
  const resultsBox = $("results");
  const boardSub = $("board-sub");

  let algo = "fcfs";
  let current = null;      // { processes, results: [result, ...], end }
  let timer = null;

  const esc = (v) => String(v).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const short = (name) => SHORT_NAMES[name] || name;
  const fmt = (n) => n.toFixed(2);

  function inkFor(processes, id) {
    const i = processes.findIndex((p) => p.id === id);
    return i < INKS.length ? INKS[i] : `hsl(${(i * 137.5) % 360} 45% 38%)`;
  }

  /* ---------------- process rows ---------------- */
  let rowCount = 0;
  function addRow(p = { id: "", arrival: "", burst: "", priority: "" }) {
    const n = rowCount++;
    const tr = document.createElement("tr");
    const fields = [["id", "ID"], ["arrival", "Arrival"], ["burst", "Burst"], ["priority", "Priority"]];
    fields.forEach(([key, label]) => {
      const td = document.createElement("td");
      const input = document.createElement("input");
      input.id = `p${n}-${key}`;
      input.dataset.field = key;
      input.value = p[key] ?? "";
      input.autocomplete = "off";
      input.inputMode = key === "id" ? "text" : "numeric";
      input.setAttribute("aria-label", `${label}, row ${n + 1}`);
      input.setAttribute("aria-describedby", `${input.id}-err`);
      const err = document.createElement("span");
      err.className = "field-error";
      err.id = `${input.id}-err`;
      if (key === "id") {
        const wrap = document.createElement("div");
        wrap.className = "id-cell";
        const sw = document.createElement("span");
        sw.className = "swatch";
        sw.setAttribute("aria-hidden", "true");
        wrap.append(sw, input);
        td.append(wrap, err);
      } else {
        td.append(input, err);
      }
      tr.append(td);
    });
    const td = document.createElement("td");
    const rm = document.createElement("button");
    rm.type = "button";
    rm.className = "remove";
    rm.textContent = "×";
    rm.setAttribute("aria-label", `Remove row ${n + 1}`);
    rm.addEventListener("click", () => { tr.remove(); run(); });
    td.append(rm);
    tr.append(td);
    rows.append(tr);
  }

  function setError(input, msg) {
    input.setAttribute("aria-invalid", msg ? "true" : "false");
    $(`${input.id}-err`).textContent = msg;
  }

  function readProcesses() {
    const seen = new Set();
    let bad = false;
    const list = [...rows.querySelectorAll("tr")].map((tr) => {
      const f = Object.fromEntries([...tr.querySelectorAll("input")].map((i) => [i.dataset.field, i]));
      const id = f.id.value.trim();
      const a = f.arrival.value.trim();
      const b = f.burst.value.trim();
      const pr = f.priority.value.trim();

      let msg = "";
      if (!id) msg = "Enter an ID.";
      else if (seen.has(id)) msg = "This ID is already used.";
      seen.add(id);
      setError(f.id, msg); bad ||= !!msg;

      msg = /^\d+$/.test(a) && Number.isSafeInteger(Number(a)) ? "" : "Whole number, 0 or more.";
      setError(f.arrival, msg); bad ||= !!msg;

      msg = /^\d+$/.test(b) && Number(b) > 0 && Number.isSafeInteger(Number(b)) ? "" : "Whole number, 1 or more.";
      setError(f.burst, msg); bad ||= !!msg;

      msg = /^-?\d+$/.test(pr) && Number.isSafeInteger(Number(pr)) ? "" : "Whole number.";
      setError(f.priority, msg); bad ||= !!msg;

      const sw = tr.querySelector(".swatch");
      return { id, arrival: Number(a), burst: Number(b), priority: Number(pr), sw };
    });

    list.forEach((p, i) => { p.sw.style.background = i < INKS.length ? INKS[i] : `hsl(${(i * 137.5) % 360} 45% 38%)`; delete p.sw; });

    if (list.length === 0) { formError.textContent = "Add at least one process to run the simulation."; return null; }
    formError.textContent = bad ? "Fix the boxes marked in red to see the results." : "";
    return bad ? null : list;
  }

  function readQuantum() {
    const v = quantumInput.value.trim();
    const ok = /^\d+$/.test(v) && Number(v) > 0 && Number.isSafeInteger(Number(v));
    quantumInput.setAttribute("aria-invalid", ok ? "false" : "true");
    quantumError.textContent = ok ? "" : "Whole number, 1 or more.";
    return ok ? Number(v) : null;
  }

  /* ---------------- gantt drawing ---------------- */
  function drawChart() {
    if (!current) {
      chartBox.innerHTML = `<p class="empty">The timeline appears here once every box above is filled in correctly.</p>`;
      return;
    }
    const { processes, results, end } = current;
    const many = results.length > 1;
    const left = many ? 92 : 12;
    const avail = Math.max(320, chartBox.clientWidth || 900);
    const u = Math.max(26, (avail - left - 8) / end);
    const width = Math.ceil(left + end * u + 8);
    const rowH = 40, tickH = 22, gap = 14;
    const rowTop = (i) => i * (rowH + tickH + gap);
    const height = rowTop(results.length) - gap + 6;
    const t = Number(scrub.value);
    const x = (time) => left + time * u;

    const rowsSvg = results.map((r, i) => {
      const y0 = rowTop(i);
      const blocks = r.gantt.map((s) => {
        const idle = s.id === "IDLE";
        const w = (s.end - s.start) * u;
        const dim = s.start >= t && t < end ? " gantt-dim" : "";
        const fill = idle ? "var(--idle)" : inkFor(processes, s.id);
        const label = w >= 22
          ? `<text x="${x(s.start) + w / 2}" y="${y0 + rowH / 2 + 4.5}" text-anchor="middle" class="${idle ? "gantt-idle-label" : "gantt-block-label"}">${idle ? (w >= 40 ? "idle" : "") : esc(s.id)}</text>`
          : "";
        return `<g class="${dim.trim()}"><rect x="${x(s.start)}" y="${y0}" width="${w}" height="${rowH}" fill="${fill}" stroke="var(--panel)" stroke-width="1.5"></rect>${label}<title>${esc(s.id)} from ${s.start} to ${s.end}</title></g>`;
      }).join("");
      const marks = [...new Set(r.gantt.flatMap((s) => [s.start, s.end]))];
      const ticks = marks.map((m) =>
        `<line x1="${x(m)}" x2="${x(m)}" y1="${y0 + rowH}" y2="${y0 + rowH + 5}" class="gantt-axis"></line>
         <text x="${x(m)}" y="${y0 + rowH + 18}" text-anchor="middle" class="gantt-tick">${m}</text>`).join("");
      const axis = `<line x1="${x(0)}" x2="${x(end)}" y1="${y0 + rowH}" y2="${y0 + rowH}" class="gantt-axis"></line>`;
      const name = many ? `<text x="0" y="${y0 + rowH / 2 + 4.5}" class="gantt-row-label">${esc(short(r.name).replace(/ \(q=\d+\)/, ""))}</text>` : "";
      return name + blocks + axis + ticks;
    }).join("");

    const ph = `<line x1="${x(t)}" x2="${x(t)}" y1="-4" y2="${height - 4}" class="playhead"></line>
                <path d="M${x(t) - 5} -8 h10 l-5 6 z" class="playhead-cap"></path>`;

    const desc = results.map((r) => `${short(r.name)}: ${r.gantt.map((s) => `${s.id} ${s.start} to ${s.end}`).join(", ")}`).join(". ");
    chartBox.innerHTML = `<svg width="${width}" height="${height + 10}" viewBox="0 -10 ${width} ${height + 10}" role="img" aria-label="${esc(desc)}">${rowsSvg}${ph}</svg>`;
  }

  /* ---------------- what is happening at time t ---------------- */
  function drawState() {
    if (!current) { stateBox.innerHTML = ""; return; }
    const t = Number(scrub.value);
    clock.textContent = `t = ${t}`;
    const { results } = current;

    if (results.length > 1) {
      stateBox.innerHTML = `<dl class="state">${results.map((r) => {
        const s = r.gantt.find((g) => g.start <= t && t < g.end);
        return `<div><dt>${esc(short(r.name).replace(/ \(q=\d+\)/, ""))}</dt><dd>${s ? esc(s.id === "IDLE" ? "idle" : s.id) : "done"}</dd></div>`;
      }).join("")}</dl>`;
      return;
    }

    const r = results[0];
    const s = r.gantt.find((g) => g.start <= t && t < g.end);
    const running = s && s.id !== "IDLE" ? s.id : null;
    const done = r.processes.filter((p) => p.completion <= t).map((p) => p.id);
    const waiting = r.processes.filter((p) => p.arrival <= t && p.completion > t && p.id !== running).map((p) => p.id);
    const notYet = r.processes.filter((p) => p.arrival > t).map((p) => p.id);
    const item = (label, list) => `<div><dt>${label}</dt><dd>${list.length ? esc(list.join(", ")) : "none"}</dd></div>`;
    stateBox.innerHTML = `<dl class="state">
      ${item("Running", running ? [running] : (s ? ["CPU idle"] : []))}
      ${item("Waiting", waiting)}
      ${item("Not arrived", notYet)}
      ${item("Finished", done)}</dl>`;
  }

  /* ---------------- results below the board ---------------- */
  function processTable(r) {
    const sorted = r.processes;
    return `<div class="table-wrap"><table class="data">
      <thead><tr><th scope="col">Process</th><th scope="col">Arrival</th><th scope="col">Burst</th><th scope="col">Priority</th>
        <th scope="col">Completion</th><th scope="col">Turnaround</th><th scope="col">Waiting</th></tr></thead>
      <tbody>${sorted.map((p) => `<tr><td>${esc(p.id)}</td><td>${p.arrival}</td><td>${p.burst}</td><td>${p.priority}</td>
        <td>${p.completion}</td><td>${p.turnaround}</td><td>${p.waiting}</td></tr>`).join("")}</tbody>
      <tfoot><tr><td>Average</td><td></td><td></td><td></td><td></td><td>${fmt(r.averageTurnaround)}</td><td>${fmt(r.averageWaiting)}</td></tr></tfoot>
    </table></div>`;
  }

  function drawResults() {
    if (!current) { resultsBox.innerHTML = ""; return; }
    const { results } = current;

    if (results.length === 1) {
      const r = results[0];
      resultsBox.innerHTML = `
        <h2>${esc(r.name)} results</h2>
        <div class="results-grid">
          <div>${processTable(r)}
            <p class="formula">Turnaround = completion − arrival. Waiting = turnaround − burst.</p></div>
          <div class="totals">
            <p class="total"><span class="num">${fmt(r.averageWaiting)}</span><span>average waiting time</span></p>
            <p class="total"><span class="num">${fmt(r.averageTurnaround)}</span><span>average turnaround time</span></p>
            <p class="total"><span class="num">${fmt(r.utilization)}%</span><span>CPU utilization</span></p>
          </div>
        </div>`;
      return;
    }

    const best = results.reduce((b, r) => (r.averageWaiting < b.averageWaiting ? r : b));
    const ties = results.filter((r) => r.averageWaiting === best.averageWaiting).map((r) => short(r.name));
    const max = Math.max(...results.map((r) => r.averageWaiting), 0.0001);
    resultsBox.innerHTML = `
      <h2>Comparison</h2>
      <p class="verdict">Lowest average waiting time: <strong>${esc(ties.join(" and "))}</strong> at ${fmt(best.averageWaiting)} time units.</p>
      <div class="results-grid">
        <div class="table-wrap"><table class="data">
          <thead><tr><th scope="col">Algorithm</th><th scope="col">Avg waiting</th><th scope="col">Avg turnaround</th><th scope="col">CPU utilization</th></tr></thead>
          <tbody>${results.map((r) => `<tr class="${r.averageWaiting === best.averageWaiting ? "best" : ""}">
            <td>${esc(r.name)}</td><td>${fmt(r.averageWaiting)}</td><td>${fmt(r.averageTurnaround)}</td><td>${fmt(r.utilization)}%</td></tr>`).join("")}</tbody>
        </table></div>
        <div class="bars" aria-label="Average waiting time by algorithm">
          ${results.map((r) => `<div class="bar ${r.averageWaiting === best.averageWaiting ? "best" : ""}">
            <span>${esc(short(r.name))}</span>
            <span class="track"><span class="fill" style="display:block;width:${(100 * r.averageWaiting) / max}%"></span></span>
            <span class="num">${fmt(r.averageWaiting)}</span></div>`).join("")}
        </div>
      </div>
      <div style="margin-top:24px">
        ${results.map((r) => `<details class="detail"><summary>${esc(r.name)}: process table</summary>${processTable(r)}</details>`).join("")}
      </div>`;
  }

  /* ---------------- run everything ---------------- */
  function stop() {
    clearInterval(timer); timer = null;
    playButton.textContent = "Play";
    playButton.setAttribute("aria-label", "Play timeline");
  }

  function run() {
    stop();
    const processes = readProcesses();
    const needsQ = algo === "rr" || algo === "compare";
    quantumField.hidden = !needsQ;
    const q = needsQ ? readQuantum() : 1;

    if (!processes || q === null) {
      current = null;
    } else {
      const results = algo === "compare" ? compareAll(processes, q)
        : algo === "rr" ? [roundRobin(processes, q)]
        : [({ fcfs, sjf, priority })[algo](processes)];
      const end = Math.max(...results.map((r) => r.gantt[r.gantt.length - 1].end));
      current = { processes, results, end };
      scrub.max = String(end);
      scrub.value = String(end);
      boardSub.textContent = algo === "compare"
        ? `All four algorithms on the same time axis, quantum ${q}.`
        : `${results[0].name}, finishes at time ${end}.`;
    }
    playButton.disabled = scrub.disabled = !current;
    drawChart(); drawState(); drawResults();
  }

  /* ---------------- events ---------------- */
  rows.addEventListener("input", run);
  $("add-process").addEventListener("click", () => {
    addRow();
    rows.lastElementChild.querySelector("input").focus();
    run();
  });
  $("load-sample").addEventListener("click", () => {
    rows.replaceChildren();
    SAMPLE_PROCESSES.forEach((p) => addRow(p));
    run();
  });
  $("clear-all").addEventListener("click", () => {
    rows.replaceChildren();
    addRow();
    run();
  });

  document.querySelectorAll("#algo-group button").forEach((b) => {
    b.addEventListener("click", () => {
      algo = b.dataset.algo;
      document.querySelectorAll("#algo-group button").forEach((o) => o.setAttribute("aria-checked", String(o === b)));
      run();
    });
  });
  // arrow keys move between algorithm choices
  $("algo-group").addEventListener("keydown", (e) => {
    const list = [...document.querySelectorAll("#algo-group button")];
    const i = list.indexOf(document.activeElement);
    if (i < 0 || !["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"].includes(e.key)) return;
    e.preventDefault();
    const next = list.at((i + (e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1)) % list.length);
    next.focus(); next.click();
  });

  quantumInput.addEventListener("input", run);
  $("q-up").addEventListener("click", () => { quantumInput.value = String((Number(quantumInput.value) || 0) + 1); run(); });
  $("q-down").addEventListener("click", () => { quantumInput.value = String(Math.max(1, (Number(quantumInput.value) || 2) - 1)); run(); });

  scrub.addEventListener("input", () => { drawChart(); drawState(); });
  playButton.addEventListener("click", () => {
    if (timer) { stop(); return; }
    if (Number(scrub.value) >= Number(scrub.max)) scrub.value = "0";
    playButton.textContent = "Pause";
    playButton.setAttribute("aria-label", "Pause timeline");
    drawChart(); drawState();
    timer = setInterval(() => {
      const t = Number(scrub.value) + 1;
      scrub.value = String(t);
      drawChart(); drawState();
      if (t >= Number(scrub.max)) stop();
    }, 550);
  });

  let resizeTimer;
  window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(drawChart, 120); });

  $("theme-toggle").addEventListener("click", (e) => {
    const dark = document.documentElement.dataset.theme !== "dark";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    e.currentTarget.setAttribute("aria-pressed", String(dark));
    e.currentTarget.textContent = dark ? "Graph paper mode" : "Blueprint mode";
  });

  SAMPLE_PROCESSES.forEach((p) => addRow(p));
  run();
}
