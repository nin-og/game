export type Chassis = {
  x:number; z:number; y:number; vy:number; speed:number; angle:number;
  pitch:number; roll:number; airborne:boolean;
};

// Track the contact plane at both axles. When the terrain falls away faster
// than gravity can pull the car down, the wheels lose contact.
export function suspension(d:Chassis, dt:number, height:(x:number,z:number)=>number) {
  const c=Math.cos(d.angle), s=Math.sin(d.angle);
  const sample=(u:number,v:number)=>height(d.x+c*u-s*v,d.z+s*u+c*v);
  const front=sample(1.3,0), rear=sample(-1.3,0);
  const floor=Math.max(sample(0,0),(front+rear)*.5);
  const grade=(front-rear)/2.6;
  const side=(sample(0,.85)-sample(0,-.85))/1.7;
  const next=d.y+d.vy*dt-4.905*dt*dt;
  let impact=0;
  if(next>floor+1e-5 && (d.airborne || d.vy>grade*d.speed+9.81*dt)){
    d.y=next;
    d.vy-=9.81*dt;
    d.airborne=true;
  } else {
    if(d.airborne) impact=Math.max(0,grade*d.speed-d.vy);
    d.airborne=false;
    d.y=floor;
    d.vy=grade*d.speed;
    d.speed-=9.81*grade*dt/(1+grade*grade);
  }
  const pitch=d.airborne?Math.atan2(d.vy*Math.sign(d.speed),Math.max(8,Math.abs(d.speed))):Math.atan(grade);
  d.pitch+=(pitch-d.pitch)*(1-Math.exp(-(d.airborne?4:22)*dt));
  d.roll+=((d.airborne?0:-Math.atan(side))-d.roll)*(1-Math.exp(-16*dt));
  return impact;
}
