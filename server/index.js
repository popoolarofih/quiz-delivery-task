const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const session = require('./quizSession');

const PORT = process.env.PORT || 3001;


const app = express();
app.use(cors());
app.use(express.json());

const srv = http.createServer(app);
const io = new Server(srv, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});


// GET /reconcile?clientId=XXX&lastSeq=N

app.get('/reconcile', (req, res) => {
  const { clientId, lastSeq } = req.query;

  if (!clientId) {
    return res.status(400).json({ error: 'clientId is required' });
  }

  const lastSeqNum = parseInt(lastSeq, 10) || 0;
  const missed = session.getMissedQuestions(clientId, lastSeqNum);

  console.log(
    `[Reconcile] clientId=${clientId} lastSeq=${lastSeqNum} → returning ${missed.length} missed question(s)`
  );

  return res.json({
    clientId,
    lastSeq: lastSeqNum,
    missed,
    count: missed.length,
  });
});

//POST /question

app.post('/question', (req, res) => {
  const { text, options, answer, latex } = req.body;
  if (!text) return res.status(400).json({ error: 'text is required' });

  const question = session.addQuestion({ text, options, answer, latex });
  io.emit('question', question);
  return res.json({ success: true, question });
});

//GET /stats — server-side observability
 
app.get('/stats', (_req, res) => {
  return res.json(session.getStats());
});



io.on('connection', (socket) => {
  // Clients must supply a clientId as a handshake query parameter:
  // const socket = io('http://localhost:3001', { query: { clientId: 'alice' } });
  const clientId = socket.handshake.query.clientId;

  if (!clientId) {
    console.warn('[Socket] Connection rejected — no clientId provided');
    socket.emit('error', { message: 'clientId query parameter is required' });
    socket.disconnect(true);
    return;
  }

  console.log(`[Socket] Client connected — clientId=${clientId} socketId=${socket.id}`);
  session.registerClient(clientId, socket.id);

  // Now to confirm successful connection to the client
  socket.emit('connected', {
    message: 'Connected to quiz server',
    clientId,
    serverTime: Date.now(),
    totalQuestions: session.getAllQuestions().length,
  });

  // Client emits: socket.emit('ack', { clientId, seq })
  socket.on('ack', ({ clientId: ackClientId, seq }) => {
    const id = ackClientId || clientId;
    session.acknowledgeQuestion(id, seq);
    socket.emit('ack_confirmed', { clientId: id, seq });
  });

  // ── Disconnect ─────────────────────────────────────────────────────────────
  socket.on('disconnect', (reason) => {
    console.log(`[Socket] Client disconnected — clientId=${clientId} reason=${reason}`);
    session.markDisconnected(clientId);
  });
});



const DEMO_QUESTIONS = [
  {
    text: 'What is the capital of Nigeria?',
    options: ['Ibadan', 'Ogun', 'Lagos', 'Abuja'],
    answer: 'Abuja',
  },
  {
    text: 'Solve for x: \\frac{x^2 - 1}{x + 1} = 0',
    options: ['x = 1', 'x = -1', 'x = 0', 'x = 2'],
    answer: 'x = 1',
    latex: true, 
  },
  {
    text: 'Which data structure uses LIFO ordering?',
    options: ['Queue', 'Stack', 'Heap', 'Graph'],
    answer: 'Stack',
  },
  {
    text: 'What is \\int_0^1 x^2 \\, dx?',
    options: ['1/2', '1/3', '1/4', '1'],
    answer: '1/3',
    latex: true,
  },
  {
    text: 'Which protocol does Socket.IO fall back to when WebSocket is unavailable?',
    options: ['HTTP Long-Polling', 'gRPC', 'GraphQL Subscriptions', 'SSE'],
    answer: 'HTTP Long-Polling',
  },
  {
    text: 'Evaluate: \\sum_{n=1}^{\\infty} \\frac{1}{n^2}',
    options: ['\\pi^2/6', '\\pi/4', '1', '\\infty'],
    answer: '\\pi^2/6',
    latex: true,
  },
  {
    text: 'What is the time complexity of binary search?',
    options: ['O(n)', 'O(log n)', 'O(n log n)', 'O(1)'],
    answer: 'O(log n)',
  },
  {
    text: 'Which keyword is used to prevent variable re-declaration in modern JavaScript?',
    options: ['var', 'let', 'const', 'Both let and const'],
    answer: 'Both let and const',
  },
];

let demoIndex = 0;

setInterval(() => {
  const connectedSockets = io.sockets.sockets.size;
  if (connectedSockets === 0) return; 

  const questionData = DEMO_QUESTIONS[demoIndex % DEMO_QUESTIONS.length];
  demoIndex++;

  const question = session.addQuestion(questionData);
  io.emit('question', question);
  console.log(
    `[Broadcaster] Sent question seq=${question.seq} to ${connectedSockets} client(s)`
  );
}, 8000);

srv.listen(PORT, () => {
  console.log(`\n🚀 Quiz server running on http://localhost:${PORT}`);
  console.log(`   REST  → GET  /reconcile?clientId=XXX&lastSeq=N`);
  console.log(`   REST  → POST /question  { text, options, answer }`);
  console.log(`   REST  → GET  /stats`);
  console.log(`   WS    → connect with ?clientId=<your-id>\n`);
});
