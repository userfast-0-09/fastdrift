#ifndef FD_FINISH
#define FD_FINISH
static const float INV_PI=0.31830988618;
float hash12(float2 q){
    float3 p=frac(q.xyx*float3(.1031,.103,.0973));
    p+=dot(p,p.yzx+33.33);
    return frac((p.x+p.y)*p.z);
}
float3 fresnel(float3 f0,float cosine){
    return f0+(1-f0)*pow(1-saturate(cosine),5);
}
// D_GGX times height-correlated Smith visibility. The incident cosine
// belongs in the light integral and must be applied only once.
float ggx(float3 N,float3 V,float3 L,float3 H,float roughness){
    float a=max(.003,roughness*roughness),a2=a*a;
    float nv=saturate(dot(N,V)),nl=saturate(dot(N,L)),nh=saturate(dot(N,H));
    float q=nh*nh*(a2-1)+1;
    float D=a2*INV_PI/max(1e-10,q*q);
    float vis=.5/max(1e-5,nl*sqrt(nv*nv*(1-a2)+a2)+nv*sqrt(nl*nl*(1-a2)+a2));
    return D*vis;
}
struct FinishInput {
    float3 n,t,v,l,pigment;
    float2 uv;
    float wet,soil,salt,footprint,thickness;
    float2 flow;
};
float3 shadeFinish(FinishInput a){
    float3 N=normalize(a.n),T=normalize(a.t-dot(a.t,N)*N),B=cross(N,T);
    float3 H=normalize(a.v+a.l);
    float3 tv=refract(-a.v,N,1.0/1.5),tl=refract(-a.l,N,1.0/1.5);
    float travel=a.thickness*(rcp(max(.2,-dot(tv,N)))+rcp(max(.2,-dot(tl,N))));
    float2 uv=a.uv+a.thickness*float2(dot(tv,T),dot(tv,B))/max(.2,-dot(tv,N));
    float2 cell=floor(uv*520);
    float2 xi=float2(hash12(cell),hash12(cell+11.7))-.5;
    float detail=1-smoothstep(.001,.008,a.footprint);
    float3 flake=normalize(N+.30*detail*(xi.x*T+xi.y*B));
    float3 base=.56*a.pigment*INV_PI+.44*fresnel(a.pigment,dot(a.v,H))*ggx(flake,a.v,a.l,H,.29);
    float3 pigment=base*exp(-travel*(1-a.pigment)*820);
    float arc=length((uv-.27)*2.6);
    float scratch=pow(saturate(.5+.5*cos(arc*1450+hash12(floor(arc*63).xx)*35)),18)*detail;
    float3 coatNormal=normalize(N+scratch*.042*(T-B));
    float3 F=fresnel(float3(.04,.04,.04),dot(a.v,H));
    float3 clear=F*ggx(coatNormal,a.v,a.l,H,.105+scratch*.28);
    float3 coated=(1-F)*(1-F)*pigment+clear;
    float2 film=(uv-a.flow)*28;
    float2 drop=frac(film)-.24-.52*float2(hash12(floor(film)),hash12(floor(film)+15));
    drop.y*=.54;
    float coverage=(1-smoothstep(.045,.17,length(drop)))*step(hash12(floor(film)+37),a.wet);
    float3 waterNormal=normalize(N+(T*drop.x+B*drop.y)*coverage*2.7);
    float3 waterF=fresnel(float3(.0204,.0204,.0204),dot(a.v,H));
    float3 weather=lerp(coated,coated*(1-waterF)+waterF*ggx(waterNormal,a.v,a.l,H,.076),a.wet);
    float dirt=saturate((a.soil+a.salt)*(.61+hash12(floor(uv*75))));
    float3 dust=lerp(float3(.093,.047,.021),float3(.55,.53,.49),a.salt/max(.0001,a.salt+a.soil));
    return lerp(weather,dust*INV_PI,dirt);
}
#endif
