import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bandFor, parseRoster, splitCsv } from '../lib/roster-csv.ts';

test('reads a spreadsheet with a name and age column', () => {
  const r = parseRoster('Name,Age\nKofi Mensah,9\n"Owusu, Ama",14\n', null);
  assert.equal(r.usedHeader, true);
  assert.deepEqual(r.ok.map((x) => [x.displayName, x.ageBand]), [['Kofi Mensah', '7-12'], ['Owusu, Ama', '13-17']]);
});
test('joins first and last name, accepts semicolons and Windows line ends', () => {
  const r = parseRoster('First name;Last name;Age group\r\nEsi;Boateng;13-17\r\n', null);
  assert.deepEqual(r.ok.map((x) => [x.displayName, x.ageBand]), [['Esi Boateng', '13-17']]);
});
test('plain lines of names use the default age', () => {
  const r = parseRoster('Kofi Mensah\nAma Owusu\n', '7-12');
  assert.equal(r.ok.length, 2); assert.equal(r.ok[0].ageBand, '7-12'); assert.equal(r.usedHeader, false);
});
test('flags bad rows and keeps them out of the good list', () => {
  const r = parseRoster('Name,Age\nA,9\nKwame Ofori,30\nKwame Asare,\nYaw Darko,8\nYaw Darko,8\n', null);
  assert.deepEqual(r.ok.map((x) => x.displayName), ['Yaw Darko']);
  assert.deepEqual(r.problems.map((x) => [x.line, x.problem?.slice(0, 12)]), [[2, 'Name is miss'], [3, 'Age "30" mus'], [4, 'No age, and '], [6, 'Listed twice']]);
});
test('age helpers', () => {
  assert.equal(bandFor('12', null), '7-12'); assert.equal(bandFor('6', null), null); assert.equal(bandFor('', '13-17'), '13-17');
  assert.deepEqual(splitCsv('a,"b ""c""",d\n'), [['a', 'b "c"', 'd']]);
});
