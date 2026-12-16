#include "../engine/Vehicle.hpp"
#include <iostream>
#include <iomanip>
using namespace fd;

// Produce a deterministic ride-height table for the hot loop. The rack
// contribution is applied continuously using the current Ackermann angle.
int main(){
  std::cout<<std::setprecision(10);
  for(bool front:{true,false}){
    Vec3 upper{-.06,.16,-.021},lower{-.04,-.14,.011};
    LinkSolver solver({{
      {{-.38,.117,.225},upper},{{-.38,.117,-.24},front?upper:Vec3{-.06,.16,-.088}},
      {{-.475,-.118,.23},lower},{{-.475,-.118,-.23},front?lower:Vec3{-.04,-.14,-.081}},
      {{front?-.458:-.402,.005,.166},{-.04,0,.165}}
    }});
    Upright q;
    for(int i=-10;i<=11;i++){
      if(!solver.solve(q,.01*i,0))return 1;
      const auto angles=q.angles(upper,lower);
      std::cout<<-angles.x<<" "<<angles.y<<" "<<angles.z<<"\n";
    }
  }
}
