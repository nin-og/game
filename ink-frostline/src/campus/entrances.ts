import * as THREE from 'three';
import { box, group, M, sign } from './kit';
import type { Obstacle } from './sports';

const glass = new THREE.MeshPhysicalMaterial({color:'#42657b', metalness:.42, roughness:.09,
  clearcoat:1, envMapIntensity:1.55, transparent:true, opacity:.72});
const bronze = new THREE.MeshStandardMaterial({color:'#b88650', metalness:.66, roughness:.34});
function doors(p: THREE.Group, w: number, h: number, panels: number) {
  box(p,w,h,.08,glass,0,h/2,0);
  for(let i=0;i<=panels;i++) box(p,.09,h,.14,M.iron,w*(i/panels-.5),h/2,.04);
  for(const y of [.12,2.45,h]) box(p,w,.11,.16,M.iron,0,y,.04);
  for(const e of [-1,1]) box(p,.05,.78,.1,bronze,e*.17,1.3,.15);
}
function fascia(p: THREE.Group, text: string, w:number, y:number, z:number) {
  box(p,w,1.14,.24,M.dark,0,y,z);
  sign(p,[text],w-.18,1.03,0,y,z+.13,0,'#182536','#fff2cb');
  box(p,w,.065,.15,M.lamp,0,y-.57,z+.09);
  box(p,w+.18,.11,.44,M.snow,0,y+.62,z);
}
export function entrances(g: THREE.Group,name:string,k:THREE.Vector3,solid:Obstacle) {
  if(name.startsWith('Hostel_')) {
    const label=name.slice(7).toUpperCase()+' HOSTEL';
    const front=k.z*.424;
    const p=group(g,0,front);
    const w=10, reach=2.3;
    const lobby=group(p,0,.15);
    lobby.position.y=.68;
    doors(lobby,w*.72,3.25,6);
    box(p,w, .28, reach+1,M.slab,0,4,reach/2-.42);
    fascia(p,label,w,4.26,reach+.06);
    for(const side of [-1,1]) {
      const x=side*(w/2-.4);
      box(p,.5,4,.55,M.granite,x,2,reach-.38);
      box(p,.08,3.2,.08,M.lamp,x,2,reach-.08);
      for(let i=0;i<5;i++) box(p,.11,3.4,.34,bronze,side*(w*.37+i*.17),2.3,.29);
    }
    for(let i=0;i<4;i++) box(p,w,.17*(4-i),.52,M.slab,0,.085*(4-i),.4+i*.5);
    solid(0,front+1,w,2.4);
  }
}
