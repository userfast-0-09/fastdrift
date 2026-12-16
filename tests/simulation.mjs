import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vehicle} from '../js/vehicle.js';
import {CARS,buildSpec} from '../js/cars.js';
import {buildCar,syncCarModel} from '../js/carmodel.js';
import {newCorner,newShaft,newBody,contact,suspension,transmit,actuate,impact} from '../js/kernel.js';
import {castWalls} from '../js/acoustics.js';
const input={steer:0,steerBoost:0,autoGear:true,handbrake:false,brake:0,throttle:1,clutch:0,assist:.35};
test('C++ and browser parity over 1500 steps', {skip:!process.env.FD_REFERENCE},()=>{
 const w=newCorner(),s=newShaft(),b=newBody();s.rpm=810;
 for(let i=0;i<1500;i++){
   suspension(w,.002,4400,3900,1,1,.1,1.5,1);
   contact(w,.002,4400,3900,.14,.12,18,2,20.52,1.1,.2,0,0,0);
   transmit(s,.002,i<1300?.96:.01,0,11,13,1,1,36,35,1.6,.27,490,810,7000,.75,.55,.13,.92,0,23);
   actuate(b,.002,97,0,.2,1);
 }
 impact(b,s,w,14,1400,.22,.1,.995);
 const native=readFileSync(process.env.FD_REFERENCE,'utf8').trim().split(/\s+/).map(Number);
 const actual=[w.longitudinal,w.lateral,w.temp,w.wear,w.pressure,w.camber,w.toe,s.rpm,s.boost,s.drive,s.bias,b.nose,b.energy,b.water,b.sweep];
 assert.equal(native.length,actual.length);
 actual.forEach((v,i)=>assert.ok(Math.abs(native[i]-v)<1e-7*Math.max(1,Math.abs(v)),i+' '+native[i]+' '+v));
});
for(const car of CARS) for(const mode of ['grip','drift'])test(car.id+' '+mode+' at 30/60/120 Hz',()=>{
 const results=[];
 for(const hz of [30,60,120]){
   const v=new Vehicle(buildSpec(car.id));v.tireMode=mode;
   let peak=0;
   for(let i=0;i<15*hz;i++){
     v.update(1/hz,input);
     peak=Math.max(peak,Math.abs(v.sideSlip));
   }
   assert.ok(peak<.13,hz+' peak side slip '+peak);
   assert.ok(v.speedKmh>125,hz+' '+v.speedKmh);
   results.push(v.speedKmh);
   v.rain=1;
   let slip=0;
   for(let i=0;i<4*hz;i++){
     v.update(1/hz,{...input,steer:.27,handbrake:i<hz*.48});
     slip=Math.max(slip,Math.abs(v.sideSlip));
   }
   assert.ok(v.components.water>.85);
   assert.ok(Number.isFinite(v.speed));
   if(mode==='drift')assert.ok(slip>.20);
   for(const w of v.wheels){
     assert.ok(w.pressure>0&&w.wear>=0&&w.wear<=1&&w.temp>=5&&w.temp<=220);
     assert.ok(Number.isFinite(w.fx+w.fy+w.mz));
   }
 }
 assert.ok(Math.max(...results)/Math.min(...results)<1.17,results.join(','));
});
test('traction, temperature and contact-dependent spray',()=>{
 const force=(temp,wet,kappa=.15,alpha=.12,load=4000)=>{
  const w=newCorner();w.temp=temp;
  contact(w,.002,load,4000,kappa,alpha,25,3,25*(1+kappa),1,wet,0,0,1);
  return w;
 };
 const dry=force(82,0);
 assert.ok(dry.longitudinal>0&&dry.lateral<0&&dry.salt>0&&dry.dirt>0);
 assert.ok(force(82,1).longitudinal<dry.longitudinal);
 assert.ok(force(192,0).longitudinal<dry.longitudinal);
 assert.ok(force(82,0,-.2).longitudinal<0);
 const air=force(82,1,.2,.3,0);
 assert.equal(air.longitudinal,0);assert.equal(air.salt,0);
});
test('clutch disconnect, turbo discharge, reverse and rest',()=>{
 const v=new Vehicle(buildSpec('aurum',{turbo:2}));
 for(let i=0;i<240;i++)v.update(1/60,{...input,autoGear:false,clutch:1});
 assert.ok(v.speedKmh<.1&&v.power.boost>.12);
 for(let i=0;i<28;i++)v.update(1/60,{...input,throttle:0,autoGear:false,clutch:1});
 assert.ok(v.ventPeak>.03&&v.power.boost<.08);
 v.reset(0,0,0);
 for(let i=0;i<90;i++)v.update(1/60,{...input,throttle:0,brake:1});
 assert.ok(v.vLon<-1);
});
test('animated body panels, crash, structural damage and reset',()=>{
 for(const def of CARS){
   const spec=buildSpec(def.id),v=new Vehicle(spec),mesh=buildCar(spec);
   syncCarModel(mesh,v,.01);
   const bone=mesh.getObjectByName('doorL');
   if(def.body.shape!=='formula'){
     const geo=bone.children[0].geometry;
     const original=geo.attributes.position.array.slice();
     v.switches=1|4|16;
     for(let i=0;i<250;i++)v.update(.02,{...input,throttle:0});
     syncCarModel(mesh,v,.01);
     assert.ok(bone.rotation.y<-.9&&v.components.roof===1);
     v.vz=25;v.applyImpact(0,-1,.45);
     syncCarModel(mesh,v,.01);
     assert.ok(v.components.glass>0&&v.power.coolant>0&&v.components.energy<=.5*spec.mass*625);
     assert.ok(v.power.broken===1);
     v.reset(0,0,0);syncCarModel(mesh,v,.01);
     assert.deepEqual(geo.attributes.position.array,original);
     assert.equal(v.components.energy,0);assert.equal(v.power.broken,0);
   }
   mesh.userData.dispose();
 }
});
test('delay rays hit the nearest positive finite wall, open roads have no reflection',()=>{
 const wall=z=>({ax:-1,az:z,bx:1,bz:z});
 assert.equal(castWalls([wall(-1),wall(3),wall(2)],0,0,0,1),2);
 assert.equal(castWalls([wall(2)],2,0,0,1),55);
});
test('combustion worklet stays finite at 48 kHz on a 16 cylinder engine',async()=>{
 globalThis.sampleRate=48000;
 globalThis.AudioWorkletProcessor=class {constructor(){this.port={}}};
 let Bank;
 globalThis.registerProcessor=(_,c)=>{Bank=c;};
 await import('../js/combustion.js');
 const osc=new Bank(),out=new Float32Array(128);
 let peak=0;
 for(let k=0;k<400;k++){
  osc.port.onmessage({data:{rpm:6900,count:16,load:1,boost:1.75,pop:k===65}});
  osc.process([],[[out]]);
  for(const sample of out)peak=Math.max(peak,Math.abs(sample));
 }
 assert.ok(peak>.025&&peak<.2);
});
