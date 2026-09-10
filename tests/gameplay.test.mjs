import test from 'node:test';
import assert from 'node:assert/strict';
import { CARS, buildSpec } from '../js/cars.js';
import { Vehicle } from '../js/vehicle.js';
import { advanceSteering } from '../js/input.js';
import { DriftScorer } from '../js/scoring.js';
import { chaseTarget, dampFactor } from '../js/camera.js';
import { settleRunCredits } from '../js/economy.js';
import { freshSave, loadSave, persist, persistNow, resetSave } from '../js/save.js';

const world = {
  sample: () => ({ grip: 1, onRoad: true, height: 0, dist: 0, slopeX: 0, slopeZ: 0 }),
  def: { kind: 'lot' }, clipProximity: () => null
};
const controls = (extra = {}) => ({ steer: 0, throttle: 1, brake: 0, handbrake: false,
  clutch: 0, assist: .65, autoGear: true, steerBoost: 0, ...extra });

test('keyboard countersteering crosses centre in under 120 ms', () => {
  let steer = 1, seconds = 0;
  while (steer >= 0 && seconds < 1) { steer = advanceSteering(steer,-1,1/120); seconds += 1/120; }
  assert.ok(seconds < .12);
  for (let i=0; i<240; i++) steer = advanceSteering(steer,-1,1/120);
  assert.equal(steer,-1);
});

test('new street cars sustain controlled drift without spinning', () => {
  for (const id of ['hachi','kaze']) {
    const v = new Vehicle(buildSpec(id));
    const input = controls();
    let validSeconds = 0, spins = 0;
    for (let i=0; i<1200; i++) {
      input.steer = i<180 ? 0 : i<210 ? .5 : Math.max(-1,Math.min(1,-.4+1.7*(.5-v.sideSlip)+v.yawRate*.20));
      input.handbrake = i>=180 && i<192;
      v.update(1/60,input,world);
      if (i>210 && Math.abs(v.headingSlip)>.2 && Math.abs(v.headingSlip)<1.4 && v.speed>6.5) validSeconds += 1/60;
      if (i>210 && Math.abs(v.headingSlip)>118*Math.PI/180) spins++;
    }
    assert.ok(validSeconds>12,`${id}: only ${validSeconds}s of drift`);
    assert.equal(spins,0,id);
  }
});

test('every car accelerates, steers and remains finite at 10, 30 and 120 FPS', () => {
  for (const car of CARS) for (const fps of [10,30,120]) {
    const v = new Vehicle(buildSpec(car.id));
    for (let i=0; i<fps*8; i++) {
      const t=i/fps;
      v.update(1/fps,controls({steer:t>3?Math.sin(t*1.4)*.35:0,handbrake:t>4&&t<4.2}),world);
      for (const value of [v.x,v.z,v.yaw,v.speed,v.rpm,...v.wheels.map(w=>w.omega)]) assert.ok(Number.isFinite(value),car.id);
    }
    assert.ok(v.speed>1,car.id);
    assert.ok(Math.hypot(v.x,v.z)>12,car.id);
  }
});

test('a low frame rate never expands a physics substep beyond 4 ms', () => {
  const v = new Vehicle(buildSpec('hachi'));
  const step=v.step.bind(v);let longest=0;
  v.step=(dt,...args)=>{longest=Math.max(longest,dt);step(dt,...args);};
  v.update(.1,controls(),world);
  assert.ok(longest<=.004000001);
});

test('a 135 degree spin loses the pending chain and reverse driving earns nothing', () => {
  const v = new Vehicle(buildSpec('hachi'));
  const scorer = new DriftScorer(world);
  v.vx=10;v.vz=15;
  for (let i=0;i<60;i++) scorer.update(1/60,v,controls());
  assert.ok(scorer.pending>0);
  v.vx=10;v.vz=-10;
  assert.ok(v.headingSlip>2);
  const events=scorer.update(1/60,v,controls());
  assert.equal(scorer.pending,0);
  assert.ok(events.some(e=>e.type==='lost'&&e.reason==='spin'));
  v.vx=0;v.vz=-15;
  for(let i=0;i<120;i++)scorer.update(1/60,v,controls());
  assert.equal(scorer.total,0);
  assert.equal(scorer.pending,0);
});

