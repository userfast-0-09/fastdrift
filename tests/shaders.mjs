import * as T from '../vendor/three.module.min.js';
import {finish,atmosphere} from '../js/finish.js';
import {rainPass} from '../js/reflections.js';
import {buildSpec} from '../js/cars.js';
const paint=new T.MeshPhysicalMaterial({clearcoat:1}),glass=new T.MeshStandardMaterial(),road=new T.MeshStandardMaterial();
road.userData.asphalt=true;
const scene=new T.Scene(),group=new T.Group();
group.add(new T.Mesh(new T.PlaneGeometry(),road));
finish(paint,glass,buildSpec('aurum'));
atmosphere(scene,group,{env:{sun:[.45,.72,.3]}});
const count={NUM_DIR_LIGHTS:1,NUM_HEMI_LIGHTS:1,NUM_SPOT_LIGHTS:6};
function expand(s){
  const exp=s.replace(/#include <(\w+)>/g,(_,name)=>expand(T.ShaderChunk[name]))
    .replace(/NUM_\w+/g,key=>String(count[key]||0)).replace(/UNION_CLIPPING_PLANES/g,'0');
  return exp.replace(/#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s*#pragma unroll_loop_end/g,
    (_,a,b,body)=>Array.from({length:b-a},(_,j)=>body.replace(/\[\s*i\s*\]/g,'['+(+a+j)+']').replaceAll('UNROLLED_LOOP_INDEX',String(+a+j))).join(''));
}
const shaders=[];
for(const [name,base,patch] of [['paint',T.ShaderLib.physical,paint],['glass',T.ShaderLib.standard,glass],
    ['road',T.ShaderLib.standard,road],['cloud',scene.children[0].material],['ssr',rainPass]]){
  const s={uniforms:{},fragmentShader:base.fragmentShader,vertexShader:base.vertexShader};
  patch?.onBeforeCompile(s);
  for(const [stage,key] of [['vert','vertexShader'],['frag','fragmentShader']]){
    const header=`#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
precision highp sampler2DArray;
# define HIGH_PRECISION
#define texture2D texture
#define textureCube texture
#define texture2DLodEXT textureLod
#define texture2DGradEXT textureGrad
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
uniform bool isOrthographic;
${name==='paint'?'#define PHYSICAL\n#define USE_CLEARCOAT':''}
${stage==='vert'?`#define attribute in
#define varying out
uniform mat4 modelMatrix, modelViewMatrix, projectionMatrix;
uniform mat3 normalMatrix;
attribute vec3 position,normal;
attribute vec2 uv;`:`#define varying in
out vec4 outColor;
#define gl_FragColor outColor
vec4 linearToOutputTexel(vec4 c){return c;}`}
`;
    shaders.push([name,stage,header+expand(s[key])]);
  }
}
console.log(JSON.stringify(shaders));
