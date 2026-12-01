# Oak River Air — Airline Reservation System

A local **academic demonstration** of a one-departure-per-booking airline reservation system. Each booking supports 1–4 fictional passengers, with a distinct seat for each passenger. Payments are **simulated** and recorded as `SIMULATED` / `VOIDED`; no card number is entered or charged.

## Features

- Customer registration, sign-in/sign-out and expiring session cookies.
- Search flights by origin, destination and date; show details, base fare and remaining capacity.
- Passenger entry, seat selection, reservation confirmation, unique booking references, booking list and cancellation.
- Administrator-only dashboard and screens to add airports, aircraft with seats, reusable flight definitions, dated departures and fares; view reservations.
- MySQL tables for customers, sessions, airports, aircraft, seats, flights, departure instances, fares, passengers, bookings, seat claims and demo payments.
- Atomic booking/cancellation SQL sequences. Active seat allocations have a composite primary key `(flight_instance_id, seat_id)` that rejects duplicate active claims.
- Responsive HTML/CSS pages using JavaScript to call JSON endpoints; no frontend build step.

## Architecture and limitations

```
Browser HTML/CSS/JS ── same-origin JSON API ── Node.js built-in HTTP server
                                               │
                                               └── MySQL 8+ via the local `mysql` CLI
```

The server invokes the MySQL client per command; a transaction batch runs on one connection. SQL values from user input are encoded as UTF-8 hexadecimal expressions (not interpolated raw SQL text). This **is not a production-hardened commercial booking service**; it has no real payment processing, real-time airline feeds, time-zone conversion, emails, coupon codes, layovers or refunds. The MySQL CLI must be installed locally; Node itself has no external npm dependencies. Avoid exposing the server directly to the internet.

## Requirements

- Node.js 20 or newer (`node --version`).
- MySQL Server 8.0+ and the `mysql` command-line client (`mysql --version`).
- A MySQL account with privileges for the local demonstration database.
- Git for source history and Codex CLI for the instructor-required development log (run those tools yourself).

### Step 1: Install and start MySQL

**Apple Silicon Mac (Homebrew):**

```bash
brew install mysql node
brew services start mysql
mysql --version
node --version
```

If `mysql` is installed but is not on your PATH, set `MYSQL_BIN=/opt/homebrew/bin/mysql` in `.env`. Homebrew configurations vary; follow the password/setup instructions printed by Homebrew. On Windows/Linux, install MySQL 8+ and ensure `mysql` is callable in a terminal.

### Step 2: Create a local database and user

Sign in as an administrative MySQL account (`mysql -u root -p` or your local equivalent), and execute:

```sql
CREATE DATABASE IF NOT EXISTS airline_course_demo CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'airline_app'@'127.0.0.1' IDENTIFIED BY 'replace-with-strong-local-password';
GRANT ALL PRIVILEGES ON airline_course_demo.* TO 'airline_app'@'127.0.0.1';
FLUSH PRIVILEGES;
```

Use the identical database login credentials in the private `.env` file. The host definition above is for TCP connections from `127.0.0.1`; adjust if your MySQL installation uses `localhost` or another host.

### Step 3: Configure and seed the application

From inside `application/`:

```bash
cp .env.example .env
# EDIT .env with your local values and do not commit it
mysql -h 127.0.0.1 -u airline_app -p airline_course_demo < sql/schema.sql
mysql -h 127.0.0.1 -u airline_app -p airline_course_demo < sql/seed.sql
npm run check
```

Seeded demo flights include **ATL → MCO on December 10 and 12, 2026**, plus other routes later in December. Change/add departure dates if they are already in the past when you test; flights in the past are intentionally unavailable to book. Sample flights carry 16 seats each. No customer accounts are seeded: register a fictional customer on the web page.

### Step 4: Create your own local admin demo account

