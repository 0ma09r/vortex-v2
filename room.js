import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getDatabase, ref, set, update, onValue, push, runTransaction } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { CONFIG } from "./config.js";

const app = initializeApp(CONFIG.firebase);
export const db = getDatabase(app);

export const roomRef = (roomId, path = "") => ref(db, `rooms/${roomId}${path ? "/" + path : ""}`);

export async function initRoom(roomId, bracketSize = 8) {
  const teams = {};
  for (let i = 1; i <= bracketSize; i++) {
    teams[i] = { id: i, name: `فريق ${i}`, score: 0, frozen: false, eliminated: false };
  }
  await set(roomRef(roomId), {
    meta: { bracketSize, round: 1, status: "lobby" },
    settings: CONFIG.defaultSettings,
    teams,
    players: {},
    banned: {},
    buzz: { locked: false, winnerId: null, teamId: null, at: 0 },
    joker: { type: "boost", value: 100, label: "جوكر +100" },
    question: { visible: false, index: 0, hintShown: false, usedIds: [] }
  });
}

export async function trackVisit(roomId, role) {
  const today = new Date().toISOString().slice(0, 10);
  await runTransaction(ref(db, "analytics/totals/visits"), (n) => (n || 0) + 1);
  await runTransaction(ref(db, `analytics/daily/${today}/${role}`), (n) => (n || 0) + 1);
  await push(ref(db, "analytics/logs"), { roomId, role, ts: Date.now() });
}

export async function joinPlayer(roomId, name) {
  const clean = name.trim().slice(0, 24);
  if (!clean) return null;
  const pRef = push(roomRef(roomId, "players"));
  await set(pRef, { id: pRef.key, name: clean, teamId: null, score: 0, joinedAt: Date.now() });
  return pRef.key;
}

export async function assignTeam(roomId, playerId, teamId) {
  await update(roomRef(roomId, `players/${playerId}`), { teamId });
}

export async function randomizeTeams(roomId, playersObj, bracketSize, maxTeamSize = 5) {
  const ids = Object.keys(playersObj || {});
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const counts = Array(bracketSize + 1).fill(0);
  const updates = {};
  ids.forEach((id, idx) => {
    let teamId = (idx % bracketSize) + 1;
    if (counts[teamId] >= maxTeamSize) {
      teamId = counts.findIndex((c, k) => k > 0 && c < maxTeamSize);
    }
    if (teamId > 0) {
      counts[teamId]++;
      updates[`players/${id}/teamId`] = teamId;
    }
  });
  await update(roomRef(roomId), updates);
}

export async function kickPlayer(roomId, playerId, name = "") {
  const updates = {};
  updates[`players/${playerId}`] = null;
  if (name) updates[`banned/${playerId}`] = { name, at: Date.now() };
  await update(roomRef(roomId), updates);
}

export const watchRoom = (roomId, cb) => onValue(roomRef(roomId), (s) => cb(s.val()));
