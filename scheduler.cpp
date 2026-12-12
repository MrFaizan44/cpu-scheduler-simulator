// CPU Scheduling Algorithm Simulator and Performance Comparison
// Algorithms: FCFS, SJF (non-preemptive), Priority (non-preemptive), Round Robin
// Rule: a smaller priority number means a HIGHER priority (1 = highest).
// Ties: earlier arrival first, then the process entered first.

#include <algorithm>
#include <iomanip>
#include <iostream>
#include <limits>
#include <queue>
#include <set>
#include <string>
#include <vector>
using namespace std;

struct Process {
    string id;
    int arrival = 0, burst = 0, priority = 0;
    int completion = 0, turnaround = 0, waiting = 0;
};

struct Slice {
    string id;
    int start, end;
};

struct Result {
    string name;
    vector<Process> procs;   // same order as the input
    vector<Slice> gantt;
    double avgWT = 0, avgTAT = 0, utilization = 0;
};

// ---------- helpers ----------

void addSlice(vector<Slice> &g, const string &id, int start, int end) {
    if (start >= end) return;
    if (!g.empty() && g.back().id == id && g.back().end == start)
        g.back().end = end;              // merge consecutive slices of the same process
    else
        g.push_back({id, start, end});
}

void finishMetrics(Result &r) {
    double wt = 0, tat = 0;
    int totalBurst = 0, lastEnd = 0;
    for (auto &p : r.procs) {
        p.turnaround = p.completion - p.arrival;
        p.waiting = p.turnaround - p.burst;
        wt += p.waiting;
        tat += p.turnaround;
        totalBurst += p.burst;
        lastEnd = max(lastEnd, p.completion);
    }
    int n = r.procs.size();
    r.avgWT = wt / n;
    r.avgTAT = tat / n;
    r.utilization = lastEnd > 0 ? 100.0 * totalBurst / lastEnd : 0;
}

// ---------- algorithms ----------

// FCFS: order by arrival time (stable, so input order breaks ties)
Result fcfs(const vector<Process> &input) {
    Result r;
    r.name = "FCFS";
    r.procs = input;
    int n = r.procs.size();

    vector<int> order(n);
    for (int i = 0; i < n; i++) order[i] = i;
    stable_sort(order.begin(), order.end(), [&](int a, int b) {
        return r.procs[a].arrival < r.procs[b].arrival;
    });

    int time = 0;
    for (int i : order) {
        if (time < r.procs[i].arrival) {
            addSlice(r.gantt, "IDLE", time, r.procs[i].arrival);
            time = r.procs[i].arrival;
        }
        addSlice(r.gantt, r.procs[i].id, time, time + r.procs[i].burst);
        time += r.procs[i].burst;
        r.procs[i].completion = time;
    }
    finishMetrics(r);
    return r;
}

// SJF and Priority share the same loop. Only the selection key differs.
Result nonPreemptive(const vector<Process> &input, bool usePriority) {
    Result r;
    r.name = usePriority ? "Priority (non-preemptive)" : "SJF (non-preemptive)";
    r.procs = input;
    int n = r.procs.size();
    vector<bool> done(n, false);
    int finished = 0, time = 0;

    while (finished < n) {
        int best = -1;
        for (int i = 0; i < n; i++) {
            if (done[i] || r.procs[i].arrival > time) continue;
            if (best == -1) { best = i; continue; }
            int keyI = usePriority ? r.procs[i].priority : r.procs[i].burst;
            int keyB = usePriority ? r.procs[best].priority : r.procs[best].burst;
            if (keyI < keyB ||
                (keyI == keyB && r.procs[i].arrival < r.procs[best].arrival))
                best = i;                // equal key and arrival: lower input index stays
        }

        if (best == -1) {                // nobody has arrived yet: CPU idle
            int nextArrival = numeric_limits<int>::max();
            for (int i = 0; i < n; i++)
                if (!done[i]) nextArrival = min(nextArrival, r.procs[i].arrival);
            addSlice(r.gantt, "IDLE", time, nextArrival);
            time = nextArrival;
            continue;
        }

        addSlice(r.gantt, r.procs[best].id, time, time + r.procs[best].burst);
        time += r.procs[best].burst;
        r.procs[best].completion = time;
        done[best] = true;
        finished++;
    }
    finishMetrics(r);
    return r;
}

// Round Robin: a process that arrives during a time slice joins the queue
// BEFORE the process that was just interrupted.
Result roundRobin(const vector<Process> &input, int quantum) {
    Result r;
    r.name = "Round Robin (q=" + to_string(quantum) + ")";
    r.procs = input;
    int n = r.procs.size();

    vector<int> order(n), remaining(n);
    for (int i = 0; i < n; i++) { order[i] = i; remaining[i] = r.procs[i].burst; }
    stable_sort(order.begin(), order.end(), [&](int a, int b) {
        return r.procs[a].arrival < r.procs[b].arrival;
    });

    queue<int> ready;
    int next = 0, finished = 0, time = 0;
    auto admit = [&]() {
        while (next < n && r.procs[order[next]].arrival <= time)
            ready.push(order[next++]);
    };

    while (finished < n) {
        admit();
        if (ready.empty()) {             // CPU idle until the next arrival
            int t = r.procs[order[next]].arrival;
            addSlice(r.gantt, "IDLE", time, t);
            time = t;
            admit();
        }
        int i = ready.front();
        ready.pop();
        int run = min(quantum, remaining[i]);
        addSlice(r.gantt, r.procs[i].id, time, time + run);
        time += run;
        remaining[i] -= run;
        admit();                         // newcomers go in first
        if (remaining[i] > 0) {
            ready.push(i);
        } else {
            r.procs[i].completion = time;
            finished++;
        }
    }
    finishMetrics(r);
    return r;
}

