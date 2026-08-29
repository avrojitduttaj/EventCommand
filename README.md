# EVENTOS — AI Event Operations Command Center

> **Run the event. Not the chaos.**

EVENTOS is a production-grade, AI-powered event management and operations platform designed for organizers to plan, execute, monitor, resolve incidents, and optimize events like conferences, hackathons, and meetups from a single, unified Command Center.

---

## 1. Project Overview & Problem Statement

### The Problem
Organizing large-scale events is a logistical nightmare. Organizers balance overlapping schedules, room capacities, budget overruns, volunteer assignments, and real-time incidents (e.g., hardware failures or medical emergencies) across disconnected tools. When an issue arises, organizers lack the consolidated data to make quick decisions, leading to delays, scheduling conflicts, and poor attendee experience.

### The Solution
EVENTOS unites all event operations into a single command dashboard. By combining:
1. **Dynamic Schedule & Room Capacity Auditing**
2. **Secure Ticket QR Code Check-Ins**
3. **Active Incident & Task Tracking**
4. **Gemini Event Copilot** for natural language queries and server-validated corrective actions.

Organizers can detect and resolve conflicts with a single click, keeping event operations fluid and controlled.

---

## 2. Core Features (P0 & P1 Workflows)

- **Unified Command Center Dashboard**: Real-time KPI statistics (attendance rate, remaining budget, overdue tasks, active incidents).
- **Venue Digital Twin / Room Occupancy**: Visual progress bar tracking room occupancy (expected attendance vs. capacity limit), dynamically highlighting critical overflows (e.g., Room B overcapacity).
- **Algorithmic Conflict Detection**: Automatic calculations checking for room time overlaps (Room Double-Booking) and capacity overflows.
- **Secure QR Check-in**: Mobile-friendly check-in console validating tickets/QR tokens, updating stats instantly, and preventing duplicate check-ins at both application and database UNIQUE constraint levels.
- **Gemini Event Copilot**: Natural-language operational Q&A grounded in live database state. Recommends structured corrective actions (e.g., swapping a session to a larger room) which organizers can approve and execute with a single click.
- **Task & Volunteer Kanban Board**: Visual checklist of work items, assignees, priorities, and deadlines, highlighting overdue items.
- **Incident Logger**: Active logging and severity tracking of medical, network, power, and equipment incidents.
- **Live Audit Logging**: Full server-side log recording all mutations (seeding, check-ins, AI-driven room moves) for security compliance.

---

## 3. Tech Stack

- **Framework**: Next.js 16 (App Router, React 19, TypeScript)
- **Database**: SQLite (Local development/testing fallback) / PostgreSQL (Production target)
- **ORM**: Prisma 6.4.0 (Object-Relational Mapping)
- **Styling**: Tailwind CSS v4 (Sleek dark command center theme)
- **AI Core**: Gemini API (`@google/generative-ai` SDK)
- **Testing**: Vitest (Unit & Integration tests)
- **Session Management**: Lightweight secure JWT session cookies signed with HMAC-SHA256 (HttpOnly, Secure, SameSite=Lax, zero external dependencies)
- **Validation**: Zod (Input schema validation)

---

## 4. Database Model

The database is structured with a clean, normalized relational schema:

```
User (id, email, name, role [SUPER_ADMIN, EVENT_MANAGER, VOLUNTEER, JUDGE, PARTICIPANT], passwordHash)
 │
 ├── Participant (id, userId, ticketCode, qrToken, checkedIn, checkedInAt)
 │     └── CheckIn (id, participantId [UNIQUE], scannedById, checkedInAt) ── [Enforces single check-in]
 │
 └── Evaluation (id, submissionId, judgeId, innovationScore, techScore, uxScore, impactScore, feasibilityScore)
       └── Submission (id, teamName, projectUrl, repoUrl, totalScore)

Event (id, name, slug, description, startDate, endDate, maxParticipants, budgetAllocated, budgetSpent, status)
 ├── Room (id, name, capacity, location)
 │     └── Session (id, roomId, title, speakerName, startTime, endTime, expectedAttendance)
 ├── Task (id, title, assigneeName, priority, status, deadline)
 ├── BudgetExpense (id, category, plannedCost, actualCost, vendor, status)
 ├── Incident (id, title, severity, category, status, resolutionNotes)
 └── AuditLog (id, actorEmail, action, details, timestamp)
```

---

## 5. Security & Authorization Architecture

1. **HttpOnly Cookie Sessions**: Authentication tokens are stored in `HttpOnly`, `Secure`, `SameSite=Lax` cookies, preventing XSS attacks. Tokens are never exposed to `localStorage`.
2. **Server-Side Authorization (RBAC)**: Role checks are strictly enforced on all mutation API endpoints (e.g., checking in is restricted to `VOLUNTEER`/`MANAGER`/`ADMIN`, and executing AI-recommended database changes is restricted to `EVENT_MANAGER`/`SUPER_ADMIN`).
3. **Database-Level Integrity Constraints**: A dedicated `CheckIn` table with a `UNIQUE` index on `participantId` guarantees that duplicate check-ins are blocked at the transactional database level.
4. **Input Validation**: All query parameters and POST request bodies are validated on the server using `Zod` schemas.

