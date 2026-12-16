const switches=[
  ['Sade','N',512],['Pyyhkimet','B',64],['Ajovalot','L',32],
  ['Vasen vilkku','Z',128],['Oikea vilkku','X',256],['Katto','K',16],
  ['Vasen ovi','1',1],['Oikea ovi','2',2],['Konepelti','3',4],['Tavaratila','4',8]
];
const by=id=>document.getElementById(id);
export class Cockpit {
  constructor(game){
    this.game=game;
    this.samples=new Float32Array(180);
    this.idx=0;this.count=0;this.elapsed=0;this.profileTime=0;
    this.scale=1;this.boostMode=false;this.p95=0;
    this.ui=by('instruments');this.panel=by('fdPanel');
    this.toggle=by('fdToggle');this.buttons=[];
    this.toggle.onclick=()=>this.open(this.panel.hidden);
    this.buttons=switches.map(([label,code,flag])=>{
      const button=document.createElement('button');
      button.innerHTML='<kbd>'+code+'</kbd>'+label;
      button.type='button';
      button.onclick=()=>this.trigger(flag);
      by('fdSwitches').append(button);return button;
    });
    this.perf=by('fdPerf');
    this.perf.onclick=()=>{
      this.boostMode=!this.boostMode;this.perf.setAttribute('aria-pressed',String(this.boostMode));
      this.profileTime=0;this.count=0;this.idx=0;this.scale=1;game.applyQuality();
    };
    window.addEventListener('keydown',e=>{
      if(e.repeat||e.ctrlKey||e.altKey||e.metaKey||!['driving','countdown'].includes(game.mode))return;
      if(e.code==='KeyV'){this.open(this.panel.hidden);e.preventDefault();return;}
      if(e.code==='Escape'&&!this.panel.hidden){e.preventDefault();e.stopImmediatePropagation();this.open(false);return;}
      const action=switches.find(([,key])=>e.code==='Key'+key||e.code==='Digit'+key);
      if(action){e.preventDefault();this.trigger(action[2]);}
    },true);
    this.glass=by('fdGlass');this.ctx=this.glass.getContext('2d');
    this.lastSweep=0;
  }
  open(on){
    this.panel.hidden=!on;this.toggle.setAttribute('aria-expanded',String(on));
    this.toggle.querySelector('span').textContent=on?'Sulje':'Auto';
    if(on)this.read();
  }
  trigger(bit){
    const game=this.game,v=game.vehicle;
    if(!v||!['countdown','driving'].includes(game.mode))return;
    if(v.spec.body.shape==='formula' && (bit&95))return;
    if(bit<32&&v.speed>.65){game.toast('PYSÄHDY ENSIN','bad');return;}
    if(bit===512){
      if(game.world.def.surface==='snow'){game.toast('LUMIKELI','bad');return;}
      v.rain=v.rain?0:1;
      if(v.rain&&v.spec.body.shape!=='formula')v.switches|=64|32;
      else if(!v.rain)v.switches&=~64;
    }else{
      if(bit===16&&v.switches&8)v.switches&=~8;
      if(bit===8&&v.components.roof>0&&v.components.roof<1)return;
      v.switches^=bit;
    }
    game.audio.uiClick();this.read();
  }
  read(){
    const v=this.game.vehicle;if(!v)return;
    const b=v.components, p=v.power, formula=v.spec.body.shape==='formula';
    this.buttons.forEach((button,i)=>{
      const flag=switches[i][2];
      button.disabled=(formula&&!!(flag&95))||(flag===512&&v.winter);
      button.setAttribute('aria-pressed',String(flag===512?!!v.rain:!!(v.switches&flag)));
    });
    by('fdEngine').textContent=Math.round(v.rpm)+' rpm  ·  '+p.boost.toFixed(2)+' bar  ·  '+Math.round(p.oil)+' °C';
    by('fdGear').textContent=(v.dual?'DCT':'Manuaali')+'  ·  '+Math.round(p.clutchHeat)+' °C  ·  '+Math.round(p.bias)+' Nm';
    by('fdAero').textContent=Math.round(b.spoiler*100)+' %  ·  '+Math.round(b.energy*.001)+' kJ';
    by('fdDiag').textContent=p.broken?'Veto poikki · Palauta R':p.coolant>.4?'Jäähdytin vaurioitunut':v.wheels.some(w=>w.arm>.32)?'Tukivarsi vaurioitunut':v.speed>.65?'Avaa korin osat pysähdyksissä':'Kori ja voimansiirto';
    by('fdDiag').classList.toggle('fault',!!(p.broken||p.coolant>.4||v.wheels.some(w=>w.arm>.32)));
    const wheels=by('fdAxle').children;
    for(const [j,i] of [1,0,3,2].entries()) {
      const w=v.wheels[i];
      wheels[j].lastChild.textContent=Math.round(w.temp)+'°  '+(w.pressure/100).toFixed(2)+'  '+Math.round(w.wear*100)+'%';
      wheels[j].classList.toggle('fault',w.temp>116 || w.arm>.32);
    }
    by('fdMs').textContent=(this.game.lastFps||0)+' fps  ·  p95 '+this.p95.toFixed(1)+' ms  ·  '+this.game.canvas.width+'×'+this.game.canvas.height;
  }
  sample(dt){
    if(!(dt>0)||dt>1||document.hidden)return;
    this.samples[this.idx]=dt*1000;this.idx=(this.idx+1)%this.samples.length;
    this.count=Math.min(this.count+1,this.samples.length);
    this.profileTime+=dt;
    if(this.profileTime<2||this.count<25)return;
    this.profileTime=0;
    const sorted=this.samples.slice(0,this.count).sort();
    this.p95=sorted[Math.ceil(this.count*.95)-1];
    if(!this.boostMode||this.game.mode!=='driving')return;
    const old=this.scale;
    if(this.p95>9.75)this.scale=Math.max(.56,this.scale-.075);
    else if(this.p95<8.65)this.scale=Math.min(1,this.scale+.025);
    if(Math.abs(old-this.scale)>.001)this.game.applyQuality();
  }
  // Persistent optical mask. Remove water only inside the blade's swept arc.
  windshield(v,dt) {
    const b=v.components, g=this.ctx;
    if(this.lastBody!==b || b.water<.015) {
      if(this.lastBody!==b || this.wetGlass)g.clearRect(0,0,768,384);
      this.lastBody=b;this.lastSweep=.07;this.wetGlass=false;
    }
    this.glass.hidden=this.game.state.settings.camera!=='hood'||v.spec.body.shape==='formula'||b.water<.015;
    if(this.glass.hidden){
      if(this.wetGlass)g.clearRect(0,0,768,384);
      this.wetGlass=false;this.lastSweep=1.37*b.sweep+.07;return;
    }
    this.wetGlass=true;
    g.globalCompositeOperation='destination-out';
    g.fillStyle='rgba(0,0,0,'+Math.min(.5,dt*(.73+v.speed*.022))+')';g.fillRect(0,0,768,384);
    g.globalCompositeOperation='source-over';g.strokeStyle='rgba(212,233,255,.55)';g.lineWidth=1.3;
    if(v.rain)for(let i=0,n=Math.floor(dt*530+Math.random());i<n;i++){
      const x=Math.random()*768,y=Math.random()*384;
      g.beginPath();g.ellipse(x,y,1+Math.random()*1.7,2+Math.random()*4+v.speed*.044,v.sideSlip*.46,0,Math.PI*2);g.stroke();
    }
    const a=1.37*b.sweep+.07;
    if(b.phase || this.lastSweep>.07){
      for(const x of [342,690]){
        g.globalCompositeOperation='destination-out';g.fillStyle='black';
        g.beginPath();g.moveTo(x,383);
        g.arc(x,383,333,Math.PI+Math.min(a,this.lastSweep)-.04,Math.PI+Math.max(a,this.lastSweep)+.04);g.fill();
        g.globalCompositeOperation='source-over';g.strokeStyle='#151a20';g.lineWidth=5;
        g.beginPath();g.moveTo(x,383);g.lineTo(x-332*Math.cos(a),383-332*Math.sin(a));g.stroke();
      }
    }
    this.lastSweep=a;
  }
  update(dt,v){
    this.windshield(v,dt);
    this.elapsed+=dt;
    if(this.elapsed<.1)return;
    this.elapsed=0;
    if(!this.panel.hidden)this.read();
    const turn=v.components.turn;
    by('fdStatus').textContent=(turn&1?'◀  ':'')+(v.rain?'SADE  ':'')+(v.power.broken?'VETO POIKKI · R':v.components.lamps?'VALOT':'')+(turn&2?'  ▶':'');
  }
}
