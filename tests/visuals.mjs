import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three.module.min.js';
import {CARS,buildSpec} from '../js/cars.js';
import {buildCar} from '../js/carmodel.js';
import {StreetProbe} from '../js/finish.js';

test('Local reflection excludes the car, updates each face and restores render state',()=>{
  const model=buildCar(buildSpec('aurum')),scene=new T.Scene(),faces=[];
  scene.add(model);
  const target={},renderer={
    coordinateSystem:T.WebGLCoordinateSystem,shadowMap:{autoUpdate:true},target,
    getRenderTarget(){return this.target;},
    setRenderTarget(obj,face){this.target=obj;if(obj!==target)faces.push(face);},
    render(world,camera){
      assert.equal(camera.isPerspectiveCamera,true);
      assert.equal(world,scene);assert(!model.visible);
      assert(!this.shadowMap.autoUpdate);
    }
  };
  const probe=new StreetProbe(renderer,model);
  const v={elapsed:1,x:1,y:0,z:-2,speed:30};
  function next(q='high',fps=60){
    v.elapsed+=.02;probe.update(renderer,scene,v,q,fps);
    assert(model.visible&&renderer.shadowMap.autoUpdate&&renderer.target===target);
  }
  next('medium');next('high',25);assert.equal(faces.length,0);
  for(let i=0;i<7;i++)next();
  assert.deepEqual(faces,[0,1,2,3,4,5,0]);
  assert.equal(model.userData.paintMat.userData.reflection.value,1);
  next('low');assert.equal(model.userData.paintMat.userData.reflection.value,0);
  probe.reset();v.elapsed=0;next();assert.equal(faces.at(-1),0);
  renderer.render=()=>{throw new Error('device interrupted');};
  assert.throws(next,/device interrupted/);
  assert(model.visible&&renderer.shadowMap.autoUpdate&&renderer.target===target);
  probe.dispose();model.userData.dispose();
});

test('All five cars have four open wheels with visible spokes and recessed discs',()=>{
  for(const car of CARS){
    const model=buildCar(buildSpec(car.id));
    const {wheels,rimMat}=model.userData;
    assert.equal(wheels.length,4);
    for(const {spinner,pivot} of wheels){
      const spokes=spinner.children.find(o=>o.material===rimMat && o.geometry.type==='BufferGeometry');
      assert(spokes && spokes.geometry.attributes.position.count===360);
      assert(Math.abs(spokes.position.x)>Math.abs(pivot.children[0].position.x));
      assert(spinner.children[0].geometry.type==='LatheGeometry');
    }
    model.userData.dispose();
  }
});
