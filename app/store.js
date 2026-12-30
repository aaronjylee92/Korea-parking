// Notes and the parked spot, kept only on this phone. `storage` is localStorage or a stand-in.
import { distance } from "./logic.js";

export const KINDS = { ok: "Parked fine here", fined: "Got fined here" };
export const NOTE_RADIUS = 30; // metres
export const MAX_TEXT = 200;

const validPoint = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const validNote = (n) => n && validPoint(n.at) && Object.hasOwn(KINDS, n.kind) && Number.isFinite(n.time) && typeof n.text === "string";

function read(storage, key) {
  try { return JSON.parse(storage.getItem(key)); } catch { return null; }
}
// Returns false when the phone refuses to save, so the screen can say so.
function write(storage, key, value) {
  try { storage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export function getNotes(storage) {
  const notes = read(storage, "notes");
  return Array.isArray(notes) ? notes.filter(validNote) : [];
}
export function addNote(storage, { at, kind, text = "" }, time = Date.now()) {
  const notes = getNotes(storage);
  const id = Math.max(0, ...notes.map((n) => n.id || 0)) + 1;
  return write(storage, "notes", [...notes, { id, at, kind, text: text.trim().slice(0, MAX_TEXT), time }]);
}
export function deleteNote(storage, id) {
  return write(storage, "notes", getNotes(storage).filter((n) => n.id !== id));
}
export function exportNotes(storage) {
  return JSON.stringify({ app: "gwangju-parking", version: 1, notes: getNotes(storage) }, null, 1);
}
/** Adds notes from a backup, skipping ones already here. Returns how many were added, or null if it isn't a backup, or false if saving failed. */
export function importNotes(storage, text) {
  let backup;
  try { backup = JSON.parse(text); } catch { return null; }
  if (backup?.app !== "gwangju-parking" || !Array.isArray(backup.notes)) return null;
  const notes = getNotes(storage);
  const key = (n) => JSON.stringify([n.at, n.kind, n.text, n.time]);
  const known = new Set(notes.map(key));
  let id = Math.max(0, ...notes.map((n) => n.id || 0));
  let added = 0;
  for (const { at, kind, text: words, time } of backup.notes.filter(validNote)) {
    const note = { id: id + 1, at, kind, text: words.slice(0, MAX_TEXT), time };
    if (known.has(key(note))) continue;
    known.add(key(note));
    notes.push(note);
    id++;
    added++;
  }
  return !added || write(storage, "notes", notes) ? added : false;
}
export function notesNear(point, notes) {
  return notes
    .map((n) => ({ ...n, metres: distance(point, n.at) }))
    .filter((n) => n.metres <= NOTE_RADIUS)
    .sort((a, b) => b.time - a.time);
}

export function getParked(storage) {
  const p = read(storage, "parked");
  return p && validPoint(p.at) && Number.isFinite(p.time) ? p : null;
}
export function setParked(storage, at, time = Date.now()) {
  return write(storage, "parked", { at, time });
}
export function clearParked(storage) {
  try { storage.removeItem("parked"); return true; } catch { return false; }
}

export function elapsed(ms) {
  const minutes = Math.max(0, Math.floor(ms / 60000));
  if (minutes < 1) return "just now";
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const parts = [days && `${days} d`, hours && `${hours} h`, !days && minutes % 60 && `${minutes % 60} min`];
  return `${parts.filter(Boolean).join(" ")} ago`;
}
