// Dispatch ceil(width/8) x ceil(height/8). World space is Y-up, metres.
// The optional DXR build uses one instance per flattened indexed mesh.
// InstanceID = first triangle. Geometry indices follow the CPU triangle buffer.
#include "Finish.hlsli"
struct Face {float3 a;uint mat;float3 b;float pad0;float3 c;float pad1;};
struct Surface {float3 pigment;uint finish;float3 emission;float roughness;};
StructuredBuffer<Face> faces:register(t0);
StructuredBuffer<Surface> materials:register(t1);
Texture2D<float4> history:register(t2);
RWTexture2D<float4> image:register(u4);
#ifdef FD_DXR
RaytracingAccelerationStructure scene:register(t3);
#endif
cbuffer Camera:register(b5){
    float4x4 invVP;
    float3 eye;uint frame;
    float3 lightDir;uint faceCount;
    float3 sunlight;uint bounces;
    uint2 size;float time;float rain;
    float3 vehicleVelocity;float dirt;
    float salt;float shutter;float2 padding;
};
uint hash32(uint x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;return x^(x>>16);}
float rng(inout uint seed){seed=hash32(seed+0x9e3779b9u);return (seed>>8)/16777216.;}
bool trace(float3 O,float3 D,inout float dist,out uint index){
    index=0xffffffffu;
#ifdef FD_DXR
    RayDesc r;r.Origin=O;r.Direction=D;r.TMin=.001;r.TMax=dist;
    RayQuery<RAY_FLAG_FORCE_OPAQUE> q;
    q.TraceRayInline(scene,RAY_FLAG_NONE,255,r);
    while(q.Proceed()){}
    if(q.CommittedStatus()==COMMITTED_TRIANGLE_HIT){
        index=q.CommittedInstanceID()+q.CommittedPrimitiveIndex();
        dist=q.CommittedRayT();
    }
#else
    for(uint i=0;i<faceCount;i++){
        Face f=faces[i];
        float3 e=f.b-f.a,k=f.c-f.a,h=cross(D,k);
        float denom=dot(e,h);
        if(abs(denom)<1e-7)continue;
        float3 offset=O-f.a,q=cross(offset,e);
        float u=dot(offset,h)/denom,v=dot(D,q)/denom;
        float t=dot(k,q)/denom;
        if(u>=0 && v>=0 && u+v<=1 && t>.001 && t<dist){dist=t;index=i;}
    }
#endif
    return index<faceCount;
}
float density(float3 p){
    float2 uv=p.xz*.011+time*float2(.061,.017)+p.y*float2(.006,.007);
    float2 k=floor(uv),t=frac(uv);t=t*t*(3-2*t);
    float n=lerp(lerp(hash12(k),hash12(k+float2(1,0)),t.x),
                 lerp(hash12(k+float2(0,1)),hash12(k+1),t.x),t.y);
    return smoothstep(.47-rain*.21,.80,n)*saturate(1-abs(p.y-210)/85);
}
float cloudT(float3 origin,float3 dir){
    if(dir.y<.015)return 1;
    float tau=0;
    [unroll]for(int i=0;i<10;i++)tau+=density(origin+dir*((133+17*i-origin.y)/dir.y));
    return exp(-tau*.31/max(.1,dir.y));
}
float3 sky(float3 o,float3 d){
    float c=dot(d,lightDir);
    float3 tr=exp(-float3(.058,.136,.331)/max(.09,d.y));
    float3 ray=(1-tr)*(.05968*(1+c*c)+.027/pow(max(.04,1.64-1.6*c),1.5))*3.8;
    return lerp(float3(.81,.85,.88)*(1-.62*rain),ray+tr*.10,cloudT(o,d));
}
#ifdef FD_GI
#include "Indirect.hlsli"
#endif
[numthreads(8,8,1)]
void main(uint3 dispatch:SV_DispatchThreadID){
    uint2 pixel=dispatch.xy;
    if(any(pixel>=size))return;
    #ifdef FD_GI
    nextGISamples[pixel.y*size.x+pixel.x]=(Reservoir)0;
    #endif
    uint seed=hash32(pixel.y*size.x+pixel.x+frame*4271);
    float jx=rng(seed),jy=rng(seed);
    float2 xy=(pixel+float2(jx,jy))/size*2-1;
    float4 farPt=mul(invVP,float4(xy.x,-xy.y,.5,1));
    float3 o=eye,d=normalize(farPt.xyz/farPt.w-eye);
    float3 radiance=0,beta=1;
    for(uint i=0;i<min(8u,bounces);++i){
        float dist=5000;uint id;
        if(!trace(o,d,dist,id)){radiance+=beta*sky(o,d);break;}
        Face f=faces[id];Surface s=materials[f.mat];
        float3 x=o+d*dist;
        float3 n=normalize(cross(f.b-f.a,f.c-f.a));
        if(dot(n,d)>0)n=-n;
        float3 t=normalize(f.b-f.a),b=cross(n,t);
        o=x+n*.001;
        radiance+=beta*s.emission;
        float nl=saturate(dot(n,lightDir));
        float sunDist=5000;uint shadowID;
        if(nl>0 && !trace(o,lightDir,sunDist,shadowID)){
            FinishInput a;
            a.n=n;a.t=t;a.v=-d;a.l=lightDir;a.pigment=s.pigment;
            a.uv=float2(dot(x,t),dot(x,b));a.wet=rain;a.soil=dirt;a.salt=salt;
            a.thickness=.000065;a.footprint=dist/size.y;
            float3 flow=float3(0,-9.81,0)-vehicleVelocity*.27;
            a.flow=float2(dot(flow,t),dot(flow,b))*.006*time;
            float3 brdf=s.finish==1?shadeFinish(a):s.pigment*INV_PI;
            radiance+=beta*brdf*nl*sunlight*cloudT(o,lightDir);
        }
        #ifdef FD_GI
        // This replaces the first diffuse bounce and its source term.
        if(i==0 && s.finish==0 && bounces>1){
            radiance+=indirect(pixel,o,n,t,b,s.pigment,seed);
            break;
        }
        #endif
        float spec=s.finish==1?.04:(s.finish==2?.021*rain:0);
        float p=spec+(1-spec)*pow(1-saturate(-dot(d,n)),5);
        if(spec>0 && rng(seed)<p){d=reflect(d,n);}
        else {
            float u=rng(seed),phi=6.283185307*rng(seed);
            d=normalize(n*sqrt(1-u)+sqrt(u)*(t*cos(phi)+b*sin(phi)));
            beta*=s.pigment;
        }
        if(i>=2){
            float survive=clamp(max(beta.x,max(beta.y,beta.z)),.08,.94);
            if(rng(seed)>survive)break;
            beta/=survive;
        }
    }
    float3 value=radiance;
    if(frame>0)value=lerp(history[pixel].rgb,radiance,1./(1.+frame));
    image[pixel]=float4(value,1);
}