// ---------- output ----------

void printGantt(const vector<Slice> &g) {
    string bar = "", times = "";
    for (const auto &s : g) {
        int w = max<int>({(int)s.id.size() + 2, (int)to_string(s.start).size() + 1, 4});
        int left = (w - (int)s.id.size()) / 2;
        string cell = string(left, ' ') + s.id;
        cell += string(w - cell.size(), ' ');
        bar += "|" + cell;
        string t = to_string(s.start);
        times += t + string(w + 1 - t.size(), ' ');
    }
    bar += "|";
    times += to_string(g.back().end);
    cout << "\nGantt chart:\n" << bar << "\n" << times << "\n";
}

void printResult(const Result &r) {
    cout << "\n=== " << r.name << " ===\n";
    cout << left << setw(8) << "ID" << setw(9) << "Arrival" << setw(7) << "Burst"
         << setw(10) << "Priority" << setw(8) << "CT" << setw(8) << "TAT"
         << setw(8) << "WT" << "\n";
    for (const auto &p : r.procs)
        cout << left << setw(8) << p.id << setw(9) << p.arrival << setw(7) << p.burst
             << setw(10) << p.priority << setw(8) << p.completion << setw(8)
             << p.turnaround << setw(8) << p.waiting << "\n";
    printGantt(r.gantt);
    cout << fixed << setprecision(2);
    cout << "\nAverage waiting time    : " << r.avgWT << "\n";
    cout << "Average turnaround time : " << r.avgTAT << "\n";
    cout << "CPU utilization         : " << r.utilization << " %\n";
}

void printComparison(const vector<Result> &results) {
    cout << "\n=== Comparison ===\n";
    cout << left << setw(28) << "Algorithm" << setw(14) << "Avg WT"
         << setw(14) << "Avg TAT" << "CPU util %\n";
    cout << fixed << setprecision(2);
    for (const auto &r : results)
        cout << left << setw(28) << r.name << setw(14) << r.avgWT
             << setw(14) << r.avgTAT << r.utilization << "\n";

    auto bestWT = min_element(results.begin(), results.end(),
        [](const Result &a, const Result &b) { return a.avgWT < b.avgWT; });
    auto bestTAT = min_element(results.begin(), results.end(),
        [](const Result &a, const Result &b) { return a.avgTAT < b.avgTAT; });
    cout << "\nLowest average waiting time    : " << bestWT->name << "\n";
    cout << "Lowest average turnaround time : " << bestTAT->name << "\n";
}

// ---------- input ----------

void clearInput() {
    cin.clear();
    cin.ignore(numeric_limits<streamsize>::max(), '\n');
}

vector<Process> readProcesses() {
    int n;
    while (true) {
        cout << "Number of processes: ";
        if (cin >> n && n > 0) break;
        cout << "Invalid number. Enter a positive integer.\n";
        clearInput();
    }

    vector<Process> procs;
    set<string> used;
    for (int i = 0; i < n; i++) {
        while (true) {
            Process p;
            cout << "Process " << i + 1 << " (ID Arrival Burst Priority): ";
            if (!(cin >> p.id >> p.arrival >> p.burst >> p.priority)) {
                cout << "Invalid input. Use: ID Arrival Burst Priority (numbers).\n";
                clearInput();
                continue;
            }
            if (p.arrival < 0) { cout << "Arrival time cannot be negative.\n"; continue; }
            if (p.burst <= 0) { cout << "Burst time must be greater than 0.\n"; continue; }
            if (used.count(p.id)) { cout << "Process ID already used.\n"; continue; }
            used.insert(p.id);
            procs.push_back(p);
            break;
        }
    }
    return procs;
}

int readQuantum() {
    int q;
    while (true) {
        cout << "Time quantum: ";
        if (cin >> q && q > 0) return q;
        cout << "Invalid quantum. Enter a positive integer.\n";
        clearInput();
    }
}

// ---------- main ----------

int main() {
    cout << "CPU Scheduling Simulator\n";
    cout << "(Priority: smaller number = higher priority)\n\n";
    vector<Process> procs = readProcesses();

    while (true) {
        cout << "\n----- Menu -----\n"
             << "1. FCFS\n2. SJF (non-preemptive)\n3. Priority (non-preemptive)\n"
             << "4. Round Robin\n5. Compare all\n6. Enter new processes\n0. Exit\n"
             << "Choice: ";
        int choice;
        if (!(cin >> choice)) {
            if (cin.eof()) break;
            cout << "Invalid choice.\n";
            clearInput();
            continue;
        }

        if (choice == 0) break;
        else if (choice == 1) printResult(fcfs(procs));
        else if (choice == 2) printResult(nonPreemptive(procs, false));
        else if (choice == 3) printResult(nonPreemptive(procs, true));
        else if (choice == 4) printResult(roundRobin(procs, readQuantum()));
        else if (choice == 5) {
            int q = readQuantum();
            vector<Result> all = {fcfs(procs), nonPreemptive(procs, false),
                                  nonPreemptive(procs, true), roundRobin(procs, q)};
            for (const auto &r : all) printResult(r);
            printComparison(all);
        }
        else if (choice == 6) procs = readProcesses();
        else cout << "Invalid choice.\n";
    }
    cout << "Goodbye.\n";
    return 0;
}
