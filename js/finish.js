import * as T from '../vendor/three.module.min.js';

const surface = /*glsl*/`
varying vec3 fdPos;
uniform vec4 fdFilm; // wet film, accumulated soil, salt, clock
uniform vec4 fdFlow; // integrated movement in paint.xy and glass.zw coordinates
uniform vec4 fdScreen; // wiper phase, glazing damage, height, width
uniform vec4 fdWheels;
uniform samplerCube fdLocalScene;
uniform float fdReflection;
float fdHash(vec2 p) {
  vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
vec3 fdDew(vec2 uv) {
  vec2 q=uv*29.;
  vec2 id=floor(q);
  float r=fdHash(id);
  vec2 p=fract(q)-.24-.52*vec2(r,fdHash(id+23.));
  p.y*=.64;
  float drop=(1.-smoothstep(.055,.175,length(p)))*step(r,fdFilm.x);
  float tail=(1.-smoothstep(.01,.054,abs(p.x)))*smoothstep(.01,.32,p.y)*step(r,fdFilm.x*.56);
  return vec3(p*drop*2.7+vec2(p.x*tail,0.),drop+tail*.42);
}
vec3 fdRipple(vec3 n,vec2 slopes) {
  vec3 u=normalize(cross(n,abs(n.y)<.96?vec3(0,1,0):vec3(1,0,0)));
  return normalize(n+slopes.x*u+slopes.y*cross(u,n));
}
`;
const pigment = /*glsl*/`
vec3 fdV=normalize(vViewPosition);
vec3 fdT=refract(-fdV,normal,1./1.5);
float fdPath=.000065/max(.2,abs(dot(fdT,normal)));
vec2 fdUV=vec2(fdPos.x+fdPos.z*.71,fdPos.y+fdPos.z*.41);
vec2 fdFlake=(fdUV+fdPath*fdT.xy)*460.;
float fdSeed=fdHash(floor(fdFlake));
float fdFade=1.-smoothstep(.65,3.,length(fwidth(fdFlake))*.12);
vec2 fdJitter=vec2(fdSeed,fdHash(floor(fdFlake)+13.))-.5;
vec3 fdMetal=fdRipple(normal,fdJitter*.24);
float fdGlint=0.;
#if NUM_DIR_LIGHTS > 0
  vec3 fdH=normalize(fdV+directionalLights[0].direction);
  fdGlint=pow(max(0.,dot(fdMetal,fdH)),270.)*fdFade*step(.69,fdSeed);
#endif
normal=normalize(mix(normal,fdMetal,fdFade*.62));
vec3 fdPigment=diffuseColor.rgb;
diffuseColor.rgb*=exp(-(1.-fdPigment)*fdPath*680.);
diffuseColor.rgb+=vec3(fdGlint*.38);
float fdArc=length(fdUV*2.6-vec2(.31,.24));
float fdScratch=pow(.5+.5*cos(fdArc*1480.+fdHash(vec2(floor(fdArc*63.)))*35.),19.);
fdScratch*=1.-smoothstep(.0008,.003,fwidth(fdArc));
vec3 fdDrops=fdDew(fdUV-fdFlow.xy);
float fdW=fdFilm.x;
float fdDist=length(vec2(abs(fdPos.z)-fdWheels.x,fdPos.y-.31));
float fdSplash=(1.-smoothstep(.14,1.08,fdDist))*(1.-smoothstep(.15,.98,fdPos.y));
float fdSand=fdHash(floor(fdUV*155.))*.28+fdHash(floor(fdUV*17.))*.18;
float fdMask=smoothstep(.15,.54,(fdFilm.y+fdFilm.z)*(.12+fdSplash*1.65)+fdSand*.53);
fdMask*=smoothstep(.0,.08,fdFilm.y+fdFilm.z);
vec3 fdMud=mix(vec3(.092,.048,.021),vec3(.52,.51,.46),fdFilm.z/max(.001,fdFilm.y+fdFilm.z));
diffuseColor.rgb=mix(diffuseColor.rgb,fdMud*(.7+fdSand),fdMask);
roughnessFactor=mix(roughnessFactor,.88,fdMask);
metalnessFactor*=1.-fdMask;
#ifdef USE_CLEARCOAT
 clearcoatNormal=fdRipple(clearcoatNormal,fdDrops.xy*.78+fdScratch*.035*vec2(1.,-.7));
#endif
`;
const glass = /*glsl*/`
vec2 fdUv=vec2(fdPos.x/fdScreen.w+.5,(fdPos.y/fdScreen.z-.54)*2.12);
float fdClean=0.;
if(fdPos.z>0. && fdScreen.x>=0.) {
  for(int i=0;i<2;++i){
    vec2 dp=fdUv-vec2(.29+.42*float(i),.03);
    dp.x*=2.6;
    float a=atan(dp.y,dp.x);
    float last=.04+1.27*(.5-.5*cos(6.283185307*fdScreen.x));
    float behind=fdScreen.x<.5?last-a:a-last;
    fdClean=max(fdClean,step(.02,a)*step(a,1.41)*step(length(dp),.97)*step(0.,behind)*exp(-behind*1.7));
  }
}
vec2 fdP=vec2(fdPos.x+fdPos.z*.33,fdPos.y)-fdFlow.zw;
vec3 fdWater=fdDew(fdP);
fdWater*=(1.-fdClean);
normal=fdRipple(normal,fdWater.xy);
roughnessFactor+=.09*fdWater.z;
vec2 fdCr=fdUv-vec2(.4,.55);
float fdRay=atan(fdCr.y,fdCr.x)*12.;
float fdFracture=1.-smoothstep(.006,.026,abs(sin(fdRay+sin(54.*length(fdCr))*.32))*length(fdCr));
float fdCrack=fdFracture*smoothstep(.03,.4,fdScreen.y)*(1.-smoothstep(.12,.75,length(fdCr)));
diffuseColor.rgb+=vec3(fdCrack*.54+fdWater.z*.12);
diffuseColor.a=clamp(diffuseColor.a+fdCrack*.4+fdWater.z*.22,0.,1.);
`;

