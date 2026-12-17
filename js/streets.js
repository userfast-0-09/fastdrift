import * as T from '../vendor/three.module.min.js';

function image(w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
function map(c){
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
  t.wrapS=t.wrapT=T.RepeatWrapping;
  return t;
}
// Albedo, curtain walls and warm windows share their UVs. Only windows emit.
export function facade(k,night,disposables){
  const glass=image(512,512),lighting=image(512,512);
  const c=glass.getContext('2d'),e=lighting.getContext('2d');
  let seed=501+k;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  e.fillStyle='black';e.fillRect(0,0,512,512);
  const base=['#354455','#796652','#434151'][k];
  c.fillStyle=base;c.fillRect(0,0,512,512);
  for(let y=0;y<512;y+=32){
    const deck=y===480;
    const floor=rand();
    c.fillStyle='#182331';c.fillRect(0,y,512,3);
    c.fillStyle='#b8a594';c.fillRect(0,y+3,512,1);
    for(let x=0;x<512;x+=16){
      const on=rand()<(night?.42:.185)*(floor>.93?.3:1);
      const tint=on?(rand()>.21?'#ffcd85':'#bde6ff'):night?'#122239':['#23405d','#384a55','#31394e'][k];
      c.fillStyle=tint;c.fillRect(x+1,y+5,14,24);
      c.fillStyle=on?'#2f1e336e':'#cddfff21';c.fillRect(x+1,y+5,14,rand()*13);
      c.fillStyle='#18213180';c.fillRect(x+1,y+25,14,4);
      if(on){
        e.fillStyle=tint;e.fillRect(x+1,y+6,14,19);
        e.fillStyle='#2e2740';e.fillRect(x+2,y+22,rand()*13,4);
      }
      if(x%64===0){
        c.fillStyle='#90b1cb';c.fillRect(x,y,1,32);
      }
      if(deck&&x%128===0){
        const color=['#74ddff','#ff7b51','#ff4266'][k];
        c.fillStyle=color;e.fillStyle=color;
        c.fillRect(x,y+3,96,4);e.fillRect(x,y+3,96,4);
      }
    }
  }
  const albedo=map(glass),glow=map(lighting);
  const mat=new T.MeshStandardMaterial({map:albedo,emissiveMap:glow,emissive:0xffffff,
    emissiveIntensity:night?1.38:.49,metalness:.41,roughness:.265,envMapIntensity:.97});
  disposables.push(mat,albedo,glow);
  return mat;
}

// Curved fronds with individual alpha-cut leaflets. Reuse a single mesh.
export function frond(){
  const c=image(256,128),g=c.getContext('2d');
  g.strokeStyle='#6b833e';g.lineWidth=4;g.beginPath();g.moveTo(0,64);g.lineTo(252,64);g.stroke();
  for(let side of [-1,1]){
    for(let i=0;i<55;i++){
      const u=i/55,x=3+238*u;
      const len=(8+46*Math.sin(Math.PI*Math.pow(u,.74)))*(.9+.1*Math.sin(i*17));
      g.fillStyle=['#486735','#2c5532','#56733b','#758b40'][i%4];
      g.beginPath();g.moveTo(x,64);g.quadraticCurveTo(x+13,64+len*side*.78,Math.min(255,x+len*.74),64+side*len);
      g.quadraticCurveTo(x+16,64+side*len*.62,x+6,64);g.fill();
    }
  }
  const geo=new T.PlaneGeometry(1,1,5,1),p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    const u=p.getX(i)+.5;
    p.setXYZ(i,3.8*u,1.04*Math.sin(Math.PI*u)-.8*u,p.getY(i)*1.88);
  }
  geo.computeVertexNormals();
  const tex=map(c);
  const mat=new T.MeshStandardMaterial({map:tex,roughness:.84,side:T.DoubleSide,alphaTest:.45});
  return {geo,mat,tex};
}

export function lights(city){
  const night=city.def.env==='rainy';
  const posts=[];
  const place=(x,z,angle)=>{
    if(!city.onRoadway(x,z,1.24))posts.push([x,z,angle]);
  };
  city.xs.forEach((x,i)=>{
    for(let z=city.minZ+15;z<city.maxZ;z+=34) for(let d of [-1,1])
      place(x+d*(city.halfV(i)+1.62),z,-d*Math.PI*.5);
  });
  city.zs.forEach((z,i)=>{
    for(let x=city.minX+17;x<city.maxX;x+=37)for(let d of [-1,1])
      place(x,z+d*(city.halfH(i)+1.62),d>0?Math.PI:0);
  });
  const piece=(geo,mat,dy,dz)=>{
    const mesh=new T.InstancedMesh(geo,mat,posts.length),obj=new T.Object3D();
    for(let i=0;i<posts.length;i++){
      const [x,z,a]=posts[i];obj.position.set(x+Math.sin(a)*dz,dy,z+Math.cos(a)*dz);obj.rotation.y=a;
      obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;
    city.group.add(mesh);city.disposables.push(mesh,geo,mat);
  };
  piece(new T.CylinderGeometry(.048,.108,7.3,6),new T.MeshStandardMaterial({color:0x273342}),3.65,0);
  piece(new T.BoxGeometry(.14,.11,2.4),new T.MeshStandardMaterial({color:0x34445b}),7.24,1.19);
  piece(new T.BoxGeometry(.35,.115,1.26),new T.MeshBasicMaterial({color:new T.Color(3.9,2.15,.84)}),7.15,2.24);
  if(night){
    const c=image(64,64),g=c.getContext('2d');
    const falloff=g.createRadialGradient(32,32,1,32,32,32);
    falloff.addColorStop(0,'#ffb55fbf');falloff.addColorStop(.21,'#ff994986');falloff.addColorStop(1,'#ff893100');
    g.fillStyle=falloff;g.fillRect(0,0,64,64);
    const tex=map(c);city.disposables.push(tex);
    const pool=new T.PlaneGeometry(9.5,16);pool.rotateX(-Math.PI/2);
    piece(pool,new T.MeshBasicMaterial({map:tex,transparent:true,opacity:.46,blending:T.AdditiveBlending,depthWrite:false}),.032,3.72);
  }
}
