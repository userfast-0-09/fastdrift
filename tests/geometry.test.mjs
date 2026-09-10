import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildCar } from '../js/carmodel.js';
import { CARS, buildSpec } from '../js/cars.js';
import { buildGarage } from '../js/garage.js';

test('all car bodies and wheel styles produce finite 3D geometry', () => {
  for(const car of CARS)for(const wheelStyle of ['six','five','mesh']){
    const model=buildCar(buildSpec(car.id),{wheelStyle});
    let vertices=0;
    model.traverse(obj=>{
      const pos=obj.geometry?.attributes.position;
      if(pos){vertices+=pos.count;assert.ok(pos.array.every(Number.isFinite),car.id);}
    });
    assert.ok(vertices>1000);
    assert.equal(model.userData.wheels.length,4);
    const bounds=new THREE.Box3().setFromObject(model);
    assert.ok(bounds.max.y>1&&bounds.max.y<3,car.id);
    assert.ok(bounds.getSize(new THREE.Vector3()).z>=car.body.length*.9,car.id);
    model.userData.dispose();
  }
});

test('stance changes move body and wheels in both preview and driving models', () => {
  const stock=buildCar(buildSpec('hachi'));
  const tuned=buildCar(buildSpec('hachi',undefined,{rideHeightFront:0,rideHeightRear:0,offsetFront:.06,camberFront:4}));
  assert.ok(tuned.userData.shell.position.y<stock.userData.shell.position.y);
  assert.ok(Math.abs(tuned.userData.wheels[0].pivot.position.x)>Math.abs(stock.userData.wheels[0].pivot.position.x));
  assert.notEqual(tuned.userData.wheels[0].pivot.rotation.z,stock.userData.wheels[0].pivot.rotation.z);
  stock.userData.dispose();tuned.userData.dispose();
});

test('workshop constructs valid textures and releases its geometry', () => {
  // Only canvas rasterisation is stubbed. Three.js geometry/materials are real.
  const ctx={fillRect(){},strokeRect(){},getImageData(){return {data:new Uint8ClampedArray(256*256*4)};},putImageData(){}};
  globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>ctx})};
  const scene=new THREE.Scene();
  const garage=buildGarage(scene);
  let meshes=0, disposed=0;
  garage.group.traverse(obj=>{
    if(!obj.isMesh)return;
    meshes++;
    assert.ok(obj.geometry.attributes.position.array.every(Number.isFinite));
    if(obj.material.map)assert.ok(obj.material.map.isTexture);
    obj.geometry.addEventListener('dispose',()=>disposed++);
  });
  assert.ok(meshes>100);
  garage.dispose();
  assert.equal(scene.children.length,0);
  assert.ok(disposed>100);
  delete globalThis.document;
});
