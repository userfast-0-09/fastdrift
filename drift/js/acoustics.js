// Eight horizontal rays against the same finite segments as collision.
// Run at 8 Hz and smooth the stereo early reflections at the sample clock.
export function castWalls(walls,x,z,dx,dz,maxDistance=55) {
  let nearest=maxDistance;
  for(const w of walls){
    const sx=w.bx-w.ax,sz=w.bz-w.az,den=dx*sz-dz*sx;
    if(Math.abs(den)<1e-6)continue;
    const ox=w.ax-x,oz=w.az-z;
    const distance=(ox*sz-oz*sx)/den;
    const t=(ox*dz-oz*dx)/den;
    if(t>=0&&t<=1&&distance>0&&distance<nearest)nearest=distance;
  }
  return nearest;
}
export class Acoustics {
  constructor(ctx,input,master){
    this.ctx=ctx;this.elapsed=1;this.paths=[];
    for(const side of [-1,1]){
      const delay=ctx.createDelay(.4), filter=ctx.createBiquadFilter(), gain=ctx.createGain(), pan=ctx.createStereoPanner();
      filter.type='lowpass';filter.frequency.value=2650;
      gain.gain.value=0;pan.pan.value=side*.82;
      input.connect(delay);delay.connect(filter);filter.connect(gain);gain.connect(pan);pan.connect(master);
      const feedback=ctx.createGain();feedback.gain.value=.18;
      gain.connect(feedback);feedback.connect(delay);
      this.paths.push({gain,delay,feedback});
    }
  }
  update(dt,v,track){
    this.elapsed+=dt;if(this.elapsed<.125)return;
    this.elapsed=0;
    const walls=track?.walls?.walls||track?.walls||[];
    const now=this.ctx.currentTime;
    for(let i=0;i<2;i++){
      const p=this.paths[i];let count=0,length=0;
      for(let j=0;j<4;j++){
        const angle=v.yaw+(i===0?1:-1)*(.35+j*.79);
        const d=castWalls(walls,v.x,v.z,Math.sin(angle),Math.cos(angle));
        if(d<55){count++;length+=d;}
      }
      const range=length/Math.max(1,count);
      p.delay.delayTime.setTargetAtTime(.006+2*range/343,now,.08);
      p.gain.gain.setTargetAtTime(count*.1/(1+range*.055),now,.07);
      p.feedback.gain.setTargetAtTime(.09+.143*count,now,.08);
    }
  }
}
