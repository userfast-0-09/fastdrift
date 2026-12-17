import {coachwork} from './coachwork.js?v=81';
// Auton 3D-malli generoidaan koodista: korin siluetti syntyy poikkileikkausrenkaista,
// jotka yhdistetään putkeksi. Näin jokainen korimalli saa oman muotonsa ilman
// mallitiedostoja, ja väri sekä vanteet voidaan vaihtaa lennossa tallissa.
//
// Kolme asiaa tekee muodosta auton eikä laatikon: lokasuojien pullistumat akselien
// kohdalla, tumma helma korin alaosassa ja ohuet valolistat päädyissä.

import * as THREE from '../vendor/three.module.min.js';

// Pyöristetty poikkileikkaus. bottomK/topK kaventavat ala- tai yläreunaa, jolloin
// alakori jää kapeammaksi kuin helmalinja ja pyörät jäävät näkyviin.
function roundedSection(halfW, y0, y1, r, K = 24, bottomK = 1, topK = 1) {
  const h = y1 - y0;
  r = Math.min(r, halfW * 0.9, h * 0.45);
  const pts = [];
  // Vastapäivään kiertävä ääriviiva (oikea ala -> oikea ylä -> vasen ylä -> vasen ala).
  // Kiertosuunta ratkaisee putken pintojen suunnan, joten sitä ei saa vaihtaa.
  const cx = [halfW - r, halfW - r, -(halfW - r), -(halfW - r)];
  const cy = [y0 + r, y1 - r, y1 - r, y0 + r];
  const a0 = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
  const per = Math.max(3, Math.round(K / 4));
  for (let c = 0; c < 4; c++) {
    for (let i = 0; i < per; i++) {
      const a = a0[c] + (i / per) * (Math.PI / 2);
      let x = cx[c] + Math.cos(a) * r;
      const y = cy[c] + Math.sin(a) * r;
      const ty = h > 1e-4 ? (y - y0) / h : 0;
      x *= bottomK + (topK - bottomK) * ty;
      pts.push({ x, y, ty });
    }
  }
  return pts;
}

