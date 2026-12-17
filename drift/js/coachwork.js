import * as T from '../vendor/three.module.min.js';
import {finish} from './finish.js?v=81';

const ease = t => { t=Math.min(1,Math.max(0,t)); return t*t*(3-2*t); };

// Each original triangle belongs to exactly one rigid panel. Split indices
// along the generated section rings and retain the original smooth normals.
function separate(shell,mesh,pick,rig,geos,skins) {
  const geo=mesh.geometry, pos=geo.attributes.position, indices=geo.index.array;
  const batches=new Map();
  for(const g of geo.groups) {
    for(let i=g.start;i<g.start+g.count;i+=3) {
      const a=indices[i],b=indices[i+1],c=indices[i+2];
      const x=(pos.getX(a)+pos.getX(b)+pos.getX(c))/3;
      const y=(pos.getY(a)+pos.getY(b)+pos.getY(c))/3;
      const z=(pos.getZ(a)+pos.getZ(b)+pos.getZ(c))/3;
      const key=pick(x,y,z,g.materialIndex);
      if(!batches.has(key)) batches.set(key,[[],[],[]]);
      batches.get(key)[g.materialIndex].push(a,b,c);
    }
  }
  shell.remove(mesh);
  for(const [name,parts] of batches) {
    const bone=rig[name]||shell;
    const origin=bone===shell?new T.Vector3():bone.position;
    const sub=new T.BufferGeometry();
    sub.setAttribute('position',pos.clone());
    sub.setAttribute('normal',geo.attributes.normal.clone());
    const idx=[];
    parts.forEach((batch,j)=>{
      if(batch.length)sub.addGroup(idx.length,batch.length,j);
      idx.push(...batch);
    });
    sub.setIndex(idx);geos.push(sub);
    const panel=new T.Mesh(sub,mesh.material);
    panel.position.copy(origin).multiplyScalar(-1);
    panel.castShadow=true;panel.name=name;
    bone.add(panel);
    skins.push({sub,base:pos.array.slice()});
  }
}

