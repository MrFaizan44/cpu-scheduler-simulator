#include <algorithm>
#include <iostream>
#include <string>
#include <vector>
using namespace std;

struct Process {
    string id;
    int arrival, burst;
};

int main() {
    int n;
    cout << "Number of processes: ";
    if (!(cin >> n) || n <= 0) { cout << "Invalid number\n"; return 1; }

    vector<Process> p(n);
    for (auto &x : p) {
        cout << "ID Arrival Burst: ";
        if (!(cin >> x.id >> x.arrival >> x.burst) || x.arrival < 0 || x.burst <= 0) {
            cout << "Invalid input\n";
            return 1;
        }
    }

    stable_sort(p.begin(), p.end(), [](const Process &a, const Process &b) {
        return a.arrival < b.arrival;
    });

    int time = 0;
    double totalWT = 0, totalTAT = 0;
    string gantt = "0";

    cout << "\nID\tCT\tTAT\tWT\n";
    for (const auto &x : p) {
        if (time < x.arrival) {          // CPU is idle
            time = x.arrival;
            gantt += " --idle-- " + to_string(time);
        }
        time += x.burst;
        int tat = time - x.arrival;
        int wt = tat - x.burst;
        totalTAT += tat;
        totalWT += wt;
        gantt += " --" + x.id + "-- " + to_string(time);
        cout << x.id << '\t' << time << '\t' << tat << '\t' << wt << '\n';
    }

    cout << "\nGantt: " << gantt << '\n';
    cout << "Average WT: " << totalWT / n << '\n';
    cout << "Average TAT: " << totalTAT / n << '\n';
}