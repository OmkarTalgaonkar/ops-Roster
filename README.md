# Ops Roster

Automated, constraint-based monthly shift scheduling and conflict detection application built with **Next.js (App Router)** and **PostgreSQL (Neon)**.

- **Live Application:** https://ops-rostery.vercel.app/
- **Repository:** https://github.com/OmkarTalgaonkar/ops-Roster

---

## Core Features

- **Monthly Roster Generation:** Generates full monthly shift schedules across pods, brands, and processes (`ACC`, `CS`, `NDR`, `RET`), complete with an **Alternative Plan Comparison** benchmark.
- **Multi-Brand Calendar Rules:** Supports distinct brand operating calendars (**365-day**, **No holidays**, and **Sunday & holidays off**) across **Company**, **Pod**, **Brand**, **Process**, and **Employee** views.
- **Conflict & Gap Detection:** Automatically flags uncovered process minimums, weekly-off collisions, and approved leave conflicts under **Needs attention**.
- **Operational Change Handling:** Logs leaves, recalculates coverage gaps, ranks eligible skill-matched backups for reassignment, tracks post-publish edits in **Published Roster Change Notifications**, and exports schedules via **CSV**.

---

## Tech Stack

- **Framework:** Next.js (App Router, TypeScript)
- **Database:** PostgreSQL (Neon)
- **Deployment:** Vercel

---

## Design & Architecture Q&A

### 1. How did you model employees, brands, processes, pods, and their relationships?
I modeled the domain relationally in PostgreSQL by separating static organizational rules from monthly schedule instances:
- **Pods** group operational teams, while **Brands** belong to pods and define their own calendar mode (`365-day`, `no-holiday`, or `sun-and-holidays-off`).
- **Processes** (`ACC`, `CS`, `NDR`, `RET`) define required daily headcount minimums per brand/pod.
- **Employees** belong to a pod, carry weekly off-day rules and an `active` status, and link via many-to-many skill mappings to the specific **Brands** and **Processes** they are qualified to cover.
- **Rosters, Assignments, Leaves, and Change Logs** sit in operational tables referencing those entities so schedules can be regenerated or audited without mutating master rules.

### 2. How does your system generate a roster and determine whether it satisfies the required constraints?
The roster engine runs a deterministic, constraint-based pass across every date in the target month. For each brand, it first evaluates the brand's calendar mode to determine whether the date is an active working day. On active days, it filters eligible active employees matching the required brand and process skills, excludes anyone on weekly off or approved leave, and assigns shifts to meet per-process headcount minimums while balancing workload against a shifted rotation baseline. Afterward, a validation pass checks every brand-process-date slot against required minimums and flags any shortfall or leave collision in **Needs attention**.

### 3. How did you handle the difference between single-resource brands and brands with multiple employees?
Rather than hardcoding separate logic paths for single-resource vs. multi-employee brands, the engine treats staffing uniformly through **process headcount minimums** and **multi-skill eligibility**. On a single-resource brand, one employee holds all required process skills (`ACC`, `CS`, `NDR`, `RET`) with a minimum headcount of `1`, allowing the scheduler to assign that single operator across the brand's required processes on working days. On multi-employee brands, higher headcount minimums or split skill sets naturally distribute assignments across multiple specialists in the pod.

### 4. What happens when an employee manages all processes for a brand but is unavailable on a required working day?
When a single-resource operator has an approved leave or weekly off on an active brand working day, the scheduler refuses to silently double-book or violate their off-day constraint. Instead, it leaves those process slots uncovered, surfaces an explicit coverage gap in **Needs attention**, and queries the pod for cross-trained backup candidates who hold the matching brand and process skills and are available that day so a lead can assign coverage in one click.

### 5. How does your system handle conflicting requirements or insufficient staffing?
Hard constraints (approved leaves, brand non-working days, and inactive status) are never violated automatically. When total available headcount cannot satisfy all process minimums on a given day, the engine fills as many required slots as possible deterministically, flags every unmet minimum or post-generation leave collision as a conflict, and ranks eligible backup candidates by skill match and availability—keeping trade-off decisions transparent rather than hiding shortfalls.

### 6. Which parts of the process did you automate, and which did you leave under human control? Why?
- **Automated:** Monthly baseline schedule generation, brand holiday/calendar filtering, weekly-off enforcement, conflict/gap detection, backup candidate ranking, and post-publish change logging. These are repetitive, rule-heavy tasks where deterministic speed eliminates human error.
- **Human-Controlled:** Adding/editing staff skills and leaves, choosing which ranked backup covers an unexpected shortage, and advancing the approval workflow (**Draft → Pod Lead Approved → Published**). Real-world exceptions—like asking someone to swap a shift or approving overtime—require operational context that a lead should explicitly sign off on.

### 7. If the company doubled its team and brand count, what would you change about your solution?
1. **Database & Query Scaling:** Add composite indexes on `(month, brand_id, date)` and `(employee_id, date)` for shift and leave lookups, and move monthly roster generation into an asynchronous background job with progress status rather than a synchronous request.
2. **Solver Optimization:** Replace greedy/heuristic daily assignment with an integer linear programming (ILP) or constraint-satisfaction solver (e.g., OR-Tools) to optimize fairness, consecutive-shift limits, and cross-pod backup sharing globally across the month.
3. **Granular Permissions:** Introduce role-based access control (RBAC) so Pod Leads only edit and approve their own pods while Ops Admins manage global brand calendars.

### 8. If you had one additional week to work on this, what would you improve first?
1. **Self-Service Shift Swaps & Leave Impact Preview:** Show a real-time coverage impact warning inside `/leaves` *before* a manager approves a leave request, alongside an employee shift-swap request flow.
2. **Direct Employee Active/Inactive Toggle in UI:** Expose the database's `active` flag directly in the `/staff` edit modal so leads can onboard/offboard staff without editing skill checkboxes.
3. **Automated Slack/Email Alerts & Automated Tests:** Send instant notifications when a **Published** roster incurs a conflict, and add end-to-end Playwright tests covering every calendar mode and approval transition.
