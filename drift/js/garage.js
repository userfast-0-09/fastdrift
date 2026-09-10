// An original, explorable workshop built from real 3D geometry.
import * as THREE from '../vendor/three.module.min.js';
import { concreteTexture, toTexture } from './textures.js';

export function buildGarage(scene) {
  const group = new THREE.Group();
  const resources = new Set();
  const material = (options) => {
    const m = new THREE.MeshStandardMaterial(options);
    resources.add(m);
    return m;
  };
  const concrete = toTexture(concreteTexture(43, '#777975'));
  concrete.repeat.set(9, 10);
  resources.add(concrete);
  const floor = material({ map: concrete, color: 0xb7bbb9, roughness: 0.61, metalness: 0.12 });
  const wall = material({ color: 0x929592, roughness: 0.93 });
  const lower = material({ color: 0x4c5351, roughness: 0.85 });
  const steel = material({ color: 0x737d7f, roughness: 0.46, metalness: 0.64 });
  const dark = material({ color: 0x202526, roughness: 0.8 });
  const red = material({ color: 0xa92f27, roughness: 0.48, metalness: 0.3 });
  const yellow = material({ color: 0xcbb352, roughness: 0.8 });
  const lamp = material({ color: 0xeef6f8, emissive: 0xd6e5ee, emissiveIntensity: 2.4 });
  const box = (w, h, d, x, y, z, mat) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    resources.add(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = h > 0.1;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  box(24, 0.15, 26, 0, -0.08, 0, floor);
  box(24, 7, 0.3, 0, 3.5, -9, wall);
  box(0.3, 7, 26, -11.9, 3.5, 0, wall);
  box(24, 1.4, 0.32, 0, 0.7, -8.97, lower);
  box(0.32, 1.4, 26, -11.87, 0.7, 0, lower);
  for (let x = -12; x <= 12; x += 2) box(0.012, 0.005, 26, x, 0.003, 0, dark);
  for (let z = -12; z <= 12; z += 2) box(24, 0.005, 0.012, 0, 0.003, z, dark);

  // A recessed roller door behind the car, with individually modelled slats.
  box(7.5, 5.5, 0.35, 0, 2.75, -8.69, dark);
  for (let i = 0; i < 23; i++) box(6.9, 0.21, 0.13, 0, 0.18 + i * 0.22, -8.42, steel);
  for (const side of [-1, 1]) {
    box(0.16, 5.6, 0.42, side * 3.6, 2.8, -8.4, steel);
    box(0.1, 0.008, 7, side * 2.8, 0.014, -0.4, yellow);
    box(0.32, 1.1, 0.32, side * 3.9, 0.55, -7.7, yellow);
    for (let j = 0; j < 3; j++) box(0.33, 0.14, 0.33, side * 3.9, 0.26 + j * 0.3, -7.7, dark);
  }
  box(5.7, 0.008, 0.1, 0, 0.014, 3.1, yellow);
  for (const x of [-10, -6, 6, 10]) {
    box(0.18, 7, 0.28, x, 3.5, -8.7, steel);
    box(0.14, 0.22, 24, x, 6.7, 0, steel);
  }
  for (const z of [-5, 2, 9]) {
    box(23, 0.25, 0.14, 0, 6.5, z, steel);
    for (const x of [-4.5, 4.5]) {
      box(3.8, 0.1, 0.55, x, 6.3, z, dark);
      box(3.6, 0.04, 0.38, x, 6.24, z, lamp);
    }
  }

  // Tools, workbench, lockers and stacked tyres give the room scale.
  box(3.3, 0.15, 0.95, -7.1, 1.2, -7.8, steel);
  for (const x of [-8.5, -5.7]) box(0.1, 1.15, 0.75, x, 0.58, -7.8, dark);
  box(2.2, 1, 0.7, -7.1, 0.55, -7.8, red);
  for (let i = 0; i < 5; i++) box(1.9, 0.035, 0.06, -7.1, 0.2 + i * 0.18, -7.41, steel);
  box(3.3, 1.6, 0.08, -7.1, 2.25, -8.67, dark);
  for (let i = 0; i < 9; i++) box(0.04, 0.3 + (i % 3) * 0.12, 0.06, -8.4 + i * 0.32, 2.3, -8.59, steel);
  for (let i = 0; i < 3; i++) {
    box(0.85, 2.35, 0.75, 6.1 + i * 0.9, 1.175, -8.2, steel);
    box(0.04, 0.22, 0.04, 6.35 + i * 0.9, 1.2, -7.8, dark);
  }
  const tyreGeo = new THREE.TorusGeometry(0.35, 0.12, 8, 24);
  resources.add(tyreGeo);
  for (let i = 0; i < 5; i++) {
    const tyre = new THREE.Mesh(tyreGeo, dark);
    tyre.rotation.x = Math.PI / 2;
    tyre.position.set(4.8, 0.13 + i * 0.24, -7.8);
    tyre.castShadow = true;
    group.add(tyre);
  }
  const barrelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.9, 24);
  resources.add(barrelGeo);
  const barrel = new THREE.Mesh(barrelGeo, red);
  barrel.position.set(-4.7, 0.45, -7.2);
  barrel.castShadow = true;
  group.add(barrel);

  for (const [x, z, power] of [[-4, 1, 170], [4, -3, 210], [0, 7, 130]]) {
    const light = new THREE.PointLight(0xe6f0ff, power, 23, 2);
    light.position.set(x, 5.7, z);
    group.add(light);
  }
  scene.add(group);
  return { group, dispose() { resources.forEach((r) => r.dispose()); scene.remove(group); } };
}
