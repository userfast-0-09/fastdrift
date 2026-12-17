// Procedural city silhouette and its wet-apron reflection. Only repaint on resize.
export function panorama(width,height,compact=false) {
  const c=document.createElement('canvas');
  const W=c.width=width,H=c.height=height,ctx=c.getContext('2d');
  let seed=87315;
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  const horizon=Math.round(H*(compact?.34:.525)), unit=Math.min(W/1350,H/730)*(compact?1.35:1);
  function gradient(y,y1,stops){
    const g=ctx.createLinearGradient(0,y,0,y1);
    stops.forEach(([p,color])=>g.addColorStop(p,color));return g;
  }
  function rect(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h);}
  function glow(x,y,r,c0,c1){
    const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,c0);g.addColorStop(1,c1);
    rect(x-r,y-r,2*r,2*r,g);
  }
  function line(points,color,width=1) {
    ctx.beginPath();for(const [x,y] of points)ctx.lineTo(x,y);
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
  }
  rect(0,0,W,horizon,gradient(0,horizon,[[0,'#071528'],[.36,'#21436a'],[.68,'#936082'],[.86,'#fc8469'],[1,'#ffd289']]));
  const sx=W*(compact?.69:.614),sy=horizon-112*unit;
  glow(sx,sy,450*unit,'#ffb261c9','#ff925100');
  glow(sx,sy,124*unit,'#ffdd9ee8','#ffc87500');
  ctx.beginPath();ctx.arc(sx,sy,58*unit,0,Math.PI*2);
  ctx.fillStyle=gradient(sy-58*unit,sy+58*unit,[[0,'#fffada'],[1,'#ffbc74']]);ctx.fill();
  for(let i=0;i<100;i++){
    const x=rand()*W,y=horizon*(.27+rand()*.65),l=(18+rand()*152)*unit;
    const g=ctx.createLinearGradient(x,y,x+l,y);
    for(const [p,col] of [[0,'#f5968000'],[.58,'#ffa48728'],[1,'#ffd5ae00']])g.addColorStop(p,col);
    rect(x,y,l,(.3+rand()*2.2)*unit,g);
  }
  for(let i=0;i<270;i++)rect(rand()*W,rand()*horizon*.54,rand()*1.25,1,'#fff3d083');
  // Layered ridgelines.
  for(let k=0;k<3;k++){
    ctx.beginPath();ctx.moveTo(0,horizon);
    let bump=0;
    for(let x=0;x<=W+4;x+=3){
      const a=x/unit;
      bump=bump*.87+(rand()-.5)*5;
      ctx.lineTo(x,horizon-(96-26*k+bump+24*Math.sin(a*.008+2*k)+9*Math.sin(a*.024+2*k)+5*Math.sin(a*.053))*unit);
    }
    ctx.lineTo(W,horizon);ctx.fillStyle=['#7b496848','#57396089','#362a4690'][k];ctx.fill();
  }
  // Bank buildings with lit offices, aerials and roof beacons.
  for(let row=0;row<3;row++){
    for(let x=-15*unit;x<W;){
      const w=unit*(9+rand()*28),core=Math.exp(-Math.pow((x/W-.805)*10,2));
      const h=unit*(12+rand()*(40+row*9)+core*(32+rand()*154))*(row===2?.52:1);
      const y=horizon-h;
      const front=['#62465b','#392c46','#1d2337'][row];
      rect(x,y,w,h,front);rect(x,y,w*.18,h,'#fa9b7236');
      if(h>85*unit){
        rect(x+w*.16,y-7*unit,w*.69,7*unit,front);
        if(rand()<.7){
          rect(x+w*.57,y-30*unit,unit,27*unit,front);
          glow(x+w*.57,y-30*unit,4*unit,'#ff403c','#ff403c00');
          rect(x+w*.57,y-30*unit,unit,unit,'#ffd29a');
        }
        if(rand()<.36)rect(x+w*.88,y+2*unit,unit,h*.54,'#84eaff99');
      }
      for(let j=3;j<h/unit-2;j+=5)for(let k=2;k<w/unit-1;k+=4)
        if(rand()<.35)rect(x+k*unit,y+j*unit,2.4*unit,1.3*unit,rand()<.72?'#ffc484ad':'#a6ddff85');
      x+=w+rand()*5*unit;
    }
  }
  function palm(x,y,h,lean){
    const top=x+h*lean,leaf='#0c1525';
    ctx.save();ctx.translate(x,y);ctx.scale(h,h);
    ctx.fillStyle=leaf;ctx.beginPath();ctx.moveTo(-.023,0);ctx.quadraticCurveTo(-.01,-.58,lean-.009,-1);
    ctx.lineTo(lean+.009,-1);ctx.quadraticCurveTo(.026,-.58,.023,0);ctx.fill();ctx.restore();
    for(let k=0;k<16;k++){
      const side=k%2?1:-1,len=(.12+rand()*.24)*h,dy=(k/16*.51-.12)*h;
      const bend=.09*h+rand()*.09*h;
      for(let step=0;step<48;step++){
        const t=step/48,m=Math.sin(t*Math.PI);
        const tx=top+len*side*t,ty=y-h+dy*t-bend*m;
        const f=(.032+rand()*.053)*m*h;
        line([[tx,ty],[tx+side*f*.45,ty+f]],leaf,h*.009);
      }
    }
  }
  for(let i=0;i<16;++i)palm(rand()*W,horizon,(32+rand()*92)*unit,(rand()-.5)*.24);
  palm(.947*W,horizon,342*unit,-.105);palm(.988*W,horizon,237*unit,-.13);
  palm(.398*W,horizon,185*unit,.08);palm(.37*W,horizon,112*unit,.095);
  rect(0,horizon-6*unit,W,7*unit,'#0e1828');
  for(let i=0;i<160;i++)rect(rand()*W,horizon-6*unit,rand()*5*unit,1.3*unit,'#ffbf6cbc');
  // Broken bands of reflected sky, attenuated with distance from the quay.
  rect(0,horizon,W,H-horizon,gradient(horizon,H,[[0,'#513a4a'],[.52,'#172436'],[1,'#060d18']]));
  const mirror=document.createElement('canvas');mirror.width=W;mirror.height=horizon;
  mirror.getContext('2d').drawImage(c,0,0);
  for(let i=1;i<Math.min(horizon,H-horizon);i++){
    ctx.globalAlpha=.48*Math.pow(1-i/horizon,1.5);
    ctx.drawImage(mirror,0,horizon-i-1,W,1,(rand()-.5)*(.5+i*.14),horizon+i,W,1);
  }
  ctx.globalAlpha=1;
  for(let i=0;i<12500;i++){
    const x=rand()*W,y=horizon+rand()*(H-horizon);
    rect(x,y,unit*(rand()*13+.5),unit*.85,rand()>.42?'#0c14252a':'#d7e4ff10');
  }
  for(let k=0;k<2;k++)line([[W*(.55+k*.008),horizon],[W*(.08+k*.025),H]],'#fbc08938',2*unit);
  return c;
}