// Yhdistää poikkileikkaukset putkeksi. classify(a, b, i, j) palauttaa materiaali-
// ryhmän: 0 = kylki, 1 = tumma helma, 2 = katto / kansi.
function buildTube(rings, classify) {
  const pos = [];
  const groups = [[], [], []];
  const K = rings[0].pts.length;
  for (const ring of rings) {
    for (const p of ring.pts) pos.push(p.x, p.y, ring.z);
  }
  for (let s = 0; s < rings.length - 1; s++) {
    for (let i = 0; i < K; i++) {
      const j = (i + 1) % K;
      const a = s * K + i, b = s * K + j, c = (s + 1) * K + i, d = (s + 1) * K + j;
      const g = classify ? classify(rings[s], rings[s + 1], i, j) : 0;
      groups[g].push(a, b, c, b, d, c);
    }
  }
  // Päätykannet, jotta kori ei ole ontto putki.
  for (const end of [0, rings.length - 1]) {
    const base = end * K;
    const centerIndex = pos.length / 3;
    let cxx = 0, cyy = 0;
    for (const p of rings[end].pts) { cxx += p.x; cyy += p.y; }
    pos.push(cxx / K, cyy / K, rings[end].z);
    for (let i = 0; i < K; i++) {
      const j = (i + 1) % K;
      if (end === 0) groups[0].push(centerIndex, base + j, base + i);
      else groups[0].push(centerIndex, base + i, base + j);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const index = [];
  let offset = 0;
  for (let g = 0; g < 3; g++) {
    if (!groups[g].length) continue;
    index.push(...groups[g]);
    geo.addGroup(offset, groups[g].length, g);
    offset += groups[g].length;
  }
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

const SHAPES = {
  // body: [t, leveyskerroin, helmalinjan korkeuskerroin]; t = 0 perä, 1 keula.
  // flare = lokasuojien pullistuma, sill = tumman helman yläraja helmalinjasta.
  coupe: {
    body: [[0, .82, .76], [.05, .94, .90], [.17, 1, .98], [.34, 1, 1], [.50, 1, 1], [.62, 1, .99],
      [.70, .99, .90], [.82, .98, .84], [.92, .93, .79], [.98, .85, .70], [1, .77, .62]],
    cabin: [0.18, 0.68], roof: [0.28, 0.56], cabinW: 0.86,
    flare: 0.085, sill: 0.30, wing: 'gt', light: 'slim', tail: 'bar',
    grille: { w: 0.72, h: 0.34, y: 0.42 }
  },
  sedan: {
    body: [[0, .85, .86], [.06, .96, .96], [.18, 1, 1], [.38, 1, 1], [.56, 1, 1], [.70, 1, .98],
      [.78, .99, .90], [.88, .97, .85], [.96, .90, .77], [1, .80, .65]],
    cabin: [0.168, 0.76], roof: [0.35, 0.575], cabinW: 0.88,
    flare: 0.055, sill: 0.28, wing: 'lip', light: 'slim', tail: 'split',
    grille: { w: 0.58, h: 0.40, y: 0.46 }
  },
  rear: {
    body: [[0, .90, .86], [.08, 1, .98], [.22, 1, 1], [.42, .99, 1], [.56, .97, .96],
      [.68, .95, .88], [.80, .91, .82], [.92, .85, .75], [1, .74, .64]],
    cabin: [0.24, 0.70], roof: [0.34, 0.60], cabinW: 0.86,
    flare: 0.105, sill: 0.30, wing: 'ducktail', light: 'round', tail: 'bar',
    grille: { w: 0.44, h: 0.20, y: 0.30 }
  },
  hyper: {
    body: [[0, .93, .84], [.06, 1, .95], [.18, 1, 1], [.32, 1, 1], [.46, 1, .99], [.58, 1, .95],
      [.70, .99, .87], [.82, .96, .80], [.92, .89, .72], [1, .74, .58]],
    cabin: [0.28, 0.78], roof: [0.40, 0.66], cabinW: 0.84,
    flare: 0.12, sill: 0.34, wing: 'duck', light: 'quad', tail: 'bar',
    grille: { w: 0.50, h: 0.52, y: 0.40, horseshoe: true },
    darkRoof: true
  },
  formula: { formula: true, cabin: [0.4, 0.6], roof: [0.45, 0.55], wing: 'f1' }
};

// Avopyöräisen formulan runko: kapea monokokki, sivupontonit, siivet ja halo.
function buildFormula(shell, spec, mats) {
  const L = spec.body.length, W = spec.body.width;
  const { paintMat, darkMat, chromeMat } = mats;
  const geos = [];

  const profile = [
    [0, .30, .10, .42], [.12, .34, .09, .60], [.26, .40, .08, .72], [.38, .42, .08, .62],
    [.50, .44, .06, .48], [.62, .40, .06, .44], [.74, .30, .06, .36], [.86, .20, .08, .28],
    [.95, .13, .10, .22], [1, .09, .11, .19]
  ];
  const rings = profile.map(([t, hw, y0, y1]) => ({
    z: -L / 2 + t * L,
    pts: roundedSection(hw, y0, y1, Math.min(0.09, hw * 0.5), 20)
  }));
  const tubGeo = buildTube(rings, null);
  geos.push(tubGeo);
  const tub = new THREE.Mesh(tubGeo, [paintMat, darkMat, paintMat]);
  tub.castShadow = true;
  shell.add(tub);

  const add = (geo, mat, x, y, z, rx = 0) => {
    geos.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.castShadow = true;
    shell.add(m);
    return m;
  };

  add(new THREE.BoxGeometry(0.36, 0.30, 0.5), paintMat, 0, 0.80, -L / 2 + L * 0.30);
  add(new THREE.BoxGeometry(0.05, 0.30, L * 0.30), paintMat, 0, 0.66, -L / 2 + L * 0.16);
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(0.34, 0.42, 1.55), paintMat, sx * 0.60, 0.30, -L / 2 + L * 0.40);
    add(new THREE.BoxGeometry(0.30, 0.22, 0.6), darkMat, sx * 0.60, 0.22, -L / 2 + L * 0.24);
  }
  add(new THREE.BoxGeometry(W * 0.72, 0.05, L * 0.56), darkMat, 0, 0.055, -L / 2 + L * 0.36);
  add(new THREE.BoxGeometry(W * 0.60, 0.26, 0.5), darkMat, 0, 0.16, -L / 2 + 0.28, -0.22);
  add(new THREE.BoxGeometry(W * 0.95, 0.05, 0.55), paintMat, 0, 0.11, L / 2 - 0.24, -0.09);
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(0.04, 0.26, 0.55), darkMat, sx * W * 0.47, 0.20, L / 2 - 0.24);
  }
  add(new THREE.BoxGeometry(W * 0.52, 0.05, 0.36), paintMat, 0, 0.94, -L / 2 + 0.34, -0.30);
  add(new THREE.BoxGeometry(W * 0.50, 0.04, 0.22), paintMat, 0, 0.56, -L / 2 + 0.30, -0.2);
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(0.03, 0.46, 0.5), darkMat, sx * W * 0.26, 0.78, -L / 2 + 0.34);
  }

  const haloGeo = new THREE.TorusGeometry(0.38, 0.032, 6, 18, Math.PI);
  geos.push(haloGeo);
  const halo = new THREE.Mesh(haloGeo, darkMat);
  halo.rotation.set(Math.PI / 2, 0, 0);
  halo.position.set(0, 0.62, -L / 2 + L * 0.47);
  shell.add(halo);
  add(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 6), darkMat, 0, 0.5, -L / 2 + L * 0.47 + 0.38);

  const armGeo = new THREE.BoxGeometry(0.62, 0.035, 0.06);
  geos.push(armGeo);
  for (const sz of [spec.cgToFront, -spec.cgToRear]) {
    for (const sx of [-1, 1]) {
      for (const dy of [0.20, 0.40]) {
        const arm = new THREE.Mesh(armGeo, chromeMat);
        arm.position.set(sx * 0.62, dy, sz - shell.position.z);
        arm.rotation.z = sx * (dy > 0.3 ? -0.06 : 0.06);
        shell.add(arm);
      }
    }
  }
  return { beltline: 0.5, exhausts: [new THREE.Vector3(0, 0.5, -L / 2 - 0.05)], geos };
}

