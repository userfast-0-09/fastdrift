// CPU path for browsers without WebGL2. Use the same meshes, cameras, simulation
// and projected depth as the main renderer. No remote texture or driver needed.
import * as T from '../vendor/three.module.min.js';

function canvas(){return document.createElement('canvas');}
const cache=new WeakMap();
function texture(map){
  if(!map)return null;
  if(cache.has(map))return cache.get(map);
  const c=map.image;
  const data=ArrayBuffer.isView(c?.data)?c.data:c?.getContext?.('2d')?.getImageData(0,0,c.width,c.height).data;
  const t=data?{data,w:c.width,h:c.height,x:map.repeat.x,y:map.repeat.y*(map.flipY?-1:1)}:null;
  cache.set(map,t);return t;
}
const solid={r:1,g:1,b:1};
const temp=new T.Color(),inst=new T.Matrix4(),mv=new T.Matrix4(),norm=new T.Matrix3();
const f=new T.Frustum(),ball=new T.Sphere(),pv=new T.Matrix4();
const stride=10;
const interp=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t);
const clipNear=.19;
function project(p,ox,oy,l){
  const z=1/p[2];p[0]=ox+p[0]*z*l;p[1]=oy-p[1]*z*l;p[2]=z;
  p[6]*=z;p[7]*=z;return p;
}
// Gouraud interpolation for view-dependent highlights. UV coordinates and
// depth use reciprocal z. Triangles crossing the near plane are clipped first.
function triangle(b,a,d,e,t,alpha){
  const ax=a[0],ay=a[1],dx=d[0]-ax,dy=d[1]-ay,ex=e[0]-ax,ey=e[1]-ay;
  const area=dx*ey-dy*ex;
  if(Math.abs(area)<.12)return;
  const W=b.w,H=b.h;
  const x0=Math.max(0,Math.floor(Math.min(ax,d[0],e[0]))),x1=Math.min(W-1,Math.ceil(Math.max(ax,d[0],e[0])));
  const y0=Math.max(0,Math.floor(Math.min(ay,d[1],e[1]))),y1=Math.min(H-1,Math.ceil(Math.max(ay,d[1],e[1])));
  if(x1<x0||y1<y0)return;
  const ux=ey/area,uy=-ex/area,vx=-dy/area,vy=dx/area;
  const col=b.pixels, depth=b.depth;
  for(let y=y0;y<=y1;y++){
    let u=(x0+.5-ax)*ux+(y+.5-ay)*uy,v=(x0+.5-ax)*vx+(y+.5-ay)*vy;
    for(let x=x0,i=y*W+x;x<=x1;x++,i++,u+=ux,v+=vx){
      const w=1-u-v;
      if(u<-.00001||v<-.00001||w<-.00001)continue;
      const z=a[2]*w+d[2]*u+e[2]*v;
      if(z<=depth[i])continue;
      let r=a[3]*w+d[3]*u+e[3]*v,g=a[4]*w+d[4]*u+e[4]*v,h=a[5]*w+d[5]*u+e[5]*v;
      let opacity=alpha;
      if(t){
        const tx=(a[6]*w+d[6]*u+e[6]*v)*t.x/z,ty=(a[7]*w+d[7]*u+e[7]*v)*t.y/z;
        const j=4*(Math.floor((ty-Math.floor(ty))*t.h)*t.w+Math.floor((tx-Math.floor(tx))*t.w));
        if(t.data[j+3]<45)continue;
        r*=t.data[j]/255;g*=t.data[j+1]/255;h*=t.data[j+2]/255;
        opacity*=t.data[j+3]/255;
      }
      const k=i*4;
      if(opacity<1 && col[k+3]){
        r=r*opacity+(1-opacity)*col[k];g=g*opacity+(1-opacity)*col[k+1];h=h*opacity+(1-opacity)*col[k+2];
      }
      const haze=Math.min(.91,Math.max(0,(1/z-38)/210));
      col[k]=r+(b.fog[0]-r)*haze;col[k+1]=g+(b.fog[1]-g)*haze;col[k+2]=h+(b.fog[2]-h)*haze;
      col[k+3]=255;depth[i]=z;
    }
  }
}