export function coachwork(shell,spec,shape,body,cabin,wing,paint,glass,trim,geos){
  const {width:W,length:L,height:H}=spec.body;
  const updateFinish=finish(paint,glass,spec);
  const rig={},skins=[],signals=[],blades=[],mats=[];
  function joint(name,x,y,z) {
    const bone=new T.Bone();
    bone.name=name;bone.position.set(x,y,z);
    bone.userData.rest=bone.position.clone();
    shell.add(bone);rig[name]=bone;return bone;
  }
  function box(parent,mat,x,y,z,w,h,d){
    const geometry=new T.BoxGeometry(w,h,d);
    geos.push(geometry);
    const mesh=new T.Mesh(geometry,mat);
    mesh.position.set(x,y,z);parent.add(mesh);return mesh;
  }
  if(!body){
    const tub=shell.children[0].geometry;
    skins.push({sub:tub,base:tub.attributes.position.array.slice()});
    for(const mesh of wing)mesh.userData.stowed=mesh.position.clone();
  }
  if(body) {
    const front=(shape.cabin[1]-.5)*L, back=(shape.cabin[0]-.5)*L;
    const cut=(shape.roof[1]-.5)*L;
    const r=(shape.roof[0]-.5)*L;
    joint('bonnet',0,H*.54,front);
    joint('boot',0,H*.54,back);
    joint('doorL',W*.46,H*.38,cut);
    joint('doorR',-W*.46,H*.38,cut);
    joint('roof',0,H*.82,r);
    joint('rearGlass',0,H*.56,back);
    const door=(x,y,z)=>Math.abs(x)>W*.34 && z>r && z<cut && y>.245 ? (x>0?'doorL':'doorR'):'fixed';
    separate(shell,body,(x,y,z)=>{
      if(y>H*.415 && Math.abs(x)<.407*W) {
        if(z>front && z<L*.475)return 'bonnet';
        if(z<back && z>-L*.475)return 'boot';
      }
      return door(x,y,z);
    },rig,geos,skins);
    separate(shell,cabin,(x,y,z,mat)=>{
      if(z>cut) return 'fixed';
      if(z<r)return 'rearGlass';
      if(mat===2 || y>.87*H)return 'roof';
      return door(x,y,z);
    },rig,geos,skins);
    for(const side of [-1,1]) {
      const doorBone=side>0?rig.doorL:rig.doorR;
      box(doorBone,trim,side*.02,.055,-.44,.023,.04,.17);
      box(shell,trim,side*.20*W,.625*H,-.055*L,.26*W,.41*H,.14).rotation.x=-.19;
      box(shell,trim,side*.20*W,.82*H,-.066*L,.16*W,.13*H,.125);
      const led=new T.MeshBasicMaterial({color:0xff8a0d,toneMapped:false});mats.push(led);
      const bulbs=[-1,1].map(s=>box(shell,led,side*W*.365,H*.38,s*(L*.5+.047),W*.098,.055,.034));
      bulbs.forEach(m=>m.visible=false);
      signals.push({side,bulbs});
      const wiper=joint('blade'+side,side*W*.20,H*.675,front-.022);
      const pole=box(wiper,trim,W*.137,0,0,W*.274,.014,.017);
      pole.rotation.z=.02;
      blades.push(wiper);
    }
    box(shell,trim,0,H*.385,0,W*.74,H*.115,L*.61);
    for(const mesh of wing) {
      const p=mesh.position.clone(); mesh.userData.stowed=p;
    }
  }
  // Body-fixed accessories inherit the permanent displacement of their zone.
  const mounts=shell.children.filter(o=>o.isMesh&&!o.name&&!wing.includes(o)&&
      Math.abs(o.position.z)>.34*L).map(mesh=>({mesh,base:mesh.position.clone()}));
  let prev=-1,epoch=-1;
  function damage(b){
    for(const {sub,base} of skins){
      const attr=sub.attributes.position;
      for(let i=0;i<attr.count;i++){
        const x=base[3*i],y=base[3*i+1],z=base[3*i+2];
        const crush=(z>0?b.nose:b.tail)*ease((Math.abs(z)/L-.245)*4);
        const dent=(x>0?b.right:b.left)*ease((Math.abs(x)/W-.25)*4)*Math.exp(-z*z*.42);
        const fold=Math.sin(z*30+y*22)*crush;
        attr.setXYZ(i,x-Math.sign(x)*dent+.095*fold,y+.23*Math.abs(fold),z-Math.sign(z)*crush);
      }
      attr.needsUpdate=true;
      if(b.energy>0)sub.computeVertexNormals();
      else sub.attributes.normal.copyArray(sub.userData.restNormals);
      sub.attributes.normal.needsUpdate=true;sub.computeBoundingSphere();
    }
    for(const {mesh,base} of mounts){
      mesh.position.copy(base);mesh.position.z-=Math.sign(base.z)*(base.z>0?b.nose:b.tail);
    }
  }
  for(const {sub} of skins)sub.userData.restNormals=sub.attributes.normal.array.slice();
  return {
    update(v){
      updateFinish(v);
      const b=v.components;
      if(prev!==v.crashId || epoch!==v.resetId){damage(b);prev=v.crashId;epoch=v.resetId;}
      if(!body){
        for(const m of wing)m.rotation.x=-.30-.36*b.spoiler;
        return;
      }
      rig.doorL.rotation.y=-ease(b.doorL)*1.08;rig.doorR.rotation.y=ease(b.doorR)*1.08;
      rig.bonnet.rotation.x=-ease(b.bonnet)*1.07-.25*b.nose;
      rig.boot.rotation.x=ease(b.boot)*1.12+.22*b.tail;
      const up=ease(b.roof/.42), down=ease((b.roof-.36)/.64);
      rig.roof.position.copy(rig.roof.userData.rest);
      rig.roof.position.z-=L*.255*ease(b.roof);
      rig.roof.position.y+=.23*up-(H*.51+.23)*down;
      rig.roof.rotation.x=.42*Math.sin(Math.PI*b.roof);
      rig.rearGlass.rotation.x=1.48*up;
      rig.rearGlass.position.y=rig.rearGlass.userData.rest.y-H*.17*down;
      for(const blade of blades){
        blade.rotation.order='XYZ';blade.rotation.x=-.72;blade.rotation.z=.04+b.sweep*1.27;
      }
      for(const m of wing){
        const p=m.userData.stowed;
        m.position.y=p.y+.14*b.spoiler;
        m.position.z=p.z+b.tail;
        if(m.geometry.parameters.width>W*.4)m.rotation.x=-.11-.48*b.spoiler;
        else m.scale.y=1+.38*b.spoiler;
      }
      for(const {side,bulbs} of signals)
        for(const m of bulbs)m.visible=!!(b.turn&(side>0?1:2))&&v.elapsed%0.72<.36;
    },
    dispose(){for(const mat of mats)mat.dispose();}
  };
}
