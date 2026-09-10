import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../js/main.js';
import { Vehicle } from '../js/vehicle.js';
import { buildCar } from '../js/carmodel.js';
import { buildSpec } from '../js/cars.js';
import { DriftScorer } from '../js/scoring.js';
import { freshSave } from '../js/save.js';

test('ending a banked run pays only its remainder and separates practice records', () => {
  for (const mode of ['practice', 'challenge']) {
    const game = Object.create(Game.prototype);
    game.state = freshSave();
    game.state.settings.runMode = mode;
    game.mode = 'driving';
    game.world = { def: { id: 'satama', payout: 1.2 } };
    game.scorer = new DriftScorer({ def: { kind: 'lot' } });
    game.creditsPaid = 0;
    let resultCredits, displayed = 0;
    game.ui = { refreshMoney() {}, showResults(result, money) { displayed++; resultCredits = money; } };
    let saved;
    globalThis.localStorage = { setItem(key, value) { saved = JSON.parse(value); } };
    try {
      const initial = game.state.money;
      game.scorer.total = 1000;
      game.settleCredits();
      game.scorer.pending = 500;
      game.endRun(true);
      game.endRun(true);
      assert.equal(game.state.money - initial, 630);
      assert.equal(resultCredits, 630);
      assert.equal(displayed, 1);
      assert.equal(game.state.stats.runs, 1);
      const key = mode === 'practice' ? 'satama:practice' : 'satama';
      assert.equal(game.state.records[key].best, 1500);
      assert.equal(Object.keys(game.state.records).length, 1);
      assert.equal(saved.money, game.state.money);
    } finally { delete globalThis.localStorage; }
  }
});

test('a countdown preserves the paused drift, gear, distance and traffic', () => {
  const game = Object.create(Game.prototype);
  game.state = freshSave();
  game.state.stats.distance = 430;
  const spec = buildSpec('hachi');
  game.vehicle = new Vehicle(spec);
  game.vehicle.reset(14, 25, .4);
  game.vehicle.vx = 12;
  game.vehicle.vz = 17;
  game.vehicle.yawRate = .3;
  game.vehicle.gear = 2;
  game.carModel = buildCar(spec);
  game.input = { update: () => ({ steer: 1, throttle: 1, brake: 1, handbrake: true }) };
  game.track = { update() { assert.fail('Countdown moved traffic'); } };
  game.vehicle.update = () => assert.fail('Countdown stepped vehicle physics');
  game.runTime = 20;
  game.scorer = { pending: 987 };
  for (const method of ['followSun', 'updateCamera', 'updateHeadlights', 'updateHud']) game[method] = () => {};
  for (let i = 0; i < 180; i++) game.updateDriving(1/60, true);
  assert.deepEqual([game.vehicle.x, game.vehicle.z, game.vehicle.vx, game.vehicle.vz, game.vehicle.yawRate, game.vehicle.gear], [14, 25, 12, 17, .3, 2]);
  assert.equal(game.state.stats.distance, 430);
  assert.equal(game.runTime, 20);
  assert.equal(game.scorer.pending, 987);
  assert.deepEqual(game.carModel.position.toArray(), [14, game.vehicle.y, 25]);
});