export class LightView {
  constructor(target){
    this.canvas=target;this.ctx=target.getContext('2d',{alpha:false});
    this.surface=canvas();this.out=this.surface.getContext('2d');
    this.w=0;this.h=0;
    this.verts=Array.from({length:4096},()=>new Float64Array(stride));
    this.fog=[216,155,140];
  }
  resize(w,h,ratio){
    const scale=Math.min(ratio,1152/w,810/h);
    this.canvas.width=Math.round(w*scale);this.canvas.height=Math.round(h*scale);
  }
  buffer(w,h){
    if(w===this.w&&h===this.h)return;
    this.w=this.surface.width=w;this.h=this.surface.height=h;
    this.depth=new Float32Array(w*h);this.image=this.out.createImageData(w,h);this.pixels=this.image.data;
  }
  batch(m,matrix,mat,start,end,tint,car){
    const g=m.geometry, pos=g.attributes.position,ns=g.attributes.normal,uv=g.attributes.uv;
    const ids=g.index?.array;
    if(!mat||!pos||mat.isShaderMaterial||mat.visible===false)return;
    const t=texture(mat.map);
    const color=mat.color||solid,light=mat.emissiveIntensity||0,em=mat.emissiveMap?null:mat.emissive;
    const r=255*Math.sqrt(Math.max(0,color.r*tint.r)),green=255*Math.sqrt(Math.max(0,color.g*tint.g)),blue=255*Math.sqrt(Math.max(0,color.b*tint.b));
    const paint=mat===car?.paintMat,glass=mat===car?.glassMat;
    const lit=mat.isMeshBasicMaterial,polished=paint||glass||mat===car?.rimMat;
    const P=mv.multiplyMatrices(this.camera.matrixWorldInverse,matrix).elements,N=norm.getNormalMatrix(mv).elements;
    const stamp=++this.stamp;
    const ox=this.ox,oy=this.oy,l=this.l;
    while(this.verts.length<pos.count)this.verts.push(new Float64Array(stride));
    const vertex=(i)=>{
      const p=this.verts[i];
      if(p[8]===stamp)return p;
      p[8]=stamp;
      const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
      p[0]=P[0]*x+P[4]*y+P[8]*z+P[12];p[1]=P[1]*x+P[5]*y+P[9]*z+P[13];p[2]=-(P[2]*x+P[6]*y+P[10]*z+P[14]);
      const a=ns?ns.getX(i):0,b=ns?ns.getY(i):1,c=ns?ns.getZ(i):0;
      let nx=a*N[0]+b*N[3]+c*N[6],ny=a*N[1]+b*N[4]+c*N[7],nz=a*N[2]+b*N[5]+c*N[8];
      const inv=1/Math.sqrt(nx*nx+ny*ny+nz*nz+.000001);
      nx*=inv;ny*=inv;nz*=inv;
      const diffuse=Math.max(0,-nx*.54+ny*.74+nz*.4);
      const k=mat.emissiveMap?1.06:lit?1:(.57+.56*diffuse+.13*ny)*(car?1:this.env);
      let shine=0,rim=0;
      if(polished){
        const reflected=2*ny*Math.abs(nz);
        const band=Math.max(0,1-Math.abs(reflected-.34)*6.5);
        shine=(glass?42:25)*Math.max(0,ny)+band*band*(glass?46:65)+90*Math.pow(Math.max(0,-nx*.37+ny*.50+nz*.78),32);
        rim=65*Math.pow(1-Math.min(1,Math.abs(nz)),3);
      }
      p[3]=r*k+shine+rim+(em?em.r*200*light:0);
      p[4]=green*k+shine*1.04+rim*.61+(em?em.g*200*light:0);
      p[5]=blue*k+shine*1.18+rim*.28+(em?em.b*200*light:0);
      p[6]=uv?uv.getX(i):0;p[7]=uv?uv.getY(i):0;
      p[9]=p[2];if(p[2]>=clipNear)project(p,ox,oy,l);
      return p;
    };
    const alpha=glass?1:mat.opacity;
    for(let j=start;j<end;j+=3){
      const a=vertex(ids?ids[j]:j),b=vertex(ids?ids[j+1]:j+1),c=vertex(ids?ids[j+2]:j+2);
      if(Math.min(a[9],b[9],c[9])>=clipNear){
        if(mat.side===0 && (b[0]-a[0])*(c[1]-a[1])>(b[1]-a[1])*(c[0]-a[0]))continue;
        triangle(this,a,b,c,t,alpha);
      }else if(Math.max(a[9],b[9],c[9])>=clipNear){
        const strip=[];let last=c;
        for(const v of [a,b,c]){
          if((last[9]>=clipNear)!==(v[9]>=clipNear)){
            const near=v[9]<clipNear?v:last,far=(near===v?last:v).slice(),z=far[9];
            far[0]=(far[0]-ox)*z/l;far[1]=(oy-far[1])*z/l;far[2]=z;far[6]*=z;far[7]*=z;
            strip.push(project(interp(near,far,(clipNear-near[9])/(z-near[9])),ox,oy,l));
          }
          if(v[9]>=clipNear)strip.push(v);last=v;
        }
        for(let i=2;i<strip.length;i++)triangle(this,strip[0],strip[i-1],strip[i],t,alpha);
      }
    }
  }
  draw(root,car){
    root.updateMatrixWorld(true);
    root.traverseVisible(m=>{
      if(!m.isMesh||m.material.isShaderMaterial||m.geometry.type==='SphereGeometry'&&m.geometry.parameters.radius>200)return;
      const g=m.geometry;
      if(!g.boundingSphere)g.computeBoundingSphere();
      const n=m.isInstancedMesh?m.count:1;
      for(let i=0;i<n;++i){
        let matrix=m.matrixWorld,tint=solid;
        if(m.isInstancedMesh){
          m.getMatrixAt(i,inst);inst.premultiply(matrix);matrix=inst;
          if(m.instanceColor){m.getColorAt(i,temp);tint=temp;}
        }
        ball.copy(g.boundingSphere).applyMatrix4(matrix);
        if(!f.intersectsSphere(ball)||ball.center.distanceTo(this.camera.position)>155+ball.radius)continue;
        if(!car && ball.radius<1.6 && ball.center.distanceTo(this.camera.position)>82)continue;
        if(Array.isArray(m.material)){
          for(const q of g.groups)this.batch(m,matrix,m.material[q.materialIndex],q.start,q.start+q.count,tint,car);
        }else this.batch(m,matrix,m.material,0,g.index?.count||g.attributes.position.count,tint,car);
      }
    });
  }
  render(game){
    const studio=game.view==='showroom',cam=this.camera=game.camera,ctx=this.ctx;
    const W=this.canvas.width,H=this.canvas.height;
    const ratio=studio?1:Math.min(1,(game.state.settings.quality==='low'?440:game.state.settings.quality==='medium'?528:646)/W);
    this.buffer(Math.max(1,Math.round(W*ratio)),Math.max(1,Math.round(H*ratio)));
    this.depth.fill(0);this.pixels.fill(0);this.stamp??=1;
    cam.updateMatrixWorld(true);pv.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);f.setFromProjectionMatrix(pv);
    const m=cam.projectionMatrix.elements;
    this.ox=(1-m[8])*.5*this.w;this.oy=(1+m[9])*.5*this.h;this.l=m[5]*.5*this.h;
    const model=studio?game.showroomModel:game.carModel;
    const v=game.vehicle;
    if(studio){
      ctx.drawImage(game.backdrop,0,0,W,H);
      const g=ctx.createRadialGradient(0,0,0,0,0,1);
      g.addColorStop(0,'#000000f5');g.addColorStop(.63,'#010613d4');g.addColorStop(1,'#01061300');
      ctx.save();ctx.translate(this.ox,this.oy+this.l*.71/cam.position.length());
      ctx.scale(this.l*3.1/cam.position.length(),this.l*.47/cam.position.length());ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
    }else{
      const night=game.world.def.env==='night',rain=v.components.water;
      this.fog=night?[45,59,86]:[193-100*rain,164-66*rain,153-36*rain];this.env=night?.74:1-.23*rain;
      const sky=ctx.createLinearGradient(0,0,0,H);
      sky.addColorStop(0,night?'#050d23':rain>.4?'#243c5a':'#367baf');sky.addColorStop(.43,'rgb('+this.fog.join(',')+')');sky.addColorStop(1,'#263039');
      ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
      this.draw(game.track.group,null);
      // Mirror the light field above the horizon across the road in wet weather.
      if(rain>.025){
        const W=this.w,H=this.h,L=this.pixels;
        const horizon=Math.floor(H*(game.state.settings.camera==='hood'?.49:.395));
        for(let y=horizon+1;y<H;y++){
          const yf=2*horizon-y;
          if(yf<=0)break;
          const amount=rain*.27*yf/horizon;
          for(let x=0;x<W;x++){
            const to=y*W+x;
            if(this.depth[to]<(y-horizon)*.39/H)continue;
            const source=4*(yf*W+Math.min(W-1,Math.max(0,x+Math.round(3*Math.sin(y*71.36+x*.48)))));
            if(L[source+3])for(let q=0;q<3;q++)L[to*4+q]+=L[source+q]*amount;
          }
        }
      }
    }
    if(studio || game.state.settings.camera!=='hood')this.draw(model,model.userData);
    this.out.putImageData(this.image,0,0);
    if(studio){
      const base=this.oy+this.l*.76/cam.position.length();
      ctx.save();ctx.translate(0,base*1.7);ctx.scale(1,-.70);ctx.globalAlpha=.14;ctx.drawImage(this.surface,0,0);ctx.restore();
    }
    ctx.drawImage(this.surface,0,0,W,H);
    if(!studio && v.rain){
      ctx.strokeStyle='#d2ebff60';ctx.lineWidth=1;ctx.beginPath();
      for(let k=0;k<260;k++){
        const x=(k*537.17+W+v.elapsed*53)%W,y=(k*145.583+v.elapsed*(490+k%11*50))%H;
        ctx.moveTo(x,y);ctx.lineTo(x+2,y+7+k%10);
      }
      ctx.stroke();
    }
  }
}