export function buildCar(spec, paint = {}) {
  const shape = SHAPES[spec.body.shape] || SHAPES.coupe;
  const L = spec.body.length, W = spec.body.width, H = spec.body.height;
  const group = new THREE.Group();

  // Kori mallinnetaan painopisteen ympärille, mutta oikeassa autossa takaylitys on
  // etuylitystä pidempi. Siirretään koria akseleihin nähden, jotta pyörät istuvat
  // oikeille kohdille siluettia.
  const k = 0.86;
  const zOff = (k * (L / 2 - spec.cgToRear) - (L / 2 - spec.cgToFront)) / (1 + k);
  const shell = new THREE.Group();
  shell.position.z = zOff;
  group.add(shell);

  const matte = paint.finish === 'matte';
  const paintMat = new THREE.MeshPhysicalMaterial({
    ior:1.5, clearcoat:matte?0.31:1, clearcoatRoughness:matte?0.4:0.105,
    color: new THREE.Color(paint.body || spec.body.color),
    metalness: matte ? 0.18 : 0.42,
    roughness: matte ? 0.62 : 0.22,
    envMapIntensity: matte ? 0.9 : 2.1
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x121722), metalness: 0.4, roughness: 0.05,
    transparent: true, opacity: 0.91, envMapIntensity: 1.15
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x14151a, roughness: 0.62, metalness: 0.35, envMapIntensity: 0.9 });
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x1b1d23, roughness: 0.34, metalness: 0.6, envMapIntensity: 1.4 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd4d9e0, metalness: 1, roughness: 0.12, envMapIntensity: 2.4 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(paint.rim || '#c8ccd4'), metalness: 0.95, roughness: 0.22, envMapIntensity: 2.2
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x0f1013, roughness: 0.92, metalness: 0.02 });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xdfe6f5, emissive: 0xcfe0ff, emissiveIntensity: 0.55, roughness: 0.12, metalness: 0.1
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0x5c0c0c, emissive: 0xff2020, emissiveIntensity: 0.45, roughness: 0.25
  });
  const caliperMat = new THREE.MeshStandardMaterial({ color: 0xd93a2b, roughness: 0.45, metalness: 0.3 });
  const discMat = new THREE.MeshStandardMaterial({ color: 0x7c8189, metalness: 0.95, roughness: 0.42 });

  const extraGeos = [];
  let beltline, exhausts, body, cabin;
  const wing=[];

  if (shape.formula) {
    const f = buildFormula(shell, spec, { paintMat, darkMat, chromeMat });
    beltline = f.beltline;
    exhausts = f.exhausts;
    extraGeos.push(...f.geos);
    wing.push(...shell.children.filter(m=>m.position.y>.85 && m.position.z < -L*.3));
  } else {
    beltline = H * 0.56;
    const sillY = beltline * shape.sill;

    const bodyTopAt = (t) => {
      const b = shape.body;
      for (let i = 1; i < b.length; i++) {
        if (t <= b[i][0]) {
          const q = (t - b[i - 1][0]) / (b[i][0] - b[i - 1][0] || 1);
          return beltline * (b[i - 1][2] + (b[i][2] - b[i - 1][2]) * q);
        }
      }
      return beltline * b[b.length - 1][2];
    };

    // Pyöräkotelot: akselien kohdalla kori levenee ylhäältä (lokasuojan pullistuma)
    // ja kaventuu alhaalta (kotelon aukko). Yhdessä ne muodostavat kaaren, jonka
    // sisällä rengas näkyy - ilman tätä auto on umpinainen suklaapatukka.
    const axleF = spec.cgToFront - zOff;
    const axleR = -spec.cgToRear - zOff;
    const archBump = (z) => {
      let f = 0;
      for (const a of [axleF, axleR]) {
        const d = Math.abs(z - a) / 0.78;
        if (d < 1) f = Math.max(f, Math.pow(1 - d * d, 1.3));
      }
      return f;
    };

    const profiles=[];
    shape.body.forEach((entry,k)=>{
      if(k){
        const last=shape.body[k-1];
        const n=Math.ceil((entry[0]-last[0])*26);
        for(let i=1;i<n;i++)profiles.push(entry.map((x,j)=>last[j]+(x-last[j])*i/n));
      }
      profiles.push(entry);
    });
    // Place vertices along the actual wheel opening. The arch is part of the
    // sheet metal, so it remains attached when a corner takes a hit.
    const radius=spec.wheelRadius;
    for(const axle of [axleF,axleR]){
      for(let j=0;j<=12;j++){
        const t=.5+(axle+radius*1.14*Math.cos(j*Math.PI/12))/L;
        const i=shape.body.findIndex(a=>a[0]>t);
        if(i<1 || profiles.some(q=>Math.abs(q[0]-t)<.001))continue;
        const a=shape.body[i-1],b=shape.body[i];
        profiles.push(a.map((x,k)=>x+(b[k]-x)*(t-a[0])/(b[0]-a[0])));
      }
    }
    profiles.sort((a,b)=>a[0]-b[0]);
    const bodyRings = profiles.map(([t, wS, hS]) => {
      const z = -L / 2 + t * L;
      const bump = archBump(z), top=beltline*hS;
      const pts=roundedSection(W*.5*wS*(1+shape.flare*bump), .15, top,
          Math.min(.13,W*.08),24,.91,1);
      const dz=Math.min(Math.abs(z-axleF),Math.abs(z-axleR));
      const gap=Math.min(top-.03,radius*1.03+Math.sqrt(Math.max(0,(radius*1.14)**2-dz*dz)));
      if(dz<radius*1.18){
        for(const v of pts){
          if(v.y>=gap)continue;
          const weight=Math.min(1,(gap-v.y)/.032)*Math.min(1,(radius*1.18-dz)/.02);
          v.x+=weight*(Math.sign(v.x)*(spec.trackWidth*.5-.155)-v.x);
        }
      }
      return {z,top,pts};
    });
    // Alin kolmannes maalataan tummaksi: puskurit, helmat ja kynnykset ovat
    // oikeassakin autossa lähes aina mustaa muovia tai hiilikuitua.
    const bodyGeo = buildTube(bodyRings, (ra, rb, i, j) => {
      const ys = [ra.pts[i].y, ra.pts[j].y, rb.pts[i].y, rb.pts[j].y];
      return Math.max(...ys) < sillY ? 1 : 0;
    });
    extraGeos.push(bodyGeo);
    body = new THREE.Mesh(bodyGeo, [paintMat, darkMat, paintMat]);
    body.castShadow = true;
    shell.add(body);

    // --- ohjaamo -----------------------------------------------------------
    const [c0, c1] = shape.cabin;
    const [r0, r1] = shape.roof;
    const cabinRings = [];
    const steps = 36;
    for (let i = 0; i <= steps; i++) {
      const t = c0 + (c1 - c0) * (i / steps);
      let up;
      if (t < r0) up = 1-Math.pow(1-(t-c0)/(r0-c0),1.48);
      else if (t > r1) up = 1-Math.pow((t-r1)/(c1-r1),1.34);
      else up = 1;
      const w = W / 2 * (shape.cabinW + .034);
      const top = beltline + (H - beltline) * (0.013 + 0.975 * up);
      cabinRings.push({
        z: -L / 2 + t * L, top,
        pts: roundedSection(w, beltline - 0.02, top, 0.11, 24, 1, 0.86)
      });
    }
    // Katto korin väriin (kaksisävyisessä hiilikuituna), kyljet lasiksi.
    const roofLimit = (ring) => ring.top - (ring.top - beltline) * 0.30;
    const cabinGeo = buildTube(cabinRings, (ra, rb, i, j) => {
      const ys = [ra.pts[i].y, ra.pts[j].y, rb.pts[i].y, rb.pts[j].y];
      const lim = Math.min(roofLimit(ra), roofLimit(rb));
      const side=Math.abs(ra.pts[i].x+ra.pts[j].x)*.5;
      const t=.5+(ra.z+rb.z)/(2*L);
      if(Math.min(...ys)>lim && t>r0-.012 && t<r1+.012)return 2;
      if(side>W*.304 && (t<c0+.065 || t>c1-.037))return 2;
      if(side>W*.333 && Math.min(...ys)>lim && (t<r0 || t>r1))return 2;
      if(side>W*.30 && Math.abs(t-(r0+r1)*.5)<.013)return 1;
      return Math.max(...ys)<beltline+.038 ? 1:0;
    });
    extraGeos.push(cabinGeo);
    cabin = new THREE.Mesh(cabinGeo, [glassMat, darkMat, shape.darkRoof ? carbonMat : paintMat]);
    cabin.castShadow = true;
    shell.add(cabin);

    const noseW = W / 2 * shape.body[shape.body.length - 1][1];
    const tailW = W / 2 * shape.body[0][1];
    const noseTop = bodyTopAt(0.97);
    const tailTop = bodyTopAt(0.03);

    const put = (geo, mat, x, y, z, rot) => {
      extraGeos.push(geo);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      if (rot) m.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
      m.castShadow = true;
      shell.add(m);
      return m;
    };

    // --- valot -------------------------------------------------------------
    if (shape.light === 'quad') {
      for (const sx of [-1, 1]) for (const dx of [0.34, 0.66]) {
        put(new THREE.BoxGeometry(noseW * 0.24, 0.10, 0.07), headMat,
          sx * noseW * dx, noseTop * 0.80, L / 2 + 0.01);
      }
    } else if (shape.light === 'round') {
      for (const sx of [-1, 1]) {
        put(new THREE.SphereGeometry(0.13, 14, 10), headMat, sx * noseW * 0.56, noseTop * 0.86, L / 2 - 0.10);
      }
    } else {
      // Ohut vaakalista on nykyautojen tunnistettavin etuvalo.
      for (const sx of [-1, 1]) {
        put(new THREE.BoxGeometry(noseW * 0.70, 0.075, 0.08), headMat,
          sx * noseW * 0.42, noseTop * 0.82, L / 2 + 0.01);
      }
    }

    const rear=-L*.5;
    // Smoked rear fascia and a two-level LED light signature.
    put(new THREE.BoxGeometry(tailW*1.89,.155,.05),darkMat,0,tailTop*.765,rear-.01);
    for(const sx of [-1,1]){
      const x=sx*tailW*.59;
      put(new THREE.BoxGeometry(tailW*.64,.034,.052),tailMat,x,tailTop*.819,rear-.037);
      put(new THREE.BoxGeometry(tailW*.46,.018,.052),tailMat,x+sx*.068,tailTop*.744,rear-.037);
      put(new THREE.BoxGeometry(.046,.089,.061),tailMat,sx*tailW*.882,tailTop*.78,rear-.036);
      put(new THREE.BoxGeometry(.14,.032,.016),tailMat,sx*tailW*.79,.272,rear-.041);
      put(new THREE.BoxGeometry(.015,.102,.22),carbonMat,sx*tailW*.44,.153,rear);
      put(new THREE.BoxGeometry(.017,.117,.24),carbonMat,sx*tailW*.25,.151,rear);
    }
    if(shape.tail==='bar')put(new THREE.BoxGeometry(tailW*.62,.018,.05),tailMat,0,tailTop*.819,rear-.035);
    put(new THREE.BoxGeometry(.108,.029,.03),chromeMat,0,tailTop*.76,rear-.04);
    put(new THREE.BoxGeometry(.51,.131,.045),darkMat,0,tailTop*.51,rear-.027);
    const bits={F:[31,16,30,16,16],A:[14,17,31,17,17],S:[15,16,14,1,30],
      T:[31,4,4,4,4],I:[14,4,4,4,14],D:[30,17,17,17,30],R:[30,17,30,18,17]};
    const pixels=new Uint8Array(64*12*4);
    for(let y=0;y<12;y++)for(let x=0;x<64;x++){
      const row=Math.floor((10-y)/2),letter='FASTIDRIFT'[Math.floor((x-2)/6)];
      const mask=bits[letter]?.[row]||0;
      const lit=((mask<<((x-2)%6))&16)&&y!==0;
      pixels.set(lit?[225,244,247,255]:[12,19,32,255],(64*y+x)*4);
    }
    const plateTex=new THREE.DataTexture(pixels,64,12);
    plateTex.colorSpace=THREE.SRGBColorSpace;plateTex.magFilter=THREE.NearestFilter;plateTex.needsUpdate=true;
    const plateMat=new THREE.MeshBasicMaterial({map:plateTex,toneMapped:false});
    extraGeos.push(plateTex,plateMat);
    put(new THREE.PlaneGeometry(.48,.12),plateMat,0,tailTop*.51,rear-.051,[0,Math.PI,0]);

    // --- säleikkö, puskurit, helmat ----------------------------------------
    const gr = shape.grille;
    put(new THREE.BoxGeometry(noseW * gr.w * 2, gr.h * beltline, gr.horseshoe ? 0.07 : 0.06),
      darkMat, 0, beltline * gr.y, L / 2 + 0.005);
    for(let i=0;i<4;i++){
      put(new THREE.BoxGeometry(noseW*gr.w*1.88,.008,.015),carbonMat,0,beltline*(gr.y+gr.h*(i-1.5)*.212),L*.5+.039);
    }
    for(const sx of [-1,1]){
      put(new THREE.BoxGeometry(noseW*.225,.135,.052),darkMat,sx*noseW*.793,.22,L*.5+.001);
      put(new THREE.BoxGeometry(noseW*.16,.018,.022),headMat,sx*noseW*.785,.255,L*.5+.024);
    }
    if (gr.horseshoe) {
      // Hevosenkengän kaari kootaan kahdesta kromilistasta säleikön reunoille.
      for (const sx of [-1, 1]) {
        put(new THREE.BoxGeometry(0.09, gr.h * beltline * 1.15, 0.075), chromeMat,
          sx * noseW * gr.w, beltline * gr.y, L / 2 + 0.01);
      }
    }
    put(new THREE.BoxGeometry(noseW * 1.5, 0.13, 0.05), darkMat, 0, beltline * 0.16, L / 2 + 0.005);
    put(new THREE.BoxGeometry(noseW * 1.75, 0.035, 0.3), carbonMat, 0, 0.145, L / 2 - 0.24);
    for (const sx of [-1, 1]) {
      put(new THREE.BoxGeometry(0.06, 0.10, L * 0.42), carbonMat, sx * W * 0.44, 0.185, -zOff * 0.5);
    }
    put(new THREE.BoxGeometry(tailW * 1.6, 0.16, 0.28), carbonMat, 0, 0.20, -L / 2 + 0.09, [-0.25, 0, 0]);

    // --- siipi -------------------------------------------------------------
    const wingStart=shell.children.length;
    const deckY = bodyTopAt(0.04);
    if (shape.wing === 'gt') {
      put(new THREE.BoxGeometry(W * 1.0, 0.05, 0.40), carbonMat, 0, deckY + 0.46, -L / 2 + 0.30, [-0.17, 0, 0]);
      for (const sx of [-1, 1]) {
        put(new THREE.BoxGeometry(0.045, 0.44, 0.15), carbonMat, sx * W * 0.33, deckY + 0.24, -L / 2 + 0.32);
      }
    } else if (shape.wing === 'duck' || shape.wing === 'ducktail') {
      put(new THREE.BoxGeometry(tailW * 1.75, 0.045, 0.28), paintMat, 0, deckY + 0.06, -L / 2 + 0.20, [-0.3, 0, 0]);
    } else if (shape.wing === 'lip') {
      put(new THREE.BoxGeometry(tailW * 1.68, 0.035, 0.18), paintMat, 0, deckY + 0.02, -L / 2 + 0.15);
    }

    wing.push(...shell.children.slice(wingStart));
    // --- peilit ja pakoputket ----------------------------------------------
    for (const sx of [-1, 1]) {
      const mz = -L / 2 + L * (shape.cabin[1] - 0.10);
      put(new THREE.BoxGeometry(0.10, 0.03, 0.04), darkMat, sx * (W * 0.42), beltline + 0.07, mz);
      put(new THREE.BoxGeometry(0.15, 0.075, 0.09), paintMat, sx * (W * 0.485), beltline + 0.09, mz);
    }

    const pipeGeo = new THREE.CylinderGeometry(0.052, 0.06, 0.16, 12);
    extraGeos.push(pipeGeo);
    exhausts = [];
    const pipeX = shape.tail === 'bar' ? [0.16, 0.30] : [0.24];
    for (const sx of [-1, 1]) {
      for (const px of pipeX) {
        put(new THREE.CylinderGeometry(.044,.045,.024,16),darkMat,sx*W*px,.235,-L*.5-.084,[Math.PI/2,0,0]);
        const p = new THREE.Mesh(pipeGeo, chromeMat);
        p.rotation.x = Math.PI / 2;
        p.position.set(sx * W * px, 0.235, -L / 2 - 0.01);
        shell.add(p);
      }
      exhausts.push(new THREE.Vector3(sx * W * pipeX[0], 0.235, -L / 2 - 0.1 + zOff));
    }
  }

  // --- pyörät --------------------------------------------------------------
  const R = spec.wheelRadius;
  const wheels = [];
  const tireW = shape.formula ? 0.38 : Math.max(0.22, W * 0.135);
  // Annular tire, recessed brake disc and open spokes. A closed cylinder
  // would occlude the hub and brake disc even at a grazing angle.
  const tube=(points,n=40)=>new THREE.LatheGeometry(points.map(([r,y])=>new THREE.Vector2(r*R,y*tireW)),n);
  const tireGeo=tube([[.7,-.48],[.89,-.5],[.98,-.444],[1,-.38],[1,.38],[.98,.444],[.89,.5],[.7,.48],[.7,-.48]]);
  const rimGeo=tube([[.664,.50],[.66,.44],[.685,-.31],[.73,-.32],[.74,.47],[.718,.512],[.664,.50]]);
  const hubGeo = new THREE.CylinderGeometry(R * 0.18, R * 0.20, .046, 20);
  const spokeGeo = new THREE.BoxGeometry(.022, R*.60,.036);
  const discGeo = new THREE.CylinderGeometry(R * 0.60, R * 0.60, 0.028, 32);
  const caliperGeo = new THREE.BoxGeometry(0.058, R*.73, R*.23);
  extraGeos.push(tireGeo, rimGeo, hubGeo, spokeGeo, discGeo, caliperGeo);
  const spokePositions=[];
  const transform=new THREE.Matrix4(),rotation=new THREE.Quaternion();
  for(let j=0;j<10;j++){
    const a=2*Math.PI*j/10;
    rotation.setFromAxisAngle(new THREE.Vector3(1,0,0),a-.13);
    transform.compose(new THREE.Vector3(0,Math.cos(a)*R*.426,Math.sin(a)*R*.426),rotation,new THREE.Vector3(1,1,1));
    const pos=spokeGeo.getAttribute('position');
    for(const idx of spokeGeo.index.array){
      const v=new THREE.Vector3().fromBufferAttribute(pos,idx).applyMatrix4(transform);
      spokePositions.push(v.x,v.y,v.z);
    }
  }
  const spokes=new THREE.BufferGeometry();
  spokes.setAttribute('position',new THREE.Float32BufferAttribute(spokePositions,3));
  spokes.computeVertexNormals();extraGeos.push(spokes);
  for (let i=0;i<4;i++) {
    const sx=i%2===0?-1:1;
    const pivot=new THREE.Group(),spinner=new THREE.Group();
    function part(parent,geo,mat,depth,rotate=true){
      const mesh=new THREE.Mesh(geo,mat);mesh.position.x=sx*tireW*depth;
      if(rotate)mesh.rotation.z=-sx*Math.PI/2;
      parent.add(mesh);return mesh;
    }
    part(spinner,tireGeo,tireMat,0).castShadow=true;
    part(spinner,rimGeo,rimMat,.03);
    part(spinner,hubGeo,rimMat,.482);
    part(spinner,spokes,rimMat,.46,false);
    part(pivot,discGeo,discMat,.186);
    part(pivot,caliperGeo,caliperMat,.278,false).position.z=-R*.461;
    pivot.add(spinner);group.add(pivot);
    wheels.push({pivot,spinner});
  }
  // Diffuse tyre and underbody contact remains visible with shadow maps off.
  const shadowGeo=new THREE.PlaneGeometry(W*1.58,L*1.24);
  const shadowMat=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
    vertexShader:`varying vec2 p;
      void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p;
      void main(){vec2 a=abs(p);float v=length(max(a-vec2(.41,.57),0.)*vec2(2.27,2.7));
      gl_FragColor=vec4(.008,.01,.014,(1.-smoothstep(.23,1.,v))*.79);}`
  });
  const shadow=new THREE.Mesh(shadowGeo,shadowMat);shadow.rotation.x=-Math.PI*.5;shadow.position.y=.044;
  shadow.renderOrder=-5;group.add(shadow);extraGeos.push(shadowGeo,shadowMat);

  const systems=coachwork(shell,spec,shape,body,cabin,wing,paintMat,glassMat,darkMat,extraGeos);
  group.userData = {
    systems,shadow,
    paintMat, rimMat, tailMat, headMat, glassMat,
    wheels, exhausts, beltline,
    dispose() {
      systems.dispose();
      for (const g of extraGeos) if (g && g.dispose) g.dispose();
      [paintMat, glassMat, darkMat, carbonMat, chromeMat, rimMat, tireMat,
        headMat, tailMat, discMat, caliperMat].forEach((m) => m.dispose());
    }
  };
  return group;
}

