# EDATECH Quiz Delivery System

A reliable real-time question delivery system built with **Node.js**, **Socket.IO**, and **Express**.

## Features

- Monotonically increasing sequence numbers on every question
- Per-client ACK tracking on the server
- Client-side gap detection with clear console warnings
- `GET /reconcile` endpoint for reconnecting clients to catch up
- Auto-broadcaster: sends a new question every 8 seconds (demo mode)
- Browser client with KaTeX LaTeX rendering (bonus)
- Node.js CLI client for multi-client simulation (bonus)
- In-memory storage (architecture is Redis-ready)


## Quick Start (under 5 minutes)

### Prerequisites
- Node.js ≥ 18

### 1 — Start the server

```bash
cd server
npm install
npm start
```

Server starts on **http://localhost:3001**

### 2a — Browser client (recommended)

Open `client/index.html` directly in your browser (no build step needed — it's a single HTML file).

- A random `clientId` is pre-filled for you
- Click **Connect**
- Questions arrive every ~8 seconds automatically
- Open a second browser tab with a different `clientId` to simulate multi-client (bonus)

### 2b — Node.js CLI client

```bash
cd client
npm install

# How it works - Single client
npm start

# Two clients simultaneously (open two terminals)
node client.js Rofih
node client.js bob
```

---

## REST API

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/reconcile?clientId=XXX&lastSeq=N` | Returns all unACK'd questions with seq > N |
| POST | `/question` | Manually inject a question (JSON body: `{ text, options, answer }`) |
| GET | `/stats` | View per-client ACK state and question count |

### Example: reconcile a client

```bash
curl "http://localhost:3001/reconcile?clientId=alice&lastSeq=3"
```

### Example: inject a question manually

```bash
curl -X POST http://localhost:3001/question \
  -H "Content-Type: application/json" \
  -d '{
    "text": "What is 2 + 2?",
    "options": ["3", "4", "5", "6"],
    "answer": "4"
  }'
```

### Example: inject a LaTeX question

```bash
curl -X POST http://localhost:3001/question \
  -H "Content-Type: application/json" \
  -d '{
    "text": "\\frac{x^2 - 1}{x + 1}",
    "options": ["x - 1", "x + 1", "1", "0"],
    "answer": "x - 1",
    "latex": true
  }'
```

---

## How It Works

### Sequence numbers
Every question is assigned a `seq` integer (1, 2, 3, …) before being dispatched. This number never resets.

### Per-client ACK tracking
The server maintains a `Set<seq>` for every `clientId`. When a client emits an `ack` event, the server adds that sequence number to the client's acknowledged set.

### Gap detection (client-side)
The client tracks the last sequence number it received. If `seq > lastSeq + 1`, it logs:
```
WARNING: Gap detected — expected seq 3, received seq 5. Missing: [3, 4]
```

### Reconciliation
On reconnection, the client calls:
```
GET /reconcile?clientId=alice&lastSeq=4
```
The server returns every stored question where `seq > 4` AND not yet ACK'd by `alice`. The client renders these as **Recovered** cards and ACKs them.

### Socket.IO events

| Direction | Event | Payload |
|-----------|-------|---------|
| Server → Client | `question` | `{ seq, id, text, options, answer, latex?, timestamp }` |
| Client → Server | `ack` | `{ clientId, seq }` |
| Server → Client | `ack_confirmed` | `{ clientId, seq }` |
| Server → Client | `connected` | `{ message, clientId, serverTime, totalQuestions }` |

---

## Bonus Features

### LaTeX rendering (KaTeX)
Questions with `latex: true` are rendered using [KaTeX](https://katex.org/) in the browser client. The demo includes three LaTeX questions:
- `\frac{x^2 - 1}{x + 1} = 0`
- `\int_0^1 x^2 \, dx`
- `\sum_{n=1}^{\infty} \frac{1}{n^2}`

### Multi-client simulation
Run two CLI clients simultaneously:
```bash
# Terminal 1
node client/client.js alice

# Terminal 2
node client/client.js bob
```
Each maintains independent ACK state. The `/stats` endpoint shows both.

### Redis (architecture note)
The `QuizSession` class is a clean singleton that uses in-memory data structures (`Map`, `Set`, `Array`). To add Redis persistence, replace these with Redis commands (`HSET`, `SADD`, `LPUSH`) — no other changes are needed.

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3001` | Server port |