---

## 6. AI Architecture & Gemini Integration

### Real Gemini Mode
When `GEMINI_API_KEY` is present in the environment variables, the system instantiates the `@google/generative-ai` SDK with `gemini-1.5-flash` to execute structured JSON queries. The AI receives the live database state (sessions, room sizes, conflicts, incidents, budgets) as system instructions. It outputs:
1. Natural language explanations.
2. Structured tool execution proposals (e.g. `MOVE_SESSION` action payloads).

### Demo AI Mode (Fallback)
If `GEMINI_API_KEY` is absent, the interface explicitly displays **"Demo AI Mode"** (to prevent misrepresentation). It runs a local, deterministic rule-based analysis engine on the same database context. For instance, when asked about room conflicts, it programmatically scans the database rooms for a suitable slot (matching capacity and ensuring no double-booking) and outputs the exact same room-swap recommendations as the live model.

---

## 7. Verification and Testing

We maintain a suite of unit and integration tests using **Vitest** in [tests/eventos.test.ts](file:///c:/Users/avroj/Desktop/DSAI/eventos/tests/eventos.test.ts):

1. **Check-In Validation**: Verifies that ticket codes verify correctly and checked-in flags are updated.
2. **Duplicate Check-In Prevention**: Asserts that trying to double-register check-ins throws database constraint violations.
3. **Conflict Detection**: Verifies that the algorithmic engine detects overcapacities and schedule overlaps.
4. **RBAC Security Checks**: Asserts that users with `PARTICIPANT` role trying to call administrative mutations are rejected.
5. **AI Tool Parameter Verification**: Tests that room moves validate room size constraints, execute database transactions, and register audit log details.

### To Run the Test Suite
```bash
npm run test
```

---

## 8. Setup and Execution Instructions

### Prerequisites
- Node.js (v18 or higher)
- npm (v9 or higher)

### Installation
1. Clone this repository and navigate to the directory:
   ```bash
   cd eventos
   ```
2. Install npm dependencies:
   ```bash
   npm install
   ```

### Environment Configuration
Create a `.env` file in the root directory (refer to `.env.example` if created, or configure directly):
```env
JWT_SECRET=eventos-super-secret-key-123456
ENABLE_DEV_AUTH=true
# Optional: Add key to activate real Gemini API (leaves Demo Mode if empty)
# GEMINI_API_KEY=your-gemini-api-key
```

### Database Initialization & Seeding
Prepare the SQLite database and seed the testing data:
```bash
npx prisma generate
npx prisma db push
node prisma/seed.js
```

### Running the Application
Start the Next.js development server:
```bash
npm run dev
```
Open `http://localhost:3000` in your web browser.

---

## 9. Golden Demo Guide

For a manual evaluation of the full command center, follow this step-by-step path:

1. **Login**: Open the portal. Click **Manager** under "Developer Quick Login" (or enter `manager@eventos.com` and password `password123`).
2. **Console Inspection**: Notice the KPI cards loading. See the **Room B** Digital Twin card highlighting a red **CRITICAL OVERCAPACITY WARNING** (expected 145 vs. 100 capacity).
3. **Copilot Interrogation**: In the Copilot sidebar, ask: *"Why is Room B overflowing and how do we resolve it?"*
4. **AI recommendation**: Notice the Copilot (Demo AI Mode) replies explaining that "AI Workshop" expects 145 attendees. It suggests moving it to **Main Hall A** (capacity 150) and renders a button **"Approve & Execute Action"**.
5. **Action Approval**: Click **"Approve & Execute Action"**.
6. **State Mutation**: The server validates the action, updates the database, and reports success. Observe that:
   - The critical warning disappears.
   - Room B digital twin status updates.
   - A new **MOVE_SESSION** record appears in the **Live Audit Log** table.
7. **Participant Check-In**: In the simulated scanner panel, type `TICKET-1004` and click **"Verify & Check In"**. You will see a success message for "Emma Watson," and the attendance KPI stats will increment.
8. **Security Boundary Check**: Try typing `TICKET-1004` again. Observe the duplicate check-in rejection.

---

## 10. Known Limitations & Roadmap

- **Database Provider**: SQLite is used for local development and testing to ensure a zero-dependency, out-of-the-box build. For production deployment, you can configure PostgreSQL in `schema.prisma` by changing the provider to `postgresql` and passing a standard `DATABASE_URL`.
- **Calendar Export**: Session calendar download is currently configured as a backend route (`/api/export/calendar`), generating `.ics` files.
- **Incidents & Judging**: High-level modules are fully seeded and integrated. Future extensions can support advanced volunteer SMS alerts.
