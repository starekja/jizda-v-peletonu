// Data pro evaluaci: každý pokus se ukládá do localStorage (jen v tomto prohlížeči).
// Když localStorage nejde (soukromé okno, plný disk), data se drží aspoň v paměti.

const KEY = 'signaly.v1';
let mem = null;

function load() {
  if (mem) return mem;
  try {
    mem = JSON.parse(localStorage.getItem(KEY)) || null;
  } catch { mem = null; }
  if (!mem || !Array.isArray(mem.attempts)) mem = { sessions: {}, attempts: [] };
  return mem;
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(mem)); return true; }
  catch (e) { console.warn('localStorage nejde zapsat', e); return false; }
}

export const storage = {
  newSession(meta) {
    const db = load();
    const id = `s${Date.now().toString(36)}`;
    db.sessions[id] = { id, startedAt: new Date().toISOString(), selfPre: null, selfMid: null, selfPost: null, ...meta };
    save();
    return id;
  },
  updateSession(id, patch) {
    const db = load();
    if (!db.sessions[id]) return;
    Object.assign(db.sessions[id], patch);
    save();
  },
  logAttempt(a) {
    const db = load();
    db.attempts.push({ timestamp: new Date().toISOString(), ...a });
    return save();
  },
  attempts(sessionId) {
    const db = load();
    return sessionId ? db.attempts.filter((a) => a.sessionId === sessionId) : db.attempts;
  },
  count() { return load().attempts.length; },
  clear() { mem = { sessions: {}, attempts: [] }; save(); },

  toCSV() {
    const db = load();
    const cols = [
      'session_id', 'session_start', 'mode', 'time_limit_ms', 'self_pre', 'self_mid', 'self_post',
      'phase', 'run', 'trial', 'attempt', 'timestamp', 'situation_id', 'situation',
      'expected', 'recognized', 'correct', 'in_time', 'confidence', 'reaction_ms', 'input', 'level', 'limit_ms', 'side', 'hand',
    ];
    const esc = (v) => {
      if (v == null) return '';
      const s = String(v);
      return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = db.attempts.map((a) => {
      const s = db.sessions[a.sessionId] || {};
      return [
        a.sessionId, s.startedAt, s.mode, s.timeLimitMs, s.selfPre, s.selfMid, s.selfPost,
        a.phase, a.run, a.trial, a.attempt, a.timestamp, a.situationId, a.situation,
        a.expected, a.recognized ?? 'none', a.correct ? 1 : 0, a.inTime == null ? '' : a.inTime ? 1 : 0,
        a.confidence == null ? '' : a.confidence, a.reactionMs == null ? '' : Math.round(a.reactionMs), a.input,
        a.level ?? '', a.limitMs ?? '', a.side ?? '', a.hand ?? '',
      ].map(esc).join(';');
    });
    // BOM + středník: Excel v češtině to otevře správně.
    return '﻿' + [cols.join(';'), ...rows].join('\r\n');
  },

  downloadCSV() {
    const blob = new Blob([this.toCSV()], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `signaly-pokusy-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  },
};
