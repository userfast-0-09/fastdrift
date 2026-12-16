#pragma once
#include <cmath>
#include "Links.hpp"
#include <algorithm>
namespace fd {
using std::floor; using std::sin; using std::cos; using std::exp; using std::sqrt; using std::abs;
using std::atan; using std::atan2; using std::tanh; using std::min; using std::max;

// SI except temperatures in C, gauge pressure in kPa, engine speed in rpm.
// A deliberately small arithmetic subset is lowered to ES modules for WebGL.
// BEGIN SHARED
struct Corner {
  double temp=54, carcass=46, pressure=211, wear=0, cold=185;
  double jounce=0, damper=0, camber=0, caster=0, toe=0, arm=0;
  double longitudinal=0, lateral=0, mz=0, slipPower=0, dirt=0, salt=0;
};
struct Shaft {
  double rpm=0, turbine=0, boost=0, vent=0, oil=63, clutchHeat=38;
  double drive=0, bias=0, clutchA=0, clutchB=0, coolant=0, broken=0;
};
struct Body {
  double nose=0, tail=0, left=0, right=0, glass=0, energy=0, force=0;
  double spoiler=0, roof=0, doorL=0, doorR=0, bonnet=0, boot=0;
  double sweep=0, phase=0, lamps=0, turn=0, water=0;
};
inline double limit(double x,double a,double b){return min(b,max(x,a));}
inline double approach(double x,double target,double k,double dt){return x+(target-x)*(1-exp(-k*dt));}
inline double signum(double x){return x>0?1:(x<0?-1:0);}
inline double mf(double x,double B,double C,double E){
  double bx=B*x;
  return sin(C*atan(bx-E*(bx-atan(bx))));
}
inline double weight(double x,double B,double C,double E,double shift){
  double p=B*(x+shift);
  double q=B*shift;
  return cos(C*atan(p-E*(p-atan(p))))/max(0.001,cos(C*atan(q-E*(q-atan(q)))));
}
// Load- and camber-dependent pure slips, normalized combined-slip cosine
// weights, induced side force and pneumatic trail. Game fit, no OEM data.
// Positive kappa drives the tire. Positive alpha requires leftward reaction.
inline void contact(Corner& w,double h,double fz,double f0,double kappa,double alpha,
                    double vx,double vy,double spinSpeed,double grip,double wet,double race,
                    double onRoad,double winter){
  double z=max(0.0,fz);
  double d=limit(z/f0-1,-1,1.8);
  double g=w.camber;
  double K=limit(kappa,-4,4);
  double A=limit(alpha,-1.56,1.56);
  double speed=abs(vx);
  double hot=(w.temp-82)/85;
  w.pressure=(w.cold+101.325)*(w.carcass+273.15)/293.15-101.325;
  double dp=(w.pressure-226)/145;
  double rubber=limit(1-0.21*hot*hot-0.14*dp*dp-0.45*w.wear*w.wear,0.43,1);
  double water=1-wet*(0.15+0.33*limit(speed/58,0,1));
  double mu=grip*rubber*water;
  double Cx=1.65-0.49*race;
  double Dx=z*mu*(1-0.065*d)*(1-0.65*g*g);
  double Kx=z*(18.7-0.8*d)*exp(-0.15*d)*(1-0.09*dp);
  double Bx=Kx/max(1.0,Cx*Dx);
  double X=K;
  double Ex=limit((0.39+0.15*d-0.03*d*d)*(1-0.08*signum(X)),-1,1);
  double Fx0=Dx*mf(X,Bx,Cx,Ex);
  double Cy=1.39-0.28*race;
  double Dy=z*mu*(1-0.076*d)*(1-1.6*g*g);
  double Ky=19.5*f0*sin(2*atan(z/(1.79*f0)))*(1-0.32*abs(g))*(1-0.08*dp);
  double By=Ky/max(1.0,Cy*Dy);
  double Y=A+0.026*g;
  double Ey=limit((-0.41-0.24*d)*(1-(0.04+1.6*g)*signum(Y)),-1,1);
  double Svy=z*(0.14+0.02*d)*g;
  double Fy0=Dy*mf(Y,By,Cy,Ey)+Svy;
  double Gx=weight(A,10.8*cos(atan(8.7*K)),1.02,0.05+0.02*d,0.001);
  double Gy=weight(K,9.3*cos(atan(6.7*(A-0.002))),1.02,-0.05+0.03*d,0.002*d);
  double Svyk=Dy*(0.009+0.005*d+0.15*g)*cos(atan(7*A))*sin(1.8*atan(9*K));
  double fx=Fx0*Gx;
  double fy=-(Fy0*Gy+Svyk)*limit(speed+abs(vy),0,1);
  double envelope=max(1.0,sqrt(fx*fx/max(1.0,Dx*Dx)+fy*fy/max(1.0,Dy*Dy)));
  w.longitudinal=fx/envelope;
  w.lateral=fy/envelope;
  double trail=0.046*(1-0.18*d)*cos(1.17*atan(7.5*sqrt(Y*Y+0.7*K*K)));
  w.mz=-trail*w.lateral+0.008*z*g*cos(atan(9*A));
  w.slipPower=max(0.0,w.longitudinal*(spinSpeed-vx)-w.lateral*vy);
  double conduction=53*(w.temp-w.carcass);
  w.temp=limit(w.temp+h*(0.37*w.slipPower-conduction-(13+1.32*speed+105*wet)*(w.temp-21))/5600,5,220);
  w.carcass+=h*(conduction-(8+0.28*speed)*(w.carcass-21))/13200;
  w.wear=limit(w.wear+h*w.slipPower*(1+max(0.0,w.temp-110)*0.024)/125000000,0,1);
  double spray=limit((speed+abs(spinSpeed-vx))/28,0,1)*limit(z/f0,0,1.5);
  w.dirt=limit(w.dirt+h*(spray*(0.0006+0.039*(1-onRoad))*(1+1.9*wet)-wet*0.018*w.dirt),0,1);
  w.salt=limit(w.salt+h*(0.022*winter*spray-0.03*wet*w.salt),0,1);
}
// Five-link solutions in 10 mm intervals. See tools/geometry.cpp.
inline double lookup(double front,double travel,double channel){
  double row=limit(10+100*travel,0,20.9999);
  double lo=floor(row);
  double at=((front>0?0:22)+lo)*3+channel;
  return poses[int(at)]+(row-lo)*(poses[int(at)+3]-poses[int(at)]);
}
inline void suspension(Corner& w,double h,double load,double nominal,double front,
                       double side,double steer,double camberDeg,double tune){
  double k=(front>0?41500:38000)*(1+0.11*tune);
  double j=w.jounce;
  double bump=max(0.0,j-0.061);
  double top=max(0.0,-j-0.072);
  double restoring=k*j+2600000*bump*bump-1700000*top*top;
  double damping=w.damper>0?2850:3900;
  w.damper+=h*(load-nominal-restoring-damping*w.damper)/max(38.0,nominal/10);
  w.jounce=limit(j+w.damper*h,-0.095,0.105);
  w.caster=front*lookup(front,w.jounce,1);
  w.camber=side*(-lookup(front,w.jounce,0)-camberDeg*0.017453293)+sin(steer)*sin(w.caster);
  w.toe=side*limit(lookup(front,w.jounce,2)-(front>0?0.0003:0.0018)+0.085*w.arm,-0.12,0.12);
}
// Semi-implicit friction impulse at the clutch. Clutch capacities crossfade
// across shafts, and the wheel equation must not add reflected inertia twice.
inline void transmit(Shaft& s,double h,double gas,double pedal,double ratio,double previous,
                     double blend,double dual,double omegaL,double omegaR,double Iw,double Ie,
                     double torque,double idle,double redline,double maxBoost,double lock,
                     double yawError,double traction,double cut,double airSpeed){
  double rev=limit(s.rpm/redline,0,1);
  double exhaust=gas*limit((rev-0.09)*2.1,0,1);
  s.turbine=approach(s.turbine,exhaust,exhaust>s.turbine?3.5:1.55,h);
  double target=maxBoost*s.turbine*s.turbine;
  double valve=limit((s.boost-target*gas-0.10)*7,0,1)*(1-gas);
  s.vent=valve*s.boost;
  s.boost=limit(s.boost+h*(7.5*(target*gas-s.boost)-22*s.vent),0,maxBoost);
  double we=s.rpm*0.104719755;
  double wi=idle*0.104719755;
  double road=(omegaL+omegaR)*0.5;
  double engine=torque*gas*(1+s.boost*0.74)/(1+maxBoost*0.74)*traction;
  engine*=limit((145-s.oil)/23,0.20,1);
  engine-=(12+s.rpm*0.0065)*(1-gas);
  if(cut>0) engine=-0.08*torque;
  engine+=limit((wi-we)*Ie*38,0,torque*0.65);
  we+=engine*h/Ie;
  double ramp=limit((s.rpm-idle*0.79)/(0.52*idle),0,1);
  double engage=(1-pedal)*max(ramp,limit((abs(road*ratio)-wi)/40,0,1))*(1-s.broken);
  if(gas<0.03 && abs(road*ratio)<wi) engage=0;
  if(ratio==0) engage=0;
  double mixA=dual>0?blend:limit((blend-0.55)/0.45,0,1);
  double mixB=dual>0?1-blend:0;
  double capacity=max(210.0,torque*1.65)*engage*limit(1-(s.clutchHeat-250)/500,0.28,1);
  double slipA=we-road*ratio;
  double slipB=we-road*previous;
  s.clutchA=limit(slipA/(h*(1/Ie+0.5*ratio*ratio/Iw)),-capacity,capacity)*mixA;
  s.clutchB=limit(slipB/(h*(1/Ie+0.5*previous*previous/Iw)),-capacity,capacity)*mixB;
  we-=h*(s.clutchA+s.clutchB)/Ie;
  s.rpm=limit(we*9.54929659,idle*0.78,redline+200);
  s.drive=0.92*(s.clutchA*ratio+s.clutchB*previous);
  double heat=abs(s.clutchA*slipA)+abs(s.clutchB*slipB);
  s.clutchHeat=limit(s.clutchHeat+h*(heat-21*(s.clutchHeat-32))/5600,20,650);
  s.oil=limit(s.oil+h*(0.005*max(0.0,engine*we)+490-(s.oil-22)*(6+0.21*airSpeed)*(1-0.88*s.coolant))/2100,20,170);
  double cap=abs(s.drive)*0.44+80;
  double visc=lock*cap*tanh((omegaL-omegaR)*0.26);
  double vector=limit(yawError*120,-0.12*abs(s.drive),0.12*abs(s.drive));
  s.bias=limit(visc-vector,-cap,cap);
}
inline void impact(Body& body,Shaft& s,Corner& w,double speed,double mass,double restitution,double x,double z){
  double available=0.5*mass*speed*speed*(1-restitution*restitution);
  double crush=limit((available-2200)/245000,0,0.55);
  double force=mass*(1+restitution)*speed/0.098;
  body.energy+=min(available,245000*crush);
  body.force=force;
  body.nose=limit(body.nose+crush*max(z,0.0),0,0.55);
  body.tail=limit(body.tail+crush*max(-z,0.0),0,0.51);
  body.left=limit(body.left+crush*max(-x,0.0),0,0.31);
  body.right=limit(body.right+crush*max(x,0.0),0,0.31);
  body.glass=max(body.glass,limit((force-135000)/200000,0,1));
  w.arm=limit(w.arm+crush*(1.95*abs(x)+0.17),0,1);
  s.coolant=limit((body.nose-0.095)*3,0,1);
  if(body.tail>0.435 || body.nose>0.49) s.broken=1;
}
inline double servo(double x,double target,double rate,double h){
  return x+limit(target-x,-rate*h,rate*h);
}
inline void actuate(Body& b,double h,double mask,double speed,double brake,double rain){
  double parked=speed<0.65?1:0;
  b.doorL=servo(b.doorL,(int(mask)&1)?parked:0,1.35,h);
  b.doorR=servo(b.doorR,(int(mask)&2)?parked:0,1.35,h);
  b.bonnet=servo(b.bonnet,(int(mask)&4)?parked:0,1.05,h);
  b.boot=servo(b.boot,(int(mask)&8)?parked:0,1.16,h);
  b.roof=servo(b.roof,(int(mask)&16)?1:0,0.27,h);
  b.spoiler=approach(b.spoiler,limit((speed-17)/17+brake*limit(speed/16,0,1),0,1),4.8,h);
  b.water=approach(b.water,rain,rain>0?0.56:0.043+speed*0.002,h);
  b.lamps=(int(mask)&32)?1:0;
  b.turn=(int(mask)>>7)&3;
  if((int(mask)&64) || b.phase>0){
    b.phase+=h*(rain>0?1.32:0.76);
    if(b.phase>=1) b.phase=0;
    b.sweep=0.5-0.5*cos(6.283185307*b.phase);
  }
}
// END SHARED
} // namespace fd