function smoothstep(x) {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
}

// Kytkee auton mallin fysiikan tilaan: pyörien paikat, ohjauskulma, pyörintä ja korin kallistus.
export function syncCarModel(model, vehicle, dt) {
  const spec = vehicle.spec;
  const ud = model.userData;
  ud.systems.update(vehicle);
  model.position.set(vehicle.x, vehicle.y, vehicle.z);
  model.rotation.set(vehicle.pitch, vehicle.yaw, vehicle.roll,'YXZ');
  ud.shadow.rotation.set(-Math.PI*.5-vehicle.pitch,0,-vehicle.roll,'ZXY');

  for (let i = 0; i < 4; i++) {
    const w = vehicle.wheels[i];
    const m = ud.wheels[i];
    // Jousen puristus näkyy pyörän pystysuuntaisena liikkeenä koriin nähden.
    const travel = (1 - w.compression) * 0.06;
    m.pivot.position.set(w.px, spec.wheelRadius + travel, w.pz);
    m.pivot.rotation.y = w.steer;
    m.pivot.rotation.z = -w.camber+w.arm*Math.sign(w.px)*0.63;
    m.spinner.rotation.x = w.spin;
  }

  ud.headMat.emissiveIntensity=vehicle.components.lamps?2.45:.08;
  const braking = vehicle.brakeLight ? 3.9 : vehicle.components.lamps ? 1.6 : .88;
  ud.tailMat.emissiveIntensity += (braking - ud.tailMat.emissiveIntensity) * Math.min(1, dt * 14);
}
