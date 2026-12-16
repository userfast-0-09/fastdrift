import {Matrix4,Vector3,DepthTexture} from '../vendor/three.module.min.js';
import {ShaderPass} from '../vendor/pp/ShaderPass.js';

export const rainPass={
  uniforms:{tDiffuse:{value:null},depthMap:{value:null},proj:{value:new Matrix4()},inv:{value:new Matrix4()},
    up:{value:new Vector3()},film:{value:0},ground:{value:0}},
  vertexShader:`varying vec2 coord;
    void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`
    varying vec2 coord;
    uniform mat4 proj,inv;
    uniform vec3 up;
    uniform float film,ground;
    uniform sampler2D tDiffuse,depthMap;
    vec3 positionAt(vec2 uv) {
      vec4 p=inv*vec4(uv*2.-1.,texture2D(depthMap,uv).r*2.-1.,1.);
      return p.xyz/p.w;
    }
    void main(){
      vec4 base=texture2D(tDiffuse,coord);
      vec3 p=positionAt(coord);
      vec3 n=normalize(cross(dFdx(p),dFdy(p)));
      gl_FragColor=base;
      if(dot(n,up)<.90 || abs(dot(up,p)-ground)>.55 || p.z< -75.) return;
      vec3 d=reflect(normalize(p),n);
      float fresnel=.09+.51*pow(1.-clamp(dot(n,-normalize(p)),0.,1.),5.);
      float prev=.0;
      for(int i=1;i<=16;i++) {
        float t=float(i)*(.115+float(i)*.055);
        vec3 q=p+d*t;
        vec4 ndc=proj*vec4(q,1.);
        vec2 uv=ndc.xy/ndc.w*.5+.5;
        if(ndc.w<.1 || any(lessThan(uv,vec2(.0))) || any(greaterThan(uv,vec2(1.)))) break;
        float delta=positionAt(uv).z-q.z;
        if(delta>0. && prev<=0. && delta<.34+.11*t && dot(q-p,up)>.085) {
          float edge=1.-smoothstep(.37,.5,max(abs(uv.x-.5),abs(uv.y-.5)));
          gl_FragColor.rgb=mix(base.rgb,texture2D(tDiffuse,uv).rgb,film*edge*fresnel*(1.-t/23.));
          break;
        }
        prev=delta;
      }
    }`
};
export class Reflections extends ShaderPass {
  constructor(composer) {
    super(rainPass); this.enabled=false;
    for(const rt of [composer.renderTarget1,composer.renderTarget2])rt.depthTexture=new DepthTexture(rt.width,rt.height);
  }
  setup(camera,vehicle,quality) {
    this.enabled=quality==='high'&&!!vehicle&&vehicle.components.water>.04;
    if(!this.enabled)return;
    const u=this.uniforms;
    camera.updateMatrixWorld();
    u.proj.value.copy(camera.projectionMatrix);
    u.inv.value.copy(camera.projectionMatrixInverse);
    u.film.value=vehicle.components.water;
    u.ground.value=vehicle.y-camera.position.y;
    u.up.value.set(0,1,0).transformDirection(camera.matrixWorldInverse);
  }
  render(renderer,write,read){
    this.uniforms.depthMap.value=read.depthTexture;
    super.render(renderer,write,read);
  }
}
