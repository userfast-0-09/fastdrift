import {performance} from 'node:perf_hooks';
import {Vehicle} from '../js/vehicle.js';
import {buildSpec} from '../js/cars.js';
const v=new Vehicle(buildSpec('aurum',{turbo:2}));
const input={steer:0,steerBoost:0,autoGear:true,handbrake:false,brake:0,throttle:.85,clutch:0,assist:.35};
const flat={grip:1,height:0,onRoad:true};
const track={sample(){return flat;},collide(){return 0;}};
const times=[];
for(let i=-2400;i<12000;i++){
 input.steer=.08*Math.sin(i/90);
 v.rain=i>2000?1:0;
 const t=performance.now();v.update(1/120,input,track);
 if(i>=0)times.push(performance.now()-t);
}
times.sort((a,b)=>a-b);
console.log('12000 CPU vehicle updates, 120 Hz, flat, no render or traffic');
for(const p of [.5,.95,.99])console.log('p'+(100*p),times[Math.ceil(p*times.length)-1].toFixed(4),'ms');
