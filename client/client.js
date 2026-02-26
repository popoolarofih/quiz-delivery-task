
const { io } = require('socket.io-client');
const http = require('http');

//Config
const clientId  = process.argv[2] || `cli-${Math.random().toString(36).slice(2, 6)}`;
const serverUrl = process.argv[3] || 'http://localhost:3001';

// State
let lastSeq = 0;
const ackedSeqs = new Set();

const C = {
  reset:   '\x1b[0m',
  bold:    '\x1b[1m',
  cyan:    '\x1b[36m',
  green:   '\x1b[32m',
  yellow:  '\x1b[33m',
  red:     '\x1b[31m',
  magenta: '\x1b[35m',
  grey:    '\x1b[90m',
};

function ts() {
  return `${C.grey}[${new Date().toLocaleTimeString()}]${C.reset}`;
}

function reconcile() {
  const url = `${serverUrl}/reconcile?clientId=${encodeURIComponent(clientId)}&lastSeq=${lastSeq}`;
  console.log(`${ts()} ${C.yellow}⟳ Calling reconcile: ${url}${C.reset}`);

  http.get(url, (res) => {
    let body = '';
    res.on('data', d => (body += d));
    res.on('end', () => {
      try {
        const { missed, count } = JSON.parse(body);
        if (count === 0) {
          console.log(`${ts()} ${C.green}✓ No missed questions — fully up to date.${C.reset}`);
          return;
        }
        console.log(`${ts()} ${C.yellow}↩ Reconcile returned ${count} missed question(s):${C.reset}`);
        missed.forEach(q => {
          if (!ackedSeqs.has(q.seq)) {
            displayQuestion(q, true);
          }
        });
      } catch (e) {
        console.error(`${ts()} ${C.red}Reconcile parse error: ${e.message}${C.reset}`);
      }
    });
  }).on('error', err => {
    console.error(`${ts()} ${C.red}Reconcile request failed: ${err.message}${C.reset}`);
  });
}

function displayQuestion(q, recovered = false) {
  const badge = recovered
    ? `${C.yellow}[RECOVERED]${C.reset}`
    : `${C.cyan}[LIVE]${C.reset}`;

  console.log(`\n${ts()} ${badge} ${C.bold}seq=${q.seq}${C.reset} — ${q.text}`);
  if (q.latex) {
    console.log(`${C.magenta}  (LaTeX expression — render in browser for formatted output)${C.reset}`);
  }
  if (q.options) {
    q.options.forEach((opt, i) => {
      const label = String.fromCharCode(65 + i); 
      console.log(`  ${C.grey}${label})${C.reset} ${opt}`);
    });
  }
}

function sendAck(socket, q) {
  socket.emit('ack', { clientId, seq: q.seq });
  ackedSeqs.add(q.seq);
  console.log(`${ts()} ${C.green}✓ ACK sent for seq=${q.seq}${C.reset}`);
}


console.log(`\n${C.bold}${C.cyan}Quiz CLI Client${C.reset}`);
console.log(`  clientId  : ${C.bold}${clientId}${C.reset}`);
console.log(`  server    : ${serverUrl}\n`);

const socket = io(serverUrl, {
  query: { clientId },
  reconnectionDelay: 2000,
  reconnectionAttempts: 10,
});

socket.on('connect', () => {
  console.log(`${ts()} ${C.green}Connected (socketId=${socket.id})${C.reset}`);
});

socket.on('connected', (data) => {
  console.log(`${ts()} Server greeting received. Total questions so far: ${data.totalQuestions}`);
});

socket.on('question', (q) => {
  // Gap detection
  if (lastSeq > 0 && q.seq !== lastSeq + 1) {
    const missing = [];
    for (let s = lastSeq + 1; s < q.seq; s++) missing.push(s);
    console.log(
      `\n${ts()} ${C.red}⚠️  WARNING: Gap detected — expected seq ${lastSeq + 1}, received seq ${q.seq}. Missing: [${missing.join(', ')}]${C.reset}`
    );
  }

  if (q.seq > lastSeq) lastSeq = q.seq;

  displayQuestion(q);

  setTimeout(() => sendAck(socket, q), 300);
});

socket.on('ack_confirmed', ({ seq }) => {
  console.log(`${ts()} ACK confirmed for seq=${seq}`);
});

socket.on('disconnect', (reason) => {
  console.log(`${ts()} ${C.yellow}Disconnected: ${reason}${C.reset}`);
});

socket.on('reconnect_attempt', (n) => {
  console.log(`${ts()} ${C.yellow}Reconnect attempt #${n}…${C.reset}`);
});

socket.on('reconnect', () => {
  console.log(`${ts()} ${C.green}Reconnected! Running reconciliation…${C.reset}`);
  reconcile();
});

socket.on('reconnect_failed', () => {
  console.log(`${ts()} ${C.red}Reconnection failed. Exiting.${C.reset}`);
  process.exit(1);
});

socket.on('error', (err) => {
  console.error(`${ts()} ${C.red}Socket error: ${JSON.stringify(err)}${C.reset}`);
});

// Graceful shutdown
process.on('SIGINT', () => {
  console.log(`\n${ts()} ${C.yellow}Shutting down…${C.reset}`);
  socket.disconnect();
  process.exit(0);
});
