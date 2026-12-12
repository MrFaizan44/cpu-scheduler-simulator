# CPU Scheduling Algorithm Simulator

A C++ command-line simulator that compares FCFS, SJF (non-preemptive),
Priority (non-preemptive) and Round Robin scheduling.

## Build and run
    g++ -std=c++17 -Wall -Wextra scheduler.cpp -o scheduler
    ./scheduler

## Input format
Each process is entered as: `ID Arrival Burst Priority`

## Rules
- A smaller priority number means a higher priority (1 is highest).
- Ties: earlier arrival first, then the process entered first.
- Round Robin: a process arriving during a time slice joins the queue
  before the interrupted process.

## Output
Per-process completion, turnaround and waiting times, a Gantt chart,
average metrics, CPU utilization and a comparison of all algorithms.
