import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../src/core/arena';

test('puntos de vida: daño, curación, mitad, límites y deshacer', () => {
  let a = A.newArena();
  assert.deepEqual(a.lp, [8000, 8000]);
  a = A.damage(a, 0, 9000); assert.equal(a.lp[0], 0, 'nunca baja de cero');
  a = A.undo(a); assert.equal(a.lp[0], 8000); assert.equal(a.log.length, 0);
  a = A.damage(a, 1, 1501); a = A.halve(a, 1); assert.equal(a.lp[1], 3250, 'la mitad se redondea hacia arriba');
  a = A.heal(a, 1, 100); assert.equal(a.lp[1], 3350);
  assert.equal(A.damage(a, 1, -50), a); assert.equal(A.damage(a, 1, NaN), a);
});
test('turnos y fases', () => {
  let a = A.newArena();
  for (let i = 0; i < 6; i++) a = A.nextPhase(a);
  assert.deepEqual([a.turn, a.active, a.phase], [2, 1, 0]);
  a = A.undo(a); assert.deepEqual([a.turn, a.active, a.phase], [1, 0, 5]);
});
test('temporizador: cuenta por hora de fin, se pausa y no baja de cero', () => {
  let t = A.startTimer(A.newArena(['a', 'b'], 1).timer, 1000);
  assert.equal(A.remaining(t, 31000), 30000);
  t = A.pauseTimer(t, 31000); assert.equal(A.remaining(t, 999999), 30000);
  assert.equal(A.remaining(A.startTimer(t, 0), 999999), 0);
  assert.equal(A.clock(61000), '1:01'); assert.equal(A.clock(0), '0:00');
});
test('el dado solo da valores válidos y salen todos', () => {
  const seen = new Set(Array.from({ length: 600 }, () => A.roll(6)));
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4, 5, 6]);
});
