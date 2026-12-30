import assert from "node:assert/strict";
import test from "node:test";
import { addNote, clearParked, deleteNote, elapsed, exportNotes, getMarks, getNotes, getParked, importNotes, markOf, MAX_TEXT, notesNear, setMark, setParked } from "../app/store.js";

const memory = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};
const at = [35.15, 126.88];

test("notes save, read back, and delete only the chosen one", () => {
  const s = memory();
  assert.ok(addNote(s, { at, kind: "ok", text: "  side street  " }, 1));
  assert.ok(addNote(s, { at, kind: "fined" }, 2));
  assert.deepEqual(getNotes(s).map((n) => [n.id, n.kind, n.text]), [[1, "ok", "side street"], [2, "fined", ""]]);
  deleteNote(s, 1);
  assert.deepEqual(getNotes(s).map((n) => n.id), [2]);
  addNote(s, { at, kind: "ok", text: "x".repeat(999) });
  assert.equal(getNotes(s).at(-1).text.length, MAX_TEXT);
});
test("only nearby notes show, newest first", () => {
  const s = memory();
  addNote(s, { at, kind: "ok" }, 1);
  addNote(s, { at: [35.1502, 126.88], kind: "fined" }, 2); // 22 m
  addNote(s, { at: [35.1504, 126.88], kind: "ok" }, 3); // 44 m
  assert.deepEqual(notesNear(at, getNotes(s)).map((n) => n.id), [2, 1]);
});
test("damaged storage is ignored, not fatal", () => {
  for (const bad of ["{", "null", "5", '[null,{"at":[1],"kind":"ok"},{"at":[1,2],"kind":"toString","time":1,"text":""}]']) {
    assert.deepEqual(getNotes(memory({ notes: bad })), []);
    assert.equal(getParked(memory({ parked: bad })), null);
  }
});
test("a phone that refuses to save is reported", () => {
  const full = { ...memory(), setItem() { throw new Error("full"); } };
  assert.equal(addNote(full, { at, kind: "ok" }), false);
  assert.equal(setParked(full, at), false);
});
test("parked spot saves and clears", () => {
  const s = memory();
  setParked(s, at, 7);
  assert.deepEqual(getParked(s), { at, time: 7 });
  clearParked(s);
  assert.equal(getParked(s), null);
});
test("elapsed time reads naturally", () => {
  const m = 60000;
  assert.deepEqual([-5, 0, 5 * m, 60 * m, 72 * m, 1440 * m, 1565 * m].map(elapsed),
    ["just now", "just now", "5 min ago", "1 h ago", "1 h 12 min ago", "1 d ago", "1 d 2 h ago"]);
});

test("a backup restores once, and rejects other files", () => {
  const a = memory(), b = memory();
  addNote(a, { at, kind: "ok", text: "one" }, 1);
  addNote(a, { at, kind: "fined" }, 2);
  addNote(b, { at, kind: "ok", text: "mine" }, 3);
  const file = exportNotes(a);
  assert.equal(importNotes(b, file), 2);
  assert.equal(importNotes(b, file), 0);
  assert.deepEqual(getNotes(b).map((n) => [n.id, n.text]), [[1, "mine"], [2, "one"], [3, ""]]);
  for (const bad of ["{", "[]", "null", '{"notes":[]}']) assert.equal(importNotes(b, bad), null);
  assert.equal(importNotes({ ...memory(), setItem() { throw new Error("full"); } }, file), false);
});

test("lots can be saved, hidden, cleared and restored from a backup", () => {
  const s = memory();
  const lot = { at, name: "Lot" };
  assert.ok(setMark(s, lot, "saved"));
  assert.ok(setMark(s, lot, "hidden"));
  assert.deepEqual(getMarks(s), [{ ...lot, mark: "hidden" }]);
  assert.equal(markOf({ name: "Lot", at: [35.1501, 126.88] }, getMarks(s)), "hidden");
  assert.equal(markOf({ name: "Other", at }, getMarks(s)), null);
  const unnamed = { at, name: "Unnamed parking area" };
  assert.equal(markOf({ ...unnamed, at: [35.1501, 126.88] }, [{ ...unnamed, mark: "saved" }]), null);
  const fresh = memory();
  assert.equal(importNotes(fresh, exportNotes(s)), 1);
  assert.equal(importNotes(fresh, exportNotes(s)), 0);
  assert.equal(markOf(lot, getMarks(fresh)), "hidden");
  setMark(s, lot, null);
  assert.deepEqual(getMarks(s), []);
  assert.deepEqual(getMarks(memory({ lots: '[{"mark":"saved"},null]' })), []);
});