test('a collision on the banking frame cannot cash in a lost chain', () => {
  const v=new Vehicle(buildSpec('hachi'));
  const s=new DriftScorer(world);
  v.vx=10;v.vz=15;s.update(1,v,controls());
  v.vx=0;v.vz=15;s.graceTimer=1.34;v.lastImpact=.7;
  s.update(.02,v,controls());
  assert.equal(s.total,0);assert.equal(s.pending,0);assert.equal(s.wallHits,1);
});

test('banking, continuing and finishing a run never pay the same credits twice', () => {
  const state=freshSave(), initial=state.money, run={creditsPaid:0};
  assert.equal(settleRunCredits(state,run,1000),350);
  assert.equal(settleRunCredits(state,run,1000),0);
  assert.equal(settleRunCredits(state,run,1500),175);
  assert.equal(settleRunCredits(state,run,0),0);
  assert.equal(state.money-initial,525);
  assert.equal(run.creditsPaid,525);
});

test('camera is continuous through crawl speed and stays behind a reversing car', () => {
  const v=new Vehicle(buildSpec('hachi'));v.y=2;
  v.vx=2.4;v.vz=2.45;const a=chaseTarget(v);
  v.vz=2.47;const b=chaseTarget(v);
  assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.1);
  v.vx=0;v.vz=-20;
  const reverse=chaseTarget(v);
  assert.ok(reverse.z<v.z);
  assert.ok(reverse.lookZ>v.z);
  assert.ok(chaseTarget(v,'chase',.6).y>chaseTarget(v,'chase',1.8).y);
});

test('camera damping matches elapsed time at different frame rates', () => {
  const values=[30,60,144].map(fps=>{let x=0;for(let i=0;i<fps;i++)x+=(1-x)*dampFactor(5,1/fps);return x;});
  assert.ok(Math.abs(values[0]-values[2])<1e-12);
});

test('upgrades and axle tuning affect the actual vehicle specification', () => {
  const base=buildSpec('hachi');
  const tuned=buildSpec('hachi',{engine:2,weight:1,brakes:1},{camberFront:4,camberRear:0,powerLimit:1});
  assert.ok(tuned.peakPowerHp>base.peakPowerHp);
  assert.ok(tuned.mass<base.mass);
  assert.ok(tuned.brakeTorque>base.brakeTorque);
  assert.notEqual(tuned.gripFront,base.gripFront);
  assert.notEqual(tuned.gripRear,base.gripRear);
  assert.ok(buildSpec('hachi',undefined,{powerLimit:.5}).peakPowerHp<base.peakPowerHp*.52);
});

test('legacy saves keep purchased cars, credits, colours and stance', () => {
  let stored = JSON.stringify({version:2,money:65432,owned:['aurum','falke'],current:'falke',
    cars:{falke:{upgrades:{engine:3},tune:{camber:3,rideHeight:.2},paint:{body:'#00d0ff'}}},
    settings:{assist:.2},records:{satama:{best:9000}},stats:{runs:7}});
  globalThis.localStorage={getItem:()=>stored,setItem:(_,v)=>{stored=v;},removeItem:()=>{stored=null;}};
  const state=loadSave();
  assert.equal(state.current,'falke');assert.equal(state.money,65432);
  assert.deepEqual(state.owned,['aurum','falke']);
  assert.equal(state.cars.falke.upgrades.engine,3);
  assert.equal(state.cars.falke.paint.body,'#00d0ff');
  assert.equal(state.cars.falke.tune.camberFront,3);
  assert.equal(state.cars.falke.tune.camberRear,3);
  assert.equal(state.cars.falke.tune.rideHeightFront,.2);
  assert.equal(state.records.satama.best,9000);
  assert.equal(state.settings.assist,.2);
  assert.equal(state.settings.runMode,'practice');
  persist(state);persistNow(state);resetSave();
  assert.equal(stored,null);
  delete globalThis.localStorage;
});
