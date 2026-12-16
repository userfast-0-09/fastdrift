// One-bounce area-domain reservoirs for the first diffuse vertex.
// Reuse uses the previous pass as a read-only buffer. Clear by setting frame=0
// after moving the camera, sun, geometry or film. Reject blocked connections.
struct Reservoir {
    float3 P;float total;
    float3 N;float count;
    float3 Y;float target;
    float3 Ny;float norm;
    float3 Lo;float valid;
};
StructuredBuffer<Reservoir> previousGISamples:register(t6);
RWStructuredBuffer<Reservoir> nextGISamples:register(u7);

float brightness(float3 c){return max(0.,dot(c,float3(.2126,.7152,.0722)));}
float3 giEval(float3 p,float3 n,float3 albedo,float3 y,float3 ny,float3 lo){
    float3 v=y-p;
    float r2=max(.00001,dot(v,v));
    float3 w=v*rsqrt(r2);
    return albedo*INV_PI*lo*(saturate(dot(n,w))*saturate(dot(ny,-w))/r2);
}
void consider(inout Reservoir r,float3 y,float3 ny,float3 L,float target,float weight,float count,inout uint seed){
    r.count+=count;
    r.total+=weight;
    if(weight>0 && rng(seed)*r.total<weight){
        r.Y=y;r.Ny=ny;r.Lo=L;r.target=target;r.valid=1;
    }
}
float3 indirect(uint2 pixel,float3 p,float3 n,float3 t,float3 b,float3 albedo,inout uint seed){
    Reservoir r=(Reservoir)0;
    r.P=p;r.N=n;
    float u=rng(seed),phi=6.283185307*rng(seed);
    float3 dir=normalize(n*sqrt(1-u)+sqrt(u)*(t*cos(phi)+b*sin(phi)));
    float dist=180.;uint id;
    float3 env=0;
    if(trace(p,dir,dist,id)){
        Face f=faces[id];
        float3 y=p+dir*dist,ny=normalize(cross(f.b-f.a,f.c-f.a));
        if(dot(ny,dir)>0)ny=-ny;
        Surface s=materials[f.mat];
        float3 L=s.emission;
        uint occ;float sunDistance=5000;
        if(dot(ny,lightDir)>0&&!trace(y+.002*ny,lightDir,sunDistance,occ))
            L+=s.pigment*INV_PI*sunlight*dot(ny,lightDir)*cloudT(y,lightDir);
        float pdf=max(1e-10,INV_PI*dot(n,dir)*dot(ny,-dir)/(dist*dist));
        float target=brightness(giEval(p,n,albedo,y,ny,L));
        consider(r,y,ny,L,target,target/pdf,1,seed);
    }else{
        env=sky(p,dir)*albedo;
        r.count=1;
    }
    if(frame>0){
        [unroll]for(int i=0;i<3;i++){
            int2 q=int2(pixel);
            if(i!=0){
                float a=rng(seed)*6.283185307;
                q+=int2(round(float2(cos(a),sin(a))*float(i*2)));
            }
            if(any(q<0)||any(q>=int2(size)))continue;
            Reservoir past=previousGISamples[q.y*size.x+q.x];
            if(past.valid==0||dot(n,past.N)<.96||distance(p,past.P)>.32)continue;
            float target=brightness(giEval(p,n,albedo,past.Y,past.Ny,past.Lo));
            if(target<=0)continue;
            float3 lineToSample=past.Y-p;
            float maxDist=length(lineToSample)-.003;uint blocker;
            if(maxDist<.001||trace(p,normalize(lineToSample),maxDist,blocker))continue;
            float m=min(8.,past.count);
            consider(r,past.Y,past.Ny,past.Lo,target,target*past.norm*m,m,seed);
        }
    }
    r.norm=r.total/max(.0000001,r.target*r.count);
    nextGISamples[pixel.y*size.x+pixel.x]=r;
    return env+(r.valid>0?giEval(p,n,albedo,r.Y,r.Ny,r.Lo)*r.norm:float3(0,0,0));
}