export function finish(paint, windows, spec) {
  const film = new T.Vector4(), flow = new T.Vector4(), screen = new T.Vector4(0,0,spec.body.height,spec.body.width);
  film.set(0,0,0,0);
  const axles = new T.Vector4(spec.wheelbase*.5,0,0,0);
  const localScene={value:null},reflection={value:0};
  paint.userData.localScene=localScene;
  paint.userData.reflection=reflection;
  function patch(mat,isPaint) {
    mat.customProgramCacheKey=()=>isPaint?'fd-paint-8':'fd-glazing-8';
    mat.onBeforeCompile=s=>{
      Object.assign(s.uniforms,{fdLocalScene:localScene,fdReflection:reflection,fdFilm:{value:film},fdFlow:{value:flow},fdScreen:{value:screen},fdWheels:{value:axles}});
      s.vertexShader='varying vec3 fdPos;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfdPos=position;');
      s.fragmentShader=surface+s.fragmentShader.replace('#include <clearcoat_normal_fragment_maps>',
        '#include <clearcoat_normal_fragment_maps>\n'+(isPaint?pigment:glass));
      s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`
        if(fdReflection>0.){
          vec3 localView=normalize(vViewPosition);
          vec3 reflectedDir=inverseTransformDirection(reflect(-localView,normal),viewMatrix);
          vec3 scenery=textureCube(fdLocalScene,reflectedDir).rgb;
          float grazing=pow(1.-clamp(dot(localView,normal),0.,1.),4.);
          float gain=${isPaint?'(.14+.34*grazing)*(1.-fdMask)*clamp(1.0-roughnessFactor,0.,1.)':'(.42+.40*grazing)'};
          outgoingLight=mix(outgoingLight,scenery,gain*fdReflection);
        }
        #include <opaque_fragment>`);
      if(isPaint) s.fragmentShader=s.fragmentShader.replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
        material.clearcoat*=1.-.94*fdMask;
        material.clearcoatRoughness=clamp(material.clearcoatRoughness+fdScratch*.27-fdW*.035+fdDrops.z*.06,.035,.92);
        #endif`);
    };
  }
  patch(paint,true); patch(windows,false);
  let previousTime=0, generation=-1;
  return (v)=>{
    const b=v.components;
    if(v.resetId!==generation) {
      generation=v.resetId; previousTime=0; flow.set(0,0,0,0);
    }
    // Integrate local airflow. Steering must not shift old drops by speed
    // change multiplied by the entire age of the drive.
    const dt=Math.max(0,Math.min(.1,v.elapsed-previousTime));
    previousTime=v.elapsed;
    const crosswind=-v.vx*Math.cos(v.yaw)+v.vz*Math.sin(v.yaw);
    flow.x+=crosswind*.002*dt;
    flow.y-=(.09+Math.abs(v.vLon)*.002)*dt;
    flow.z+=crosswind*.004*dt;
    flow.w-=(17+v.speed*.47)*.004*dt;
    let soil=0,salt=0;
    for(const w of v.wheels){soil+=w.dirt*.25;salt+=w.salt*.25;}
    film.set(b.water,soil,salt,v.elapsed);
    screen.set(v.switches&64 || b.phase>0 ? b.phase : -1,b.glass,spec.body.height,spec.body.width);
  };
}

