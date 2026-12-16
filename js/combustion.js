// Combustion-synchronous granular source. One phase counter per engine,
// bounded tails and a travelling wave in a single-ended exhaust pipe.
class Combustion extends AudioWorkletProcessor {
  constructor(){
    super();
    this.rpm=0;this.target=0;this.load=0;this.count=8;this.phase=0;this.index=0;
    this.history=new Float32Array(4096);
    this.pulses=new Float32Array(4096);
    this.time=0;this.seed=397;this.lp=0;this.dc=0;this.cylinder=0;this.boost=0;
    this.until=0;
    this.port.onmessage=({data:d})=>{
      this.target=d.rpm;this.load=d.load;this.count=d.count;this.cross=d.cross;
      this.boost=d.boost;this.until=this.time+sampleRate*.28;
      if(d.pop)this.grain(.84,0.013,true);
    };
  }
  noise(){
    this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;
    return this.seed/2147483648-1;
  }
  grain(level,seconds,pop){
    const n=Math.floor(sampleRate*seconds);
    for(let i=0;i<n;i++){
      const t=i/n;
      const shape=16*t*t*(1-t)*(1-t);
      const pressure=shape*(1-2*t+this.noise()*(pop ? .68 : .048));
      this.pulses[(this.index+i)&4095]+=level*pressure;
    }
  }
  process(inputs,outputs){
    const channel=outputs[0][0];
    const delay=Math.min(4095,Math.round(sampleRate*2*(1.72+this.count*.032)/(401+this.load*99)));
    for(let i=0;i<channel.length;i++){
      this.rpm+=(this.target-this.rpm)*.002;
      this.phase+=this.rpm*this.count/(120*sampleRate);
      if(this.phase>=1){
        this.phase-=1;
        this.cylinder=(this.cylinder+1)%this.count;
        const bank=this.cross?((0x69>>this.cylinder)&1?1:.64):.88;
        this.grain(bank*(.25+.75*this.load+.08*this.boost)*(1+this.noise()*.04),Math.min(.007,100/(this.count*Math.max(1,this.rpm))),false);
      }
      const pulse=this.pulses[this.index];this.pulses[this.index]=0;
      this.lp+=.33*(this.history[(this.index-delay)&4095]-this.lp);
      const out=pulse-.69*this.lp;
      this.history[this.index]=out;
      this.index=(this.index+1)&4095;
      this.dc+=(out-this.dc)*.003;
      channel[i]=this.time++<this.until ? .18*Math.tanh((out-this.dc)*3.2):0;
    }
    return true;
  }
}
registerProcessor('fd-combustion',Combustion);
