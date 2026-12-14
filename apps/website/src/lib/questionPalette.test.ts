import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAnswered, paletteStatus, summarisePalette } from './questionPalette.ts';
import type { SelectedAnswer } from '../types/attempt.ts';

const responses = new Map<string, SelectedAnswer | null>([
  ['q1', { type: 'choice', optionIds: ['a'] }],
  ['q2', { type: 'choice', optionIds: [] }], // cleared choice
  ['q3', { type: 'integer', value: 0 }], // 0 is a real answer
  ['q4', { type: 'integer', value: null }],
  ['q5', null],
]);
const marked = new Set(['q1', 'q5']);

test('an answer counts only when something is actually selected or entered', () => {
  assert.equal(isAnswered(responses.get('q1')), true);
  assert.equal(isAnswered(responses.get('q2')), false);
  assert.equal(isAnswered(responses.get('q3')), true);
  assert.equal(isAnswered(responses.get('q4')), false);
  assert.equal(isAnswered(null), false);
  assert.equal(isAnswered(undefined), false);
});

test('status keeps "answered" and "marked" independent', () => {
  assert.deepEqual(paletteStatus('q1', responses, marked), { answered: true, marked: true });
  assert.deepEqual(paletteStatus('q3', responses, marked), { answered: true, marked: false });
  assert.deepEqual(paletteStatus('q5', responses, marked), { answered: false, marked: true });
  assert.deepEqual(paletteStatus('missing', responses, marked), { answered: false, marked: false });
});

test('summary counts answered, marked and not answered', () => {
  assert.deepEqual(summarisePalette(['q1', 'q2', 'q3', 'q4', 'q5', 'q6'], responses, marked), {
    answered: 2,
    marked: 2,
    notAnswered: 4,
    total: 6,
  });
});
