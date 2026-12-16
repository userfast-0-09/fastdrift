#pragma once
#include "Dynamics.hpp"
#include <array>
#include <span>
#include <stdexcept>
namespace fd {

struct TorqueSample { double rev, nm; };
class TorqueMap {
  std::span<const TorqueSample> points;
 public:
  explicit TorqueMap(std::span<const TorqueSample> data):points(data) {
    if(data.empty())throw std::invalid_argument("Empty torque curve");
    for(std::size_t i=1;i<data.size();i++)if(data[i-1].rev>=data[i].rev)
      throw std::invalid_argument("RPM must be strictly increasing");
  }
  double operator()(double rpm) const{
    auto next=std::lower_bound(points.begin(),points.end(),rpm,
      [](auto sample,double x){return sample.rev<x;});
    if(next==points.begin())return next->nm;
    if(next==points.end())return points.back().nm;
    auto prev=next-1;
    return std::lerp(prev->nm,next->nm,(rpm-prev->rev)/(next->rev-prev->rev));
  }
};
enum class Event:unsigned {Left=1,Right=2,Hood=4,Boot=8,Roof=16,Lamps=32,Wipers=64,SignalL=128,SignalR=256};
class Coachwork {
  unsigned mask=0;
 public:
  Body state;
  bool dispatch(Event event,double speed){
    const auto bit=static_cast<unsigned>(event);
    if(bit<32 && std::abs(speed)>.65)return false;
    if(event==Event::Roof) mask&=~8u;
    if(event==Event::Boot && state.roof>0 && state.roof<1)return false;
    mask^=bit;return true;
  }
  void advance(double dt,double speed,double brake,double rainfall){
    if(std::abs(speed)>.65)mask&=~15u;
    actuate(state,dt,mask,std::abs(speed),brake,rainfall);
  }
};
enum class Box { Manual, DualClutch };
struct AxleTorques {double minusX,plusX;};
class Transmission {
  double oldRatio=0, ratio=0, duration=0.1, remaining=0;
  Box type;
 public:
  Shaft shaft;
  Transmission(Box box,double first,double idle):oldRatio(first),ratio(first),type(box){shaft.rpm=idle;}
  bool select(double next,double speed){
    if(remaining>0 || (next*ratio<0 && std::abs(speed)>3))return false;
    oldRatio=ratio;ratio=next;
    remaining=duration=type==Box::DualClutch?.096:.21;
    return true;
  }
  AxleTorques advance(const TorqueMap& map,double dt,double gas,double clutch,
                      double left,double right,double wheelI,double crankI,double idle,
                      double limitRpm,double boostLimit,double lsd,double yawError,
                      double traction,double speed){
    if(!(dt>0 && dt<=.002 && wheelI>0 && crankI>0))throw std::domain_error("Invalid substep");
    transmit(shaft,dt,gas,clutch,ratio,oldRatio,1-remaining/duration,type==Box::DualClutch,
        left,right,wheelI,crankI,map(shaft.rpm),idle,limitRpm,boostLimit,lsd,
        yawError,traction,shaft.rpm>=limitRpm,speed);
    remaining=std::max(0.,remaining-dt);
    return {.5*shaft.drive-shaft.bias,.5*shaft.drive+shaft.bias};
  }
};
struct Vec3 {
  double x,y,z;
  Vec3 operator+(Vec3 b)const{return {x+b.x,y+b.y,z+b.z};}
  Vec3 operator-(Vec3 b)const{return {x-b.x,y-b.y,z-b.z};}
  Vec3 operator*(double k)const{return {x*k,y*k,z*k};}
  double dot(Vec3 b)const{return x*b.x+y*b.y+z*b.z;}
  Vec3 cross(Vec3 b)const{return {y*b.z-z*b.y,z*b.x-x*b.z,x*b.y-y*b.x};}
  Vec3 unit()const{return *this*(1/std::sqrt(std::max(1e-14,dot(*this))));}
};
// Five independent distance constraints plus prescribed wheel-centre travel.
// A double wishbone uses two pairs sharing outer joints and one tie rod.
// A multi-link axle uses five distinct outer joints. SI body coordinates.
struct Link { Vec3 pivot, hub; };
struct Upright {
  Vec3 centre{},x{1,0,0},y{0,1,0},z{0,0,1};
  Vec3 rotate(Vec3 v)const{return x*v.x+y*v.y+z*v.z;}
  Vec3 angles(Vec3 top,Vec3 bottom)const{
    const auto axis=rotate(top-bottom);
    return {atan2(-x.y,x.x),atan2(-axis.z,axis.y),atan2(z.x,z.z)};
  }
};
class LinkSolver {
  std::array<Link,5> links;
 public:
  explicit LinkSolver(std::array<Link,5> init):links(init){}
  // Solve the 5x5 Jacobian with partial pivoting. Keep the last valid pose
  // if the prescribed travel cannot be reached or a linkage is singular.
  bool solve(Upright& out,double travel,double rack)const{
    Upright q=out;q.centre.y=travel;
    for(int k=0;k<14;k++){
      double a[5][6]{},maxErr=0;
      for(int i=0;i<5;i++){
        const auto& l=links[i];
        Vec3 arm=q.rotate(l.hub);
        Vec3 delta=q.centre+arm-l.pivot-Vec3{i==4?rack:0,0,0};
        Vec3 ref=l.hub-l.pivot;
        Vec3 grad=arm.cross(delta);
        a[i][0]=delta.x;a[i][1]=delta.z;a[i][2]=grad.x;a[i][3]=grad.y;a[i][4]=grad.z;
        a[i][5]=.5*(ref.dot(ref)-delta.dot(delta));
        maxErr=std::max(maxErr,std::abs(a[i][5]));
      }
      if(maxErr<1e-10){out=q;return true;}
      for(int j=0;j<5;j++){
        int pivot=j;
        for(int i=j+1;i<5;i++)if(abs(a[i][j])>abs(a[pivot][j]))pivot=i;
        if(abs(a[pivot][j])<1e-10)return false;
        std::swap(a[pivot],a[j]);const double val=a[j][j];
        for(int c=j;c<=5;c++)a[j][c]/=val;
        for(int i=0;i<5;i++)if(i!=j){
          double f=a[i][j];for(int c=j;c<=5;c++)a[i][c]-=f*a[j][c];
        }
      }
      Vec3 omega{a[2][5],a[3][5],a[4][5]};
      q.centre=q.centre+Vec3{a[0][5],0,a[1][5]};
      q.x=(q.x+omega.cross(q.x)).unit();
      q.z=q.x.cross(q.y+omega.cross(q.y)).unit();
      q.y=q.z.cross(q.x).unit();
    }
    return false;
  }
};
} // namespace fd