In a terminal, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` just for this command. Example:

```bash
ADMIN_EMAIL=demo-admin@example.test ADMIN_PASSWORD='ChooseYourOwnStrongPass123!' npm run create-admin
```

**Do not publish the password**, paste a real personal password, or include actual credentials in the submission. The command creates or updates the named local admin user. Use a synthetic email and a unique demo-only password.

### Step 5: Run the system

```bash
npm start
```

Open **http://localhost:3000** on your own machine. Check **http://localhost:3000/api/health** for a JSON result like `{ "ok": true, "database": "reachable", "mode": "demo" }` — only after a successful MySQL connection.

**Basic demonstration:** register and sign in; search ATL → MCO for 2026-12-10; choose one departure; select passenger data and an unused seat; confirm the demo payment; copy the booking reference; view **My Bookings**; cancel; confirm the seat becomes available again. Then sign into the demo administrator account to add/inspect an airport, aircraft, scheduled flight and fare.

## Commands and tests

```bash
npm run check                     # syntax check + 7 automated unit/static tests
npm test                          # tests/security.test.js + tests/static.test.js
SMOKE_DATE=2026-12-10 node tests/integration-smoke.js
```

The integration smoke test requires the **server and MySQL already running**. It creates fictional customer accounts and a booking, tests a duplicate seat and blocked permissions, cancels, checks seat release, and checks repeated-cancellation behavior. It changes the demo database. **It has not been run in the artifact-building environment**, which did not have the MySQL server/client installed. The 7 automated unit/static tests passed; they do **not** establish database correctness.

For additional required checks (concurrent clients, transaction rollback, persistence after server restart, admin mutations, desktop/mobile usability) see `../Evidence/Templates/Functional_Test_Log.md` and `../Documents/Test_and_Evaluation.docx`.

## Page inventory

All pages are in `public/`:

| Page | Purpose | Data/authorization |
| --- | --- | --- |
| `index.html` | Search form | Public, airports |
| `register.html` | Create customer account | Public |
| `login.html` | Sign in | Public |
| `flights.html` | Search results | Public |
| `flight-details.html` | Departure details | Public |
| `booking.html` | Passenger names and seats | Signed-in user |
| `confirmation.html` | Lookup booking reference | Booking owner or admin |
| `my-bookings.html` | Bookings and navigation to cancellation | Signed-in user |
| `admin.html` | Metrics | Admin |
| `admin-airports.html` | Add airports | Admin |
| `admin-aircraft.html` | Add aircraft and seats | Admin |
| `admin-flights.html` | Add flight routes and dated departures | Admin |
| `admin-fares.html` | Update fares | Admin |
| `admin-reservations.html` | Review bookings | Admin |

Server authorization is enforced at the API level. Individual HTML files can be fetched but do not expose protected database data without an appropriate session.

## Database integrity and exact seat rule

- `seats` belong to an aircraft; a seat label such as `1A` can be reused on a different plane.
- `flight_instances` bind the aircraft to one dated departure.
- `active_seat_claims` has **PRIMARY KEY (flight_instance_id, seat_id)**. A second request attempting the same active seat hits a database uniqueness error.
- The SQL transaction then rolls back rather than storing a half-completed booking. Check behavior on your own MySQL installation and save evidence.
- Cancelling changes the booking status to `CANCELLED`, voids the simulated payment, and removes active seat claims while retaining historical bookings/passengers.

## Documentation, versions and GitHub

Read `../GitHub_Resume/GITHUB_RELEASE_GUIDE.md` before publishing. The project source is a **starter classroom implementation** rather than verifiable Alpha/Beta/Production Git history. You must create, improve and document actual versions with Codex CLI, evidence and Git tags before final submission.

## Security and safe publication

- `.env` and `node_modules/` should not be published; `.gitignore` excludes them.
- Use only synthetic names, fake flights and simulated payments.
- Run on localhost for course evaluation; it is not certified for public deployment.
- All booking totals are stored in integer cents. The baseline demo supports USD only and one flight per booking.