// A tileable density field sampled by both the sky and its shadow pass.
function noiseField(){
  const data=new Uint8Array(256*256);
  let seed=97632;
  for(let i=0;i<data.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=seed>>>24;}
  const t=new T.DataTexture(data,256,256,T.RedFormat);
  t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=t.minFilter=T.LinearFilter;t.needsUpdate=true;
  return t;
}
const cloud=/*glsl*/`
uniform sampler2D fdDensity;
uniform vec3 fdSun;
uniform vec3 fdAir;
float fdSample(vec3 pos) {
  vec2 uv=pos.xz*.000043+vec2(.00022,.00011)*fdAir.x+pos.y*vec2(.000015,.000011);
  float n=texture2D(fdDensity,uv).r*.58+texture2D(fdDensity,uv*2.73).r*.29+texture2D(fdDensity,uv*6.37).r*.13;
  return smoothstep(.49-.22*fdAir.y,.79,n)*max(0.,1.-abs(pos.y-210.)/85.);
}
`;
export function atmosphere(scene,group,lights) {
  const field=noiseField(), air=new T.Vector3();
  const uniforms={fdDensity:{value:field},fdAir:{value:air},fdSun:{value:new T.Vector3(...lights.env.sun).normalize()}};
  const sky=new T.Mesh(new T.SphereGeometry(1100,36,16),new T.ShaderMaterial({
    uniforms,side:T.BackSide,depthWrite:false,transparent:true,
    vertexShader:`varying vec3 dir;
      void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:cloud+`
    varying vec3 dir;
    void main(){
      vec3 d=normalize(dir);
      if(d.y<.03) discard;
      float mu=clamp(dot(d,fdSun),-1.,1.);
      float rayleigh=.05968*(1.+mu*mu);
      float mie=.027/pow(max(.04,1.64-1.6*mu),1.5);
      vec3 extinction=exp(-vec3(.058,.136,.331)/max(.08,d.y));
      float T=1.; vec3 L=vec3(0.);
      for(int i=0;i<9;i++){
        float t=(130.+float(i)*19.-cameraPosition.y)/d.y;
        vec3 p=cameraPosition+t*d;
        float rho=fdSample(p);
        float a=1.-exp(-rho*.57/max(d.y,.18));
        float sunT=exp(-fdSample(p+fdSun*35.)*1.7);
        L+=T*a*mix(vec3(.25,.32,.42),vec3(1.3,1.26,1.18),sunT)*(1.-.58*fdAir.y);
        T*=1.-a;
      }
      vec3 scatter=(1.-extinction)*(rayleigh+mie)*1.8;
      float opacity=(1.-T)*smoothstep(.035,.21,d.y);
      gl_FragColor=vec4((L/max(.001,1.-T)+scatter)*fdAir.z,opacity);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  }));
  sky.renderOrder=-50;sky.frustumCulled=false;scene.add(sky);
  const materials=new Set();
  group.traverse(mesh=>{
    const mat=mesh.material;
    if(!mat?.userData?.asphalt || materials.has(mat))return;
    materials.add(mat);
    mat.customProgramCacheKey=()=> 'fd-road8';
    mat.onBeforeCompile=s=>{
      Object.assign(s.uniforms,uniforms);
      s.vertexShader='varying vec3 fdRoad;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfdRoad=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader=cloud+'varying vec3 fdRoad;\n'+s.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec2 grains=texture2D(fdDensity,fdRoad.xz*.116).rr;
        grains.y=texture2D(fdDensity,fdRoad.zx*.163+.45).r;
        float fine=1.-smoothstep(6.,48.,length(vViewPosition));
        float patchiness=texture2D(fdDensity,fdRoad.xz*.00175).r;
        float puddle=fdAir.y*smoothstep(.04,.71,patchiness+.24);
        normal=normalize(normal+mat3(viewMatrix)*vec3(grains.x-.5,0.,grains.y-.5)*fine*mix(.157,.023,puddle));
        diffuseColor.rgb*=.91+.14*patchiness+fine*(grains.x-.5)*.24;
        roughnessFactor=clamp(.65+.17*grains.y+.09*patchiness,.6,.93);
        diffuseColor.rgb*=1.-puddle*.46;
        roughnessFactor=mix(roughnessFactor,.095,puddle);
        metalnessFactor=mix(metalnessFactor,.21,puddle);
      `).replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
        if(fdAir.z>.2){
          float shadow=0.;
          for(int i=0;i<3;i++) {
            float t=(165.+45.*float(i)-fdRoad.y)/max(fdSun.y,.08);
            shadow+=fdSample(fdRoad+fdSun*t);
          }
          reflectedLight.directDiffuse*=exp(-shadow*.52);
          reflectedLight.directSpecular*=exp(-shadow*.52);
        }`);
    };
  });
  const drops=new Float32Array(2*3*720);
  const geo=new T.BufferGeometry(), attr=new T.BufferAttribute(drops,3);
  geo.setAttribute('position',attr);
  const rain=new T.LineSegments(geo,new T.LineBasicMaterial({transparent:true,opacity:.27,color:0xbfcfdb,depthWrite:false}));
  rain.frustumCulled=false;scene.add(rain);
  for(let i=0;i<drops.length;i+=6){drops[i]=Math.random()*32-16;drops[i+1]=Math.random()*18-6;drops[i+2]=Math.random()*32-16;}
  return {
    update(dt,v,cam,quality){
      const wet=v.components.water;
      sky.position.copy(cam.position);sky.visible=quality!=='low';
      air.set(v.elapsed,wet,sky.visible?(lights.env.sunIntensity>2?1:.17):0);
      lights.sun.intensity=lights.env.sunIntensity*(1-.46*wet);
      lights.hemi.intensity=lights.env.ambientIntensity*(1-.21*wet);
      rain.visible=!!v.rain;
      if(!rain.visible)return;
      rain.position.copy(cam.position);
      for(let i=0;i<drops.length;i+=6){
        drops[i+1]-=dt*18;
        if(drops[i+1]<-6)drops[i+1]+=18;
        drops[i]=((drops[i]+48-dt*v.vx)%32)-16;
        drops[i+2]=((drops[i+2]+48-dt*v.vz)%32)-16;
        drops[i+3]=drops[i]+.024;drops[i+4]=drops[i+1]+.46;drops[i+5]=drops[i+2];
      }
      attr.needsUpdate=true;
    },
    dispose(){field.dispose();geo.dispose();rain.material.dispose();sky.geometry.dispose();sky.material.dispose();scene.remove(rain,sky);}
  };
}

