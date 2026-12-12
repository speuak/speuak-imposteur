"use strict";
const express = require("express");
const http = require("http");
const path = require("path");
const crypto = require("crypto");
const { Server } = require("socket.io");
const { WORDS, DRAW, QUESTIONS, CONCEPTS, QUIZ, BAC_CATEGORIES, BAC_LETTERS } = require("./data");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.get("/", (req, res) => res.sendFile(path.join(__dirname, "index.html")));
app.get("/health", (req, res) => res.json({ ok: true, version: "1.2.0", rooms: rooms.size }));
app.get("/jeu/imposteur", (req, res) => res.sendFile(path.join(__dirname, "index.html")));

const COLORS = ["#f87171","#fb923c","#fbbf24","#a3e635","#34d399","#2dd4bf","#38bdf8","#818cf8","#c084fc","#f472b6","#e879f9","#94a3b8"];
const rooms = new Map();
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const ROOM_TTL_MS = 6 * 60 * 60 * 1000;

function makeCode() {
  let code;
  do { code = Array.from({length:5}, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join(""); }
  while (rooms.has(code));
  return code;
}
function shuffle(a){a=a.slice();for(let i=a.length-1;i>0;i--){const j=crypto.randomInt(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;}
function pick(a){return a[crypto.randomInt(a.length)];}
function cleanName(n){return String(n||"").trim().slice(0,20) || "Joueur";}
function cleanText(t,max){return String(t||"").trim().slice(0,max||60);}

function newRoom(hostName){
  const code = makeCode();
  const room = { code, hostId:null, players:new Map(), phase:"lobby", mode:null, twoImp:false,
    round:0, secret:null, usedWords:new Set(), usedQ:new Set(), usedQuiz:new Set(), timer:null, chat:[], voice:new Set(), difficulty:1, lastActivity:Date.now() };
  rooms.set(code, room);
  const host = addPlayer(room, hostName);
  room.hostId = host.id;
  return { room, player: host };
}
function addPlayer(room, name){
  const id = crypto.randomUUID();
  const player = { id, name: cleanName(name), color: COLORS[room.players.size % COLORS.length],
    score:0, connected:false, socketId:null };
  room.players.set(id, player);
  return player;
}
function touch(room){ room.lastActivity = Date.now(); }

// État personnalisé : ne contient JAMAIS le mot secret ni l'identité des imposteurs
// pour un joueur qui ne doit pas les connaître.
function stateFor(room, player){
  const s = room.secret;
  const st = {
    code: room.code, phase: room.phase, mode: room.mode, twoImp: room.twoImp, round: room.round,
    hostId: room.hostId, me: player.id, difficulty: room.difficulty, chat: room.chat.slice(-60),
    voicePeers: [...room.voice],
    players: [...room.players.values()].map(p => ({id:p.id,name:p.name,color:p.color,score:p.score,connected:p.connected})),
  };
  if (s && room.phase !== "lobby") {
    if (room.mode === "quizz") {
      st.quiz = { index:s.qIndex, total:s.qTotal, category:s.current[0], question:s.current[1],
        choices:s.current[2], endsAt:s.endsAt, answeredCount:s.qAnswers.size,
        myAnswer: s.qAnswers.has(player.id) ? s.qAnswers.get(player.id).choice : null,
        correct: room.phase === "quizReveal" ? s.current[3] : null,
        results: room.phase === "quizReveal" ? s.qResults : null,
        deltas: room.phase === "quizReveal" ? s.deltas : null,
        isFinal: s.qIndex + 1 >= s.qTotal };
      return st;
    }
    if (room.mode === "petitbac") {
      st.bac = { roundIndex:s.bacIndex, total:s.bacTotal, letter:s.letter,
        categories:BAC_CATEGORIES, endsAt:s.endsAt, submittedCount:s.bacAnswers.size,
        mySubmitted: s.bacAnswers.has(player.id),
        myAnswers: s.bacAnswers.get(player.id) || null,
        results: room.phase === "bacReveal" ? s.bacResults : null,
        deltas: room.phase === "bacReveal" ? s.deltas : null,
        isFinal: s.bacIndex + 1 >= s.bacTotal };
      return st;
    }
    if (room.mode === "telephone") {
      const mine = telAssignment(room, player.id);
      st.tel = { step:s.telStep, totalSteps:s.telTotal, kind:s.telKind,
        submittedCount:[...s.telSubmissions.values()].filter(x=>s.telKind==="text"||x.done).length,
        mySubmitted: s.telKind === "text" ? s.telSubmissions.has(player.id) : !!(s.telSubmissions.get(player.id)||{}).done,
        promptText: mine && mine.prompt && mine.prompt.type === "text" ? mine.prompt.text : null,
        promptStrokes: mine && mine.prompt && mine.prompt.type === "draw" ? mine.prompt.strokes : null,
        promptFrom: mine && mine.prompt ? mine.prompt.name : null,
        endsAt:s.endsAt,
        chains: room.phase === "telReveal" ? s.chains.map(ch => ({ ownerName: ch.ownerName,
          steps: ch.steps.map(e => e ? { type:e.type, text:e.text||null, strokes:e.strokes||null, name:e.name } : null) })) : null };
      return st;
    }
    const isImp = s.impostors.includes(player.id);
    st.category = s.category || null;
    st.isImpostor = room.mode === "menteur" ? undefined : isImp; // menteur : il ne sait pas !
    if (room.mode !== "menteur" && !isImp) st.word = s.word;
    if (room.mode === "menteur") st.question = isImp ? s.pair[1] : s.pair[0];
    st.clues = s.clues;                       // [{playerId,name,text}]
    st.turnId = s.order && s.turn < s.order.length ? s.order[s.turn] : null;
    st.turnIndex = s.turn; st.turnTotal = s.order ? s.order.length : 0;
    st.myAnswered = s.answers.has(player.id);
    st.answeredCount = s.answers.size; st.playerCount = room.players.size;
    st.votedCount = s.votes.size;
    st.myVote = s.votes.get(player.id) || null;
    st.strokes = s.strokes;
    if (room.phase === "vote" || room.phase === "guess" || room.phase === "reveal") {
      if (room.mode === "menteur") st.answers = s.shuffledAnswers; // [{playerId,name,text}]
    }
    if (room.phase === "guess") {
      st.caught = s.caught; st.guessBy = s.guessBy;
      if (isImp) st.canGuess = s.guessBy.includes(player.id) && !s.guesses.has(player.id);
    }
    if (room.phase === "reveal") st.result = s.result; // tout est dévoilé
  }
  return st;
}
function broadcast(room){
  touch(room);
  for (const p of room.players.values()) {
    if (p.connected && p.socketId) io.to(p.socketId).emit("state", stateFor(room, p));
  }
}

function startRound(room, mode, twoImp, difficulty){
  room.difficulty = [1,2,3].includes(difficulty) ? difficulty : 1;
  const ids = [...room.players.keys()];
  const nImp = (twoImp && ids.length >= 8) ? 2 : 1;
  const impostors = shuffle(ids).slice(0, nImp);
  const secret = { impostors, clues:[], answers:new Map(), votes:new Map(), strokes:[],
    order:[], turn:0, turnStrokeStart:0, guesses:new Map(), caught:[], guessBy:[], result:null, shuffledAnswers:[] };
  if (mode === "mot" || mode === "dessin") {
    const bank = mode === "mot" ? WORDS : DRAW;
    let pool = [];
    for (const [cat, list] of Object.entries(bank))
      for (const w of list.split("|")) if (!room.usedWords.has(mode+":"+w)) pool.push([cat,w]);
    if (mode === "mot" && room.difficulty >= 2)
      for (const w of CONCEPTS.split("|")) if (!room.usedWords.has(mode+":"+w)) pool.push(["Concepts",w]);
    if (mode === "mot" && room.difficulty === 2) pool = pool.filter(([c]) => c === "Concepts" || crypto.randomInt(2));
    if (!pool.length) { room.usedWords.clear(); return startRound(room, mode, twoImp, difficulty); }
    const [cat, word] = pick(pool);
    room.usedWords.add(mode+":"+word);
    secret.category = cat; secret.word = word;
    secret.order = mode === "mot" ? shuffle(ids) : shuffle(ids).concat(shuffle(ids)); // dessin : 2 tours
    room.phase = mode === "mot" ? "clue" : "draw";
  } else {
    let idxs = QUESTIONS.map((_,i)=>i).filter(i=>!room.usedQ.has(i));
    if (!idxs.length) { room.usedQ.clear(); idxs = QUESTIONS.map((_,i)=>i); }
    const qi = pick(idxs); room.usedQ.add(qi);
    secret.pair = QUESTIONS[qi]; secret.category = null; secret.word = null;
    room.phase = "answer";
  }
  room.mode = mode; room.twoImp = !!twoImp; room.secret = secret; room.round++;
}


/* ===== Nouveaux jeux : Quizz, Téléphone arabe dessiné, Petit bac ===== */
function clearRoomTimer(room){ if (room.timer) { clearTimeout(room.timer); room.timer = null; } }
function schedule(room, ms, fn){
  clearRoomTimer(room);
  room.timer = setTimeout(() => { room.timer = null; if (rooms.has(room.code)) fn(); }, ms);
  if (room.timer.unref) room.timer.unref();
}
const QUIZ_TIME_MS = 20000, BAC_TIME_MS = 90000, TEL_TIME_MS = 120000;

function startQuiz(room, count){
  const total = [5,10,15].includes(count) ? count : 10;
  let pool = QUIZ.map((_,i)=>i).filter(i=>!room.usedQuiz.has(i));
  if (pool.length < total) { room.usedQuiz.clear(); pool = QUIZ.map((_,i)=>i); }
  const picked = shuffle(pool).slice(0, total);
  picked.forEach(i=>room.usedQuiz.add(i));
  room.mode = "quizz"; room.round++;
  room.secret = { impostors:[], questions:picked, qIndex:0, qTotal:total,
    qAnswers:new Map(), qResults:null, deltas:{}, current:null, endsAt:0, startedAt:0 };
  nextQuizQuestion(room);
}
function nextQuizQuestion(room){
  const s = room.secret;
  s.current = QUIZ[s.questions[s.qIndex]];
  s.qAnswers = new Map(); s.qResults = null; s.deltas = {};
  s.startedAt = Date.now(); s.endsAt = s.startedAt + QUIZ_TIME_MS;
  room.phase = "quizQuestion";
  schedule(room, QUIZ_TIME_MS + 300, () => { if (room.phase === "quizQuestion") closeQuizQuestion(room); });
}
function closeQuizQuestion(room){
  const s = room.secret; if (!s || room.phase !== "quizQuestion") return;
  clearRoomTimer(room);
  const correct = s.current[3];
  s.deltas = {}; s.qResults = [];
  for (const p of room.players.values()) {
    const a = s.qAnswers.get(p.id);
    let pts = 0;
    if (a && a.choice === correct) {
      const frac = Math.max(0, Math.min(1, 1 - (a.at - s.startedAt) / QUIZ_TIME_MS));
      pts = 100 + Math.round(100 * frac);
    }
    s.deltas[p.id] = pts; p.score += pts;
    s.qResults.push({ playerId:p.id, name:p.name, choice:a ? a.choice : null, pts });
  }
  room.phase = "quizReveal";
  broadcast(room);
}

function startBac(room, rounds){
  const total = [3,5].includes(rounds) ? rounds : 3;
  room.mode = "petitbac"; room.round++;
  room.secret = { impostors:[], bacIndex:0, bacTotal:total, usedLetters:new Set(),
    bacAnswers:new Map(), bacResults:null, deltas:{}, letter:null, endsAt:0 };
  nextBacRound(room);
}
function nextBacRound(room){
  const s = room.secret;
  let pool = BAC_LETTERS.split("").filter(l=>!s.usedLetters.has(l));
  if (!pool.length) { s.usedLetters.clear(); pool = BAC_LETTERS.split(""); }
  s.letter = pick(pool); s.usedLetters.add(s.letter);
  s.bacAnswers = new Map(); s.bacResults = null; s.deltas = {};
  s.endsAt = Date.now() + BAC_TIME_MS;
  room.phase = "bacWrite";
  schedule(room, BAC_TIME_MS + 300, () => { if (room.phase === "bacWrite") closeBacRound(room); });
}
function closeBacRound(room){
  const s = room.secret; if (!s || room.phase !== "bacWrite") return;
  clearRoomTimer(room);
  const letter = normalize(s.letter);
  // Comptage des doublons par catégorie (réponses valides uniquement)
  const counts = BAC_CATEGORIES.map(() => new Map());
  for (const p of room.players.values()) {
    const ans = s.bacAnswers.get(p.id) || [];
    BAC_CATEGORIES.forEach((cat, ci) => {
      const v = normalize(ans[ci] || "");
      if (v.length >= 2 && v.startsWith(letter)) counts[ci].set(v, (counts[ci].get(v)||0) + 1);
    });
  }
  s.deltas = {}; s.bacResults = [];
  for (const p of room.players.values()) {
    const ans = s.bacAnswers.get(p.id) || [];
    let total = 0;
    const cells = BAC_CATEGORIES.map((cat, ci) => {
      const raw = cleanText(ans[ci] || "", 40);
      const v = normalize(raw);
      let pts = 0, status = "vide";
      if (v.length >= 2 && v.startsWith(letter)) {
        if (counts[ci].get(v) > 1) { pts = 5; status = "doublon"; }
        else { pts = 10; status = "unique"; }
      } else if (raw) status = "invalide";
      total += pts;
      return { category:cat, text:raw, pts, status };
    });
    s.deltas[p.id] = total; p.score += total;
    s.bacResults.push({ playerId:p.id, name:p.name, cells, total });
  }
  room.phase = "bacReveal";
  broadcast(room);
}

function startTelephone(room){
  const ids = shuffle([...room.players.keys()]);
  room.mode = "telephone"; room.round++;
  room.secret = { impostors:[], order:ids, telStep:0, telTotal:ids.length,
    telKind:"text", telSubmissions:new Map(), endsAt:0,
    chains: ids.map(id => ({ ownerId:id, ownerName:room.players.get(id).name, steps:[] })) };
  beginTelStep(room);
}
function telKindFor(step){ return step % 2 === 0 ? "text" : "draw"; }
// Qui contribue à quelle chaîne à l'étape courante, et avec quel prompt ?
function telAssignment(room, playerId){
  const s = room.secret; if (!s || room.mode !== "telephone") return null;
  const n = s.order.length, k = s.telStep;
  const pos = s.order.indexOf(playerId); if (pos < 0) return null;
  const chainIdx = ((pos - k) % n + n) % n;
  const chain = s.chains[chainIdx];
  return { chainIdx, prompt: k === 0 ? null : chain.steps[k-1] };
}
function beginTelStep(room){
  const s = room.secret;
  s.telKind = telKindFor(s.telStep);
  s.telSubmissions = new Map();
  s.endsAt = Date.now() + TEL_TIME_MS;
  room.phase = s.telKind === "text" ? "telWrite" : "telDraw";
  schedule(room, TEL_TIME_MS + 300, () => {
    if (room.phase === "telWrite" || room.phase === "telDraw") closeTelStep(room);
  });
}
function closeTelStep(room){
  const s = room.secret;
  if (!s || (room.phase !== "telWrite" && room.phase !== "telDraw")) return;
  clearRoomTimer(room);
  const k = s.telStep;
  for (const p of room.players.values()) {
    const a = telAssignment(room, p.id); if (!a) continue;
    const sub = s.telSubmissions.get(p.id);
    s.chains[a.chainIdx].steps[k] = sub || (s.telKind === "text"
      ? { type:"text", text:"(rien… le temps a filé !)", name:p.name }
      : { type:"draw", strokes:[], name:p.name });
  }
  s.telStep++;
  if (s.telStep >= s.telTotal) { room.phase = "telReveal"; }
  else beginTelStep(room);
  broadcast(room);
}
function cancelToLobby(room, why){
  clearRoomTimer(room);
  room.phase = "lobby"; room.secret = null;
  const m = { playerId:null, name:"🎭", color:"#d8a93f", text:why, at:Date.now() };
  room.chat.push(m); io.to(room.code).emit("chat", m);
}

function tallyAndScore(room){
  const s = room.secret;
  const tally = {};
  for (const target of s.votes.values()) tally[target] = (tally[target]||0)+1;
  const max = Math.max(0, ...Object.values(tally));
  const top = Object.keys(tally).filter(id => tally[id] === max && max > 0);
  s.caught = s.impostors.filter(id => top.includes(id));
  const deltas = {};
  for (const p of room.players.values()) deltas[p.id] = 0;
  for (const [voter, target] of s.votes.entries())
    if (!s.impostors.includes(voter) && s.impostors.includes(target)) deltas[voter] += 1;
  for (const imp of s.impostors) if (!s.caught.includes(imp)) deltas[imp] += 2; // survie
  s.deltas = deltas; s.tally = tally;
  // Bonus devinette : seulement mot/dessin, imposteur démasqué
  if (room.mode !== "menteur" && s.caught.length) {
    s.guessBy = s.caught.slice();
    room.phase = "guess";
  } else finishReveal(room);
}
function finishReveal(room){
  const s = room.secret;
  for (const imp of s.caught) {
    const g = s.guesses.get(imp);
    if (g && normalize(g) === normalize(s.word)) s.deltas[imp] += 2;
  }
  for (const p of room.players.values()) p.score += s.deltas[p.id] || 0;
  s.result = {
    word: s.word, category: s.category,
    pair: room.mode === "menteur" ? s.pair : null,
    impostors: s.impostors, caught: s.caught, tally: s.tally, deltas: s.deltas,
    guesses: Object.fromEntries(s.guesses),
    answers: room.mode === "menteur" ? s.shuffledAnswers : null,
  };
  room.phase = "reveal";
}
function normalize(t){return String(t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9 ]/g,"").trim();}


// Départ propre d'un joueur : retrait de la partie, transfert d'hôte,
// ajustement de la manche en cours pour ne pas bloquer les autres.
function removePlayer(room, player){
  if (!room.players.has(player.id)) return;
  const wasHost = room.hostId === player.id;
  if (room.voice.delete(player.id))
    io.to(room.code).emit("voice-peer-left", { playerId: player.id });
  room.players.delete(player.id);
  const msg = { playerId:null, name:"🎭", color:"#d8a93f",
    text: player.name + " a quitté la partie.", at: Date.now() };
  room.chat.push(msg); io.to(room.code).emit("chat", msg);
  if (!room.players.size) { clearRoomTimer(room); rooms.delete(room.code); return; }
  if (wasHost) {
    const rest = [...room.players.values()];
    room.hostId = (rest.find(p => p.connected) || rest[0]).id;
  }
  const sec = room.secret;
  if (sec && room.phase !== "lobby" && room.mode === "telephone" && room.phase !== "telReveal") {
    cancelToLobby(room, "Téléphone arabe annulé (un joueur est parti). L'hôte peut relancer un jeu.");
  } else if (sec && room.phase !== "lobby" && room.mode === "quizz") {
    sec.qAnswers.delete(player.id);
    if (room.players.size < 2 && room.phase === "quizQuestion") cancelToLobby(room, "Quizz annulé (plus assez de joueurs).");
    else if (room.phase === "quizQuestion" && sec.qAnswers.size >= room.players.size) closeQuizQuestion(room);
  } else if (sec && room.phase !== "lobby" && room.mode === "petitbac") {
    sec.bacAnswers.delete(player.id);
    if (room.players.size < 2 && room.phase === "bacWrite") cancelToLobby(room, "Petit bac annulé (plus assez de joueurs).");
    else if (room.phase === "bacWrite" && sec.bacAnswers.size >= room.players.size) closeBacRound(room);
  } else if (sec && room.phase !== "lobby") {
    if (sec.impostors.includes(player.id) && room.phase !== "reveal") {
      // L'imposteur part en pleine manche : on annule la manche, retour au salon.
      room.phase = "lobby"; room.secret = null;
      const m2 = { playerId:null, name:"🎭", color:"#d8a93f",
        text:"Manche annulée (un joueur est parti). L'hôte peut en relancer une.", at: Date.now() };
      room.chat.push(m2); io.to(room.code).emit("chat", m2);
    } else {
      sec.answers.delete(player.id); sec.votes.delete(player.id); sec.guesses.delete(player.id);
      if (sec.order && sec.order.length) {
        let removedBefore = 0;
        sec.order = sec.order.filter((id, i) => {
          if (id !== player.id) return true;
          if (i < sec.turn) removedBefore++;
          return false;
        });
        sec.turn -= removedBefore;
        if (room.phase === "draw") sec.turnStrokeStart = sec.strokes.length;
        if ((room.phase === "clue" || room.phase === "draw") && sec.turn >= sec.order.length)
          room.phase = "vote";
      }
      if (room.phase === "answer" && sec.answers.size >= room.players.size) {
        sec.shuffledAnswers = shuffle([...sec.answers.entries()].map(([id,text]) =>
          ({ playerId:id, name: room.players.get(id).name, text })));
        room.phase = "vote";
      } else if (room.phase === "vote" && sec.votes.size >= room.players.size && sec.votes.size > 0) {
        tallyAndScore(room);
      } else if (room.phase === "guess" && sec.guesses.size >= sec.guessBy.filter(id=>room.players.has(id)).length) {
        finishReveal(room);
      }
    }
  }
  broadcast(room);
}

io.on("connection", (socket) => {
  let room = null, player = null;
  const fail = (cb, msg) => cb && cb({ error: msg });

  function attach(r, p){
    room = r; player = p;
    p.connected = true; p.socketId = socket.id;
    socket.join(r.code);
    broadcast(r);
  }

  socket.on("create", ({name} = {}, cb) => {
    const made = newRoom(name);
    attach(made.room, made.player);
    cb && cb({ code: made.room.code, playerId: made.player.id });
  });

  socket.on("join", ({code, name, playerId} = {}, cb) => {
    const r = rooms.get(String(code||"").trim().toUpperCase());
    if (!r) return cb && cb({ error:"Cette partie n'existe plus (expirée ou serveur redémarré).", code:"ROOM_GONE" });
    let p = playerId ? r.players.get(playerId) : null;   // reconnexion
    if (!p && playerId && r.phase !== "lobby")
      return cb && cb({ error:"Ta place dans cette partie n'existe plus.", code:"ROOM_GONE" });
    if (!p) {
      if (r.phase !== "lobby") return fail(cb, "La manche a déjà commencé, attends la suivante.");
      if (r.players.size >= 12) return fail(cb, "Partie complète (12 joueurs max).");
      p = addPlayer(r, name);
    }
    attach(r, p);
    cb && cb({ code: r.code, playerId: p.id });
  });

  socket.on("start", ({mode, twoImp, difficulty, quizCount, bacRounds} = {}, cb) => {
    if (!room || player.id !== room.hostId) return fail(cb, "Seul l'hôte peut lancer la manche.");
    if (!["mot","dessin","menteur","quizz","telephone","petitbac"].includes(mode)) return fail(cb, "Mode inconnu.");
    const min = (mode === "quizz" || mode === "petitbac") ? 2 : 3;
    if (room.players.size < min) return fail(cb, "Il faut au moins " + min + " joueurs pour ce jeu.");
    clearRoomTimer(room);
    if (mode === "quizz") startQuiz(room, quizCount);
    else if (mode === "petitbac") startBac(room, bacRounds);
    else if (mode === "telephone") startTelephone(room);
    else startRound(room, mode, twoImp, difficulty);
    broadcast(room); cb && cb({ ok:true });
  });

  socket.on("quizAnswer", ({choice} = {}, cb) => {
    const s = room && room.secret;
    if (!s || room.phase !== "quizQuestion") return fail(cb, "Pas le moment.");
    const c = Number(choice);
    if (!Number.isInteger(c) || c < 0 || c > 3) return fail(cb, "Choix invalide.");
    if (!s.qAnswers.has(player.id)) s.qAnswers.set(player.id, { choice:c, at:Date.now() });
    if (s.qAnswers.size >= room.players.size) closeQuizQuestion(room);
    else broadcast(room);
    cb && cb({ ok:true });
  });

  socket.on("bacSubmit", ({answers} = {}, cb) => {
    const s = room && room.secret;
    if (!s || room.phase !== "bacWrite") return fail(cb, "Pas le moment.");
    const arr = Array.isArray(answers) ? answers : [];
    s.bacAnswers.set(player.id, BAC_CATEGORIES.map((_,i) => cleanText(arr[i] || "", 40)));
    if (s.bacAnswers.size >= room.players.size) closeBacRound(room);
    else broadcast(room);
    cb && cb({ ok:true });
  });

  socket.on("telText", ({text} = {}, cb) => {
    const s = room && room.secret;
    if (!s || room.phase !== "telWrite") return fail(cb, "Pas le moment.");
    const t = cleanText(text, 140); if (!t) return fail(cb, "Phrase vide.");
    s.telSubmissions.set(player.id, { type:"text", text:t, name:player.name });
    if (s.telSubmissions.size >= room.players.size) closeTelStep(room);
    else broadcast(room);
    cb && cb({ ok:true });
  });
  socket.on("telDrawDone", (data, cb) => { if (typeof data === "function") cb = data;
    const s = room && room.secret;
    if (!s || room.phase !== "telDraw") return fail(cb, "Pas le moment.");
    const cur = s.telSubmissions.get(player.id);
    if (!cur) s.telSubmissions.set(player.id, { type:"draw", strokes:[], name:player.name, done:true });
    else cur.done = true;
    const doneCount = [...s.telSubmissions.values()].filter(x=>x.done).length;
    if (doneCount >= room.players.size) closeTelStep(room);
    else broadcast(room);
    cb && cb({ ok:true });
  });
  socket.on("telErase", (data, cb) => { if (typeof data === "function") cb = data;
    const s = room && room.secret;
    if (!s || room.phase !== "telDraw") return fail(cb, "Pas le moment.");
    const cur = s.telSubmissions.get(player.id);
    if (cur && !cur.done) cur.strokes = [];
    cb && cb({ ok:true });
  });

  socket.on("clue", ({text} = {}, cb) => {
    const s = room && room.secret;
    if (!s || room.phase !== "clue") return fail(cb, "Pas le moment.");
    if (s.order[s.turn] !== player.id) return fail(cb, "Ce n'est pas ton tour.");
    const t = cleanText(text, 40); if (!t) return fail(cb, "Indice vide.");
    s.clues.push({ playerId: player.id, name: player.name, text: t });
    s.turn++;
    if (s.turn >= s.order.length) room.phase = "vote";
    broadcast(room); cb && cb({ ok:true });
  });

  socket.on("answer", ({text} = {}, cb) => {
    const s = room && room.secret;
    if (!s || room.phase !== "answer") return fail(cb, "Pas le moment.");
    const t = cleanText(text, 80); if (!t) return fail(cb, "Réponse vide.");
    s.answers.set(player.id, t);
    if (s.answers.size >= room.players.size) {
      s.shuffledAnswers = shuffle([...s.answers.entries()].map(([id,text]) =>
        ({ playerId:id, name: room.players.get(id).name, text })));
      room.phase = "vote";
    }
    broadcast(room); cb && cb({ ok:true });
  });

  // Dessin temps réel : segments diffusés à tous, un trait par tour
  socket.on("segment", (seg) => {
    const s = room && room.secret;
    if (s && room.phase === "telDraw") {
      let cur = s.telSubmissions.get(player.id);
      if (cur && cur.done) return;
      if (!cur) { cur = { type:"draw", strokes:[], name:player.name, done:false };
        s.telSubmissions.set(player.id, cur); }
      if (cur.strokes.length > 4000) return;
      const clamp2 = v => Math.max(0, Math.min(1, Number(v) || 0));
      cur.strokes.push({ x1:clamp2(seg.x1), y1:clamp2(seg.y1), x2:clamp2(seg.x2), y2:clamp2(seg.y2),
        color: player.color, playerId: player.id });
      touch(room); return;
    }
    if (!s || room.phase !== "draw" || s.order[s.turn] !== player.id) return;
    const clamp = v => Math.max(0, Math.min(1, Number(v) || 0));
    const clean = { x1:clamp(seg.x1), y1:clamp(seg.y1), x2:clamp(seg.x2), y2:clamp(seg.y2),
      color: player.color, playerId: player.id };
    s.strokes.push(clean);
    socket.to(room.code).emit("segment", clean);
    touch(room);
  });
  socket.on("endStroke", (data, cb) => { if (typeof data === "function") cb = data;
    const s = room && room.secret;
    if (!s || room.phase !== "draw" || s.order[s.turn] !== player.id) return fail(cb, "Pas ton tour.");
    s.turn++; s.turnStrokeStart = s.strokes.length;
    if (s.turn >= s.order.length) room.phase = "vote";
    broadcast(room); cb && cb({ ok:true });
  });
  // Effacer le trait en cours (avant validation) : on retire les segments
  // du tour courant et on rediffuse l'état, tous les téléphones redessinent.
  socket.on("eraseStroke", (data, cb) => { if (typeof data === "function") cb = data;
    const s = room && room.secret;
    if (!s || room.phase !== "draw" || s.order[s.turn] !== player.id) return fail(cb, "Pas ton tour.");
    s.strokes.length = s.turnStrokeStart || 0;
    broadcast(room); cb && cb({ ok:true });
  });

  socket.on("vote", ({targetId} = {}, cb) => {
    const s = room && room.secret;
    if (!s || room.phase !== "vote") return fail(cb, "Pas le moment de voter.");
    if (!room.players.has(targetId) || targetId === player.id) return fail(cb, "Vote invalide.");
    s.votes.set(player.id, targetId);
    if (s.votes.size >= room.players.size) tallyAndScore(room);
    broadcast(room); cb && cb({ ok:true });
  });

  socket.on("guess", ({text} = {}, cb) => {
    const s = room && room.secret;
    if (!s || room.phase !== "guess" || !s.guessBy.includes(player.id)) return fail(cb, "Pas à toi de deviner.");
    s.guesses.set(player.id, cleanText(text, 60));
    if (s.guesses.size >= s.guessBy.length) finishReveal(room);
    broadcast(room); cb && cb({ ok:true });
  });

  // L'hôte peut débloquer : passer le tour d'un absent / clore votes ou réponses
  socket.on("forceNext", (data, cb) => { if (typeof data === "function") cb = data;
    if (!room || player.id !== room.hostId) return fail(cb, "Seul l'hôte peut débloquer.");
    const s = room.secret; if (!s) return fail(cb, "Aucune manche.");
    if (room.phase === "quizQuestion") closeQuizQuestion(room);
    else if (room.phase === "quizReveal") {
      if (s.qIndex + 1 >= s.qTotal) { room.phase = "lobby"; room.secret = null; }
      else { s.qIndex++; nextQuizQuestion(room); }
    }
    else if (room.phase === "bacWrite") closeBacRound(room);
    else if (room.phase === "bacReveal") {
      if (s.bacIndex + 1 >= s.bacTotal) { room.phase = "lobby"; room.secret = null; }
      else { s.bacIndex++; nextBacRound(room); }
    }
    else if (room.phase === "telWrite" || room.phase === "telDraw") closeTelStep(room);
    else if (room.phase === "clue" || room.phase === "draw") {
      s.turn++; s.turnStrokeStart = s.strokes.length;
      if (s.turn >= s.order.length) room.phase = "vote";
    } else if (room.phase === "answer") {
      s.shuffledAnswers = shuffle([...s.answers.entries()].map(([id,text]) =>
        ({ playerId:id, name: room.players.get(id).name, text })));
      room.phase = "vote";
    } else if (room.phase === "vote") tallyAndScore(room);
    else if (room.phase === "guess") finishReveal(room);
    broadcast(room); cb && cb({ ok:true });
  });

  socket.on("backToLobby", (data, cb) => { if (typeof data === "function") cb = data;
    if (!room || player.id !== room.hostId) return fail(cb, "Seul l'hôte peut relancer.");
    clearRoomTimer(room);
    room.phase = "lobby"; room.secret = null;
    broadcast(room); cb && cb({ ok:true });
  });

  socket.on("chat", ({text} = {}, cb) => {
    if (!room || !player) return fail(cb, "Rejoins d'abord une partie.");
    const t = cleanText(text, 300); if (!t) return fail(cb, "Message vide.");
    const msg = { playerId: player.id, name: player.name, color: player.color, text: t, at: Date.now() };
    room.chat.push(msg); if (room.chat.length > 200) room.chat.splice(0, room.chat.length - 200);
    io.to(room.code).emit("chat", msg); touch(room); cb && cb({ ok:true });
  });

  // Vocal WebRTC (mesh) : le serveur ne fait que relayer la signalisation.
  socket.on("voice-join", (data, cb) => { if (typeof data === "function") cb = data;
    if (!room || !player) return fail(cb, "Rejoins d'abord une partie.");
    const others = [...room.voice].filter(id => id !== player.id);
    room.voice.add(player.id);
    socket.to(room.code).emit("voice-peer-joined", { playerId: player.id, name: player.name });
    broadcast(room); cb && cb({ ok:true, peers: others });
  });
  socket.on("voice-leave", () => {
    if (room && player && room.voice.delete(player.id)) {
      socket.to(room.code).emit("voice-peer-left", { playerId: player.id }); broadcast(room);
    }
  });
  socket.on("rtc-signal", ({to, data} = {}) => {
    if (!room || !player || !room.voice.has(player.id) || !room.voice.has(to)) return;
    const target = room.players.get(to);
    if (target && target.socketId) io.to(target.socketId).emit("rtc-signal", { from: player.id, data });
  });


  // Quitter proprement : depuis la partie (socket attaché) ou depuis
  // l'accueil avec l'ancienne session {code, playerId}.
  socket.on("leave", (data, cb) => { if (typeof data === "function") { cb = data; data = {}; }
    let r = room, p = player;
    if ((!r || !p) && data && data.code) {
      r = rooms.get(String(data.code).trim().toUpperCase());
      p = r && data.playerId ? r.players.get(data.playerId) : null;
    }
    if (r && p) {
      socket.leave(r.code);
      removePlayer(r, p);
      if (room === r) { room = null; player = null; }
    }
    cb && cb({ ok:true });
  });

  socket.on("disconnect", () => {
    if (room && player && player.socketId === socket.id) {
      player.connected = false; player.socketId = null;
      if (room.voice.delete(player.id)) socket.to(room.code).emit("voice-peer-left", { playerId: player.id });
      broadcast(room);
    }
  });
});

// Nettoyage des parties expirées
setInterval(() => {
  const now = Date.now();
  for (const [code, r] of rooms) if (now - r.lastActivity > ROOM_TTL_MS) rooms.delete(code);
}, 10 * 60 * 1000).unref();

const PORT = process.env.PORT || 3000;
if (require.main === module) server.listen(PORT, () => console.log("L'Imposteur écoute sur le port " + PORT));
module.exports = { server, rooms };
