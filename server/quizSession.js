

class QuizSession {
  constructor() {
    this.questions = [];

    this.clients = new Map();

    this.nextSeq = 1;
  }

  // client lifecycle 
  registerClient(clientId, socketId) {
    if (!this.clients.has(clientId)) {
      this.clients.set(clientId, {
        acked: new Set(),
        connected: true,
        socketId,
        connectedAt: Date.now(),
      });
      console.log(`[Session] New client registered: ${clientId}`);
    } else {
      const state = this.clients.get(clientId);
      state.connected = true;
      state.socketId = socketId;
      console.log(`[Session] Client reconnected: ${clientId}`);
    }
    return this.clients.get(clientId);
  }

  markDisconnected(clientId) {
    if (this.clients.has(clientId)) {
      this.clients.get(clientId).connected = false;
      console.log(`[Session] Client disconnected: ${clientId}`);
    }
  }

  // Question dispatch 
  addQuestion(questionData) {
    const seq = this.nextSeq++;
    const question = {
      seq,
      id: `q-${seq}`,
      ...questionData,
      timestamp: Date.now(),
    };
    this.questions.push(question);
    console.log(`[Session] Question added: seq=${seq} — "${question.text}"`);
    return question;
  }

  //ACK handling

  acknowledgeQuestion(clientId, seq) {
    if (!this.clients.has(clientId)) {
      console.warn(`[Session] ACK from unknown client: ${clientId}`);
      return false;
    }
    this.clients.get(clientId).acked.add(seq);
    console.log(`[Session] ACK received — client=${clientId}, seq=${seq}`);
    return true;
  }

  //Reconciliation

  getMissedQuestions(clientId, lastSeq) {
    const clientState = this.clients.get(clientId);
    const acked = clientState ? clientState.acked : new Set();

    return this.questions.filter(
      (q) => q.seq > lastSeq && !acked.has(q.seq)
    );
  }

  // Inspection helpers 
  getClientState(clientId) {
    return this.clients.get(clientId) || null;
  }

  getAllQuestions() {
    return this.questions;
  }

  getStats() {
    const stats = {};
    for (const [clientId, state] of this.clients.entries()) {
      stats[clientId] = {
        connected: state.connected,
        ackedCount: state.acked.size,
        ackedSeqs: [...state.acked].sort((a, b) => a - b),
        pendingCount: this.questions.length - state.acked.size,
      };
    }
    return { totalQuestions: this.questions.length, clients: stats };
  }
}

module.exports = new QuizSession(); 