// A single face per update spreads the work over multiple frames. The body
// is hidden from the capture, preventing a feedback loop on the cube texture.
export class StreetProbe {
  constructor(renderer,model){
    this.target=new T.WebGLCubeRenderTarget(96,{generateMipmaps:false,minFilter:T.LinearFilter});
    this.camera=new T.CubeCamera(.35,165,this.target);
    this.camera.coordinateSystem=renderer.coordinateSystem;
    this.camera.updateCoordinateSystem();
    this.counter=0;this.next=0;this.model=model;
    this.slot=model.userData.paintMat.userData;
    this.slot.localScene.value=this.target.texture;
  }
  update(renderer,scene,vehicle,quality,fps){
    const active=quality==='high'&&fps>40;
    this.slot.reflection.value=active&&this.counter>=6?1:0;
    if(!active||vehicle.elapsed<this.next)return;
    const c=this.camera,shadow=renderer.shadowMap,wasAuto=shadow.autoUpdate;
    const oldTarget=renderer.getRenderTarget(),visible=this.model.visible;
    c.position.set(vehicle.x,vehicle.y+1.12,vehicle.z);
    c.updateMatrixWorld(true);
    try{
      this.model.visible=false;
      shadow.autoUpdate=false;
      const face=this.counter%6;
      renderer.setRenderTarget(this.target,face);
      renderer.render(scene,c.children[face]);
      this.counter++;
      this.next=vehicle.elapsed+(vehicle.speed<1&&this.counter>=6?.09:.015);
    }finally{
      renderer.setRenderTarget(oldTarget);
      this.model.visible=visible;
      shadow.autoUpdate=wasAuto;
    }
  }
  reset(){this.next=0;this.counter=0;this.slot.reflection.value=0;}
  dispose(){this.slot.localScene.value=null;this.target.dispose();}
}
