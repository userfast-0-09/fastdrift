#include "../engine/Vehicle.hpp"
#include <cassert>
#include <iostream>
#include <iomanip>
using namespace fd;
int main(){
  constexpr std::array<TorqueSample,3> points{{{720,250},{2000,420},{6500,370}}};
  TorqueMap map(points); assert(map(1360)==335);
  Transmission box(Box::DualClutch,12,720);
  Coachwork car; assert(car.dispatch(Event::Hood,0));assert(!car.dispatch(Event::Roof,8));
  for(int i=0;i<1500;i++){
    car.advance(.002,0,.1,.7);
    if(i==750)assert(box.select(8,16));
    auto t=box.advance(map,.002,.85,0,37,35,1.3,.28,720,7000,.8,.55,.3,1,11);
    assert(abs(t.minusX+t.plusX-box.shaft.drive)<1e-7);
  }
  assert(car.state.bonnet==1 && car.state.water>.5);
  for(bool front:{true,false}){
    LinkSolver solver({{
      {{-.43,.15,.25},{-.06,.16,-.02}},{{-.43,.15,-.25},{-.06,.16,front?-.02:-.09}},
      {{-.49,-.13,.25},{-.04,-.14,.01}},{{-.49,-.13,-.25},{-.04,-.14,front?.01:-.08}},
      {{-.45,.005,.14},{-.04,0,.16}}
    }});
    Upright u;
    for(int i=-6;i<=6;i++){
      assert(solver.solve(u,i*.01,front?.007:0));
      assert(abs(u.x.dot(u.y))<1e-10);
      assert(abs(u.centre.y-i*.01)<1e-10);
    }
  }
  Corner w;Shaft s;Body b;s.rpm=810;
  for(int i=0;i<1500;i++){
    suspension(w,.002,4400,3900,1,1,.1,1.5,1);
    contact(w,.002,4400,3900,.14,.12,18,2,20.52,1.1,.2,0,0,0);
    transmit(s,.002,i<1300?.96:.01,0,11,13,1,1,36,35,1.6,.27,490,810,7000,.75,.55,.13,.92,0,23);
    actuate(b,.002,97,0,.2,1);
  }
  impact(b,s,w,14,1400,.22,.1,.995);
  std::cout<<std::setprecision(17);
  for(double val:{w.longitudinal,w.lateral,w.temp,w.wear,w.pressure,w.camber,w.toe,s.rpm,s.boost,s.drive,s.bias,b.nose,b.energy,b.water,b.sweep})
    std::cout<<val<<"\n";
}
