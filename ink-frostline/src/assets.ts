import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE, carPaint, glowTexture } from './materials';

const P = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
const add = (geo: THREE.BufferGeometry, mat: THREE.Material, pos: THREE.Vector3 | null, parent: THREE.Object3D) => {
  const m = new THREE.Mesh(geo, mat);
  if (pos) m.position.copy(pos);
  parent.add(m);
  return m;
};
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, parent: THREE.Object3D) {
  const d = b.clone().sub(a);
  const m = add(new THREE.CylinderGeometry(r, r, d.length(), 8), mat, a.clone().addScaledVector(d, 0.5), parent);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}
function disc(p: THREE.Vector3, r: number, t: number, mat: THREE.Material, parent: THREE.Object3D) {
  const m = add(new THREE.CylinderGeometry(r, r, t, 24), mat, p, parent);
  m.rotation.x = Math.PI / 2;
  return m;
}
function grid(rows: number, cols: number, fn: (u: number, v: number) => THREE.Vector3) {
  const v: number[] = [], ix: number[] = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) v.push(...fn(i / rows, j / cols).toArray());
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = i * (cols + 1) + j, b = a + cols + 1;
    ix.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((v.length / 3) * 2), 2));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}
function loft(st: [number, number, number, number][], mat: THREE.Material, parent: THREE.Object3D, z = 0, sq = 0.55) {
  const c = new THREE.CatmullRomCurve3(st.map(s => new THREE.Vector3(s[0], s[1], s[2])));
  const w = new THREE.CatmullRomCurve3(st.map(s => new THREE.Vector3(s[3], s[0], 0)));
  const pw = (x: number) => Math.sign(x) * Math.pow(Math.abs(x), sq);
  return add(grid(16, 14, (u, v) => {
    const s = c.getPoint(u), a = v * Math.PI * 2, end = Math.min(1, Math.sin(Math.PI * (0.04 + u * 0.92)) * 3), half = w.getPoint(u).x;
    return P(s.x, (s.y + s.z) / 2 + pw(Math.sin(a)) * (s.z - s.y) / 2 * end, z + pw(Math.cos(a)) * half * end);
  }), mat, null, parent);
}

export interface VehicleDef {
  id: number;
  name: string;
  role: string;
  speed: number;
  lock: number;
}

// +22% faster top speeds across all 8 vehicles for punchier arcade combat
export const VEHICLE_DEFS: VehicleDef[] = [
  { id: 0, name: 'Raven GT', role: 'JDM Coupe • Balanced', speed: 19.8, lock: 0.72 },
  { id: 1, name: 'Ironclad', role: 'Muscle Coupe • Heavy', speed: 18.8, lock: 0.63 },
  { id: 2, name: 'Polar X', role: 'Off-Road SUV • Armored', speed: 16.8, lock: 0.60 },
  { id: 3, name: 'Volt V12', role: 'Electric Hypercar • Rapid', speed: 21.5, lock: 0.75 },
  { id: 4, name: 'Blizzard RS', role: 'WRC Rally • Agile', speed: 18.2, lock: 0.80 },
  { id: 5, name: 'Frostbite', role: 'Rally Buggy • Drift King', speed: 17.7, lock: 0.84 },
  { id: 6, name: 'Ghostline', role: 'Stealth Hypercar • Top Speed', speed: 22.7, lock: 0.77 },
  { id: 7, name: 'Icebreaker', role: 'Track Hypercar • Grip Ace', speed: 22.1, lock: 0.82 },
];

const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) =>
  add(new THREE.BoxGeometry(w, h, d), mat, P(x, y, z), parent);

/** Per-vehicle rear turbo / afterburner cones + soft glow sprites (hidden when idle). */
function attachTurboFx(
  parent: THREE.Object3D,
  mounts: [number, number, number][],
  outerColor: string,
  scaleLen = 1.0,
  radius = 0.14,
): (boosting: boolean) => void {
  const group = new THREE.Group();
  group.visible = false;
  parent.add(group);
  const outerMat = new THREE.MeshBasicMaterial({
    color: outerColor, transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: '#ffffff', transparent: true, opacity: 0.92,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const nozzles: THREE.Group[] = [];
  for (const [x, y, z] of mounts) {
    const n = new THREE.Group();
    n.position.set(x, y, z);
    const outer = new THREE.Mesh(new THREE.ConeGeometry(radius, 1.45 * scaleLen, 10), outerMat);
    outer.rotation.z = Math.PI / 2; // tip points toward -x (behind car)
    outer.position.x = -0.72 * scaleLen;
    const core = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.5, 0.95 * scaleLen, 8), coreMat);
    core.rotation.z = Math.PI / 2;
    core.position.x = -0.45 * scaleLen;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture, color: outerColor, transparent: true, opacity: 0.65,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    sp.position.x = -0.18;
    sp.scale.setScalar(radius * 9.5);
    n.add(outer, core, sp);
    group.add(n);
    nozzles.push(n);
  }
  return (boosting: boolean) => {
    group.visible = boosting;
    if (!boosting) return;
    const t = performance.now() * 0.045;
    for (let i = 0; i < nozzles.length; i++) {
      const flick = 0.82 + Math.sin(t + i * 2.1) * 0.24 + Math.cos(t * 1.9 + i) * 0.14;
      nozzles[i]!.scale.set(flick, 0.92 + flick * 0.14, 0.92 + flick * 0.14);
    }
    outerMat.opacity = 0.72 + Math.sin(t * 1.3) * 0.18;
  };
}

// Metres. Half length, half track envelope, axle, tyre, belt, roof,
// rear glass foot, leading windshield edge, roof centre, flatness and wing rise.
const bodies = [
  [2.29,1.00,1.36,.355,.87,1.36,-1.74,1.08,-.32,2.25,.11],
  [2.48,1.055,1.47,.397,.97,1.42,-1.86,.94,-.5,3.1,0],
  [2.37,1.075,1.43,.452,1.18,1.87,-2.17,1.24,-.53,4.2,0],
  [2.34,1.06,1.41,.373,.81,1.22,-1.71,1.58,.02,2,.18],
  [2.07,.968,1.27,.353,.91,1.53,-1.94,1.17,-.42,3.4,.49],
  [1.96,1.02,1.21,.441,1.01,1.55,-1.38,1.26,-.06,2.6,.31],
  [2.4,1.075,1.43,.384,.78,1.17,-1.86,1.61,-.04,2.35,0],
  [2.36,1.09,1.39,.39,.825,1.24,-1.59,1.33,-.08,2.1,.43],
];

export function buildVehicle(index = 0, color = '#1f6fd1'): THREE.Group {
  const id = ((index%8)+8)%8;
  const [L,W,A,R,B,H,back,front,apex,power,wing] = bodies[id];
  const root=new THREE.Group(), shell=new THREE.Group();
  root.add(shell);
  const paint=carPaint(color).clone();
  paint.side=THREE.DoubleSide;
  paint.metalness=.44;
  const dark=new THREE.MeshStandardMaterial({color:'#151b23',roughness:.39,metalness:.38,side:THREE.DoubleSide});
  const rubber=new THREE.MeshStandardMaterial({color:'#111419',roughness:.86});
  const rim=new THREE.MeshStandardMaterial({color:id===4?'#e1ab58':'#c4ced8',metalness:.83,roughness:.25});
  const glass=new THREE.MeshPhysicalMaterial({color:'#102031',metalness:.64,roughness:.095,clearcoat:1,side:THREE.DoubleSide});
  const head=new THREE.MeshStandardMaterial({color:'#e7ffff',emissive:'#bbebff',emissiveIntensity:3});
  const tail=new THREE.MeshStandardMaterial({color:'#e31329',emissive:'#ff1427',emissiveIntensity:1.65});
  const curve=(fn:(u:number)=>THREE.Vector3,r:number,m:THREE.Material,n=24)=>{
    const path=new THREE.CatmullRomCurve3(Array.from({length:n+1},(_,i)=>fn(i/n)));
    return add(new THREE.TubeGeometry(path,n,r,8,false),m,null,shell);
  };
  const bell=(x:number)=>Math.exp(-x*x);
  const fall=(x:number)=>Math.pow(Math.abs(x/L),6);
  const haunch=[.09,.06,.036,.136,.08,.185,.158,.14][id];
  const taper=[.145,.08,.065,.195,.11,.24,.19,.13][id];
  const width=(x:number)=>W*(1-haunch+haunch*bell((Math.abs(x)-A)/.57)-taper*fall(x));
  const deck=(x:number)=>B-(id===2 ? .012 : .035)*x-[.17,.1,.07,.22,.13,.19,.23,.18][id]*fall(x)*(x>0?1:.4);
  const flare=(x:number)=>.04+(.115+.12*(id===6?1:0))*bell((Math.abs(x)-A)/.55);
  const bottom=R*(id===2||id===5 ? .72:.42);
  const arch=(x:number)=>{
    const q=Math.abs(Math.abs(x)-A)/(R+.066);
    return q>=1?bottom:Math.max(bottom,R+(R+.066)*Math.sqrt(1-q*q));
  };
  // Continuous crown, swept shoulders and recessed rockers, sampled along the wheelbase.
  function section(x:number,t:number) {
    const w=width(x),edge=arch(x),f=flare(x),h=deck(x);
    const lip=Math.max(h+f,edge+.045);
    const pts=[[0,h],[.44*w,h-.016],[.70*w,h+.012],[.85*w,lip],[.961*w,lip-.023],
      [w,lip*.75+edge*.25],[.978*w,lip*.46+edge*.54],[.956*w,edge],[.65*w,edge],[.64*w,bottom],[0,bottom]];
    const i=Math.min(9,Math.floor(t)),a=t-i;
    const val=(k:number)=>{
      const p=pts[Math.max(0,i-1)][k],q=pts[i][k],r=pts[i+1][k],s=pts[Math.min(10,i+2)][k];
      return q+.5*a*(r-p+a*(2*p-5*q+4*r-s+a*(3*(q-r)+s-p)));
    };
    return P(x,val(1),val(0));
  }
  const foot=(x:number)=>deck(x)+.017;
  const canopy=(u:number,v:number)=>{
    const x=back+(front-back)*u;
    const t=(x-apex)/(x<apex?apex-back:front-apex);
    const lift=Math.max(0,1-Math.pow(Math.abs(t),power));
    const z=width(x)*([.775,.81,.88,.72,.85,.74,.69,.76][id]-.13*lift)*v;
    return P(x,foot(x)-.055+(H-foot(x)+.055)*lift*(1-.10*v*v-.9*Math.pow(v,10)),z);
  };
  const steerers:THREE.Group[]=[],spinners:THREE.Group[]=[];
  for(const side of [-1,1]){
    const panel=(u:number,v:number)=>{
      const p=section((u*2-1)*L,v*10); p.z*=side;return p;
    };
    const skin=grid(176,40,panel);

    add(skin,paint,null,shell);
    // Sculpted end caps with a convex centre and a recessed grille.
    const end=(u:number,v:number)=>{
      const p=section(side*L,u*10);
      const mid=.53*deck(side*L)+.47*bottom;
      // A broad convex fascia with a common tangent where the two halves meet.
      const bulge=.105*(1-(1-v)**4);
      return P(p.x+side*bulge,p.y*(1-v)+mid*v,p.z*(1-v));
    };
    for(const e of [-1,1])add(grid(40,16,(u,v)=>{
      const p=end(u,v);p.z*=e;return p;
    }),paint,null,shell);
    // Follow the actual skin for panel gaps, intake reveals and racing stripes.
    const bodyPoint=(x:number,t:number,offset=.007)=>{
      const p=section(x,t);
      p.z=side*(p.z+offset);
      return p;
    };
    const door=A-R-.13;
    for(const e of [-1,1])curve(u=>bodyPoint(e*(door-.12*u*u),3.8+u*3.1),.008,dark);
    curve(u=>bodyPoint(-door+.12+u*.21,5.05,.018),.022,rim);
    if([0,3,6,7].includes(id)){
      add(grid(20,9,(u,v)=>bodyPoint(-door+.11+u*.61,5.23+v*(1-u*.89)*1.32,.012)),dark,null,shell);
      for(const k of [0,1])curve(u=>bodyPoint(-door+.15+u*.39,5.39+(1-u*.87)*k*.39,.019),.009,rim);
    }
    if(id===1||id===4||id===7){
      add(grid(45,6,(u,v)=>{
        const p=bodyPoint(-L+2*L*u,.16+v*.43,0); p.y+=.009; return p;
      }),id===4?tail:dark,null,shell);
    }
    if(id===2||id===5){
      const rail = (u:number) => canopy(.24+u*.47,side*.7).add(P(0,.068,0));
      curve(rail,.035,dark);
      for(const u of [0,.5,1])rod(rail(u),rail(u).add(P(0,-.116,0)),.038,dark,shell);
      if(id===5){
        for(const t of [.25,.68])curve(u=>canopy(t,2*u-1).add(P(0,.032,0)),.043,dark);
      }
      curve(u=>bodyPoint((u*2-1)*door,6.2,.035),.075,dark);
    }
    curve(u=>P((2*u-1)*(A-R-.07),bottom+.045,side*width((2*u-1)*(A-R-.07))*.97),.047,dark);
    const sill=(u:number)=>canopy(u,side*.986);
    curve(sill,.028,dark);
    curve(u=>canopy(u,side*.83),.036,paint);
    const split=id===2||id===4?[.32,.59]:[.42];
    for(const x of split) curve(u=>canopy(x,side*(.8+.2*u)),.03,dark);
    const mirror=canopy(.68,.97*side);
    rod(mirror,mirror.clone().add(P(.03,.055,side*.22)),.027,dark,shell);
    add(new THREE.SphereGeometry(1,18,10),paint,mirror.clone().add(P(.02,.08,side*.24)),shell).scale.set(.125,.059,.102);
    for(const axle of [-A,A]){
      const centre=P(axle,R,side*(W-.135));
      const pivot=new THREE.Group(),wheel=new THREE.Group();
      root.add(pivot);pivot.position.copy(centre);pivot.add(wheel);
      if(axle>0)steerers.push(pivot);
      spinners.push(wheel);
      const tyre=add(new THREE.TorusGeometry(R*.783,R*.217,16,48),rubber,null,wheel);
      tyre.scale.z=1.62;
      const face=side*R*.30;
      const hub=(radius:number,depth:number,z:number,m:THREE.Material)=>{
        const obj=add(new THREE.CylinderGeometry(radius,radius,depth,40),m,P(0,0,z),wheel);
        obj.rotation.x=Math.PI/2;
      };
      hub(R*.70,.18,0,dark);
      hub(R*.53,.025,face*.81,rim);
      add(new RoundedBoxGeometry(.095,.21,.075,2,.022),tail,P(-R*.36,.04,face*.87),pivot);
      hub(R*.44,.025,face*.9,dark);
      add(new THREE.TorusGeometry(R*.625,.016,8,40),rim,P(0,0,face),wheel);
      const count=[5,6,8,10,12,5,7,9][id];
      for(let k=0;k<count;k++){
        const a=k*2*Math.PI/count;
        rod(P(0,0,face*1.12),P(Math.cos(a)*R*.625,Math.sin(a)*R*.625,face),id===2 ? .03:.021,rim,wheel);
      }
      hub(.076,.04,face*1.2,dark);hub(.042,.05,face*1.25,paint);
      curve(u=>{
        const a=Math.PI*u,x=axle+(R+.066)*Math.cos(a);
        return P(x,R+(R+.066)*Math.sin(a),side*width(x)*.967);
      },id===2||id===5 ? .036:.017,dark);
    }
    for(const dir of [-1,1]){
      const path=(u:number)=>{
        const t=.36+u*.55,x=dir*(L+.092*(1-t*t)+.031);
        return P(x,deck(dir*L)-.14+.07*u+.025*Math.sin((id+1)*.62*u),side*t*width(dir*L));
      };
      if ((id===1||id===2||id===4||id===5) && dir>0) {
        for(const t of [.2,.75]){
          const lamp=path(t);
          add(new THREE.CylinderGeometry(.104,.104,.095,28),dark,lamp,shell).rotation.z=Math.PI/2;
          add(new THREE.TorusGeometry(.077,.014,8,28),head,lamp.clone().add(P(.052,0,0)),shell).rotation.y=Math.PI/2;
        }
        continue;
      }
      curve(path,.065,dark);
      curve(u=>path(u).add(P(dir*.053,.015,0)),.022,dir>0?head:tail);
      if(id===1||id===7)curve(u=>path(u).add(P(dir*.054,-.026,0)),.012,dir>0?head:tail);
    }
    if(wing){
      rod(P(-L+.39,B-.08,.57*side),P(-L+.27,B+wing,side*.57),.031,dark,shell);
    }
  }
  add(grid(52,40,(u,v)=>canopy(u,v*2-1)),glass,null,shell);
  if(id!==3 && id!==6){
    add(grid(20,24,(u,v)=>{
      const p=canopy(.265+u*(id===2 ? .45:.31),1.65*v-.825); p.y+=.014;return p;
    }),id===7?dark:paint,null,shell);
  }
  if(wing)add(grid(40,12,(u,v)=>{
    const t=2*u-1,a=v*Math.PI*2;
    return P(-L+.27+.14*t*t+.128*Math.cos(a),B+wing+.055*t*t+.029*Math.sin(a),t*W);
  }),dark,null,shell);
  for(const dir of [-1,1]){
    if(dir<0) {
      const fasciaY=deck(-L)-.145;
      add(new RoundedBoxGeometry(.094,.127,W*1.36,3,.038),dark,P(-L-.092,fasciaY,0),shell);
      curve(u=>P(-L-.144,fasciaY+.008,(2*u-1)*W*.646),id===6 ? .013 : .019,tail);
      add(new RoundedBoxGeometry(.05,.119,.41,2,.014),dark,P(-L-.11,fasciaY-.147,0),shell);
      for(const e of [-1,1]){
        add(new THREE.CylinderGeometry(.075,.075,.18,24),rim,P(-L-.08,bottom+.132,e*.55),shell).rotation.z=Math.PI/2;
        add(new THREE.CylinderGeometry(.056,.056,.19,24),dark,P(-L-.081,bottom+.132,e*.55),shell).rotation.z=Math.PI/2;
      }
    }
    const intake=add(new THREE.SphereGeometry(1,36,16),dark,P(dir*(L+.071),bottom+.148,0),shell);
    intake.scale.set(.06,.117,W*.687);
    for(let i=-2;i<=2;i++)curve(u=>{
      const t=u*2-1;
      return P(dir*(L+.143-.04*t*t),bottom+.148+i*.033,W*.52*t);
    },.007,rim);
    curve(u=>P(dir*(L+.07-.14*(2*u-1)**2),bottom+.014,(2*u-1)*W*.86),.042,dark);
  }
  const boost=attachTurboFx(shell,[[-L-.14,bottom+.14,.45],[-L-.14,bottom+.14,-.45]],'#63caff',1,.105);
  root.traverse(o=>{if(o instanceof THREE.Mesh && !o.material.transparent)o.castShadow=o.receiveShadow=true;});
  root.userData.setPose=(steer:number,spin:number,brake:boolean,reverse:boolean,turbo=false)=>{
    for(const p of steerers)p.rotation.y=-steer*.52;
    for(const w of spinners)w.rotation.z=-spin*.31/R;
    shell.rotation.x+=(steer*.061-shell.rotation.x)*.19;
    shell.rotation.z+=((brake?-.026:turbo ? .018:0)-shell.rotation.z)*.23;
    tail.emissive.set(reverse?'#e9ffff':'#ff1427');tail.emissiveIntensity=brake?4.1:1.65;
    boost(turbo);
  };
  return root;
}

/* ---------- scenery ---------- */
const snowBlock = (w: number, h: number, d: number, x: number, y: number, z: number, parent: THREE.Object3D) =>
  add(new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.45), PALETTE.SNOW_SOFT, P(x, y, z), parent);

function glow(color: string, size: number, pos: THREE.Vector3, parent: THREE.Object3D) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.position.copy(pos);
  s.scale.setScalar(size);
  parent.add(s);
}
export function lightPool(mat: THREE.Material, size: number, x: number, z: number, parent: THREE.Object3D) {
  const m = add(new THREE.PlaneGeometry(size, size), mat, P(x, 0.16, z), parent);
  m.rotation.x = -Math.PI / 2;
}

function windowAt(x: number, y: number, z: number, ry: number, parent: THREE.Object3D) {
  const w = new THREE.Group();
  w.position.set(x, y, z);
  w.rotation.y = ry;
  parent.add(w);
  box(0.95, 1.05, 0.08, PALETTE.WINDOW, 0, 0, 0, w);
  for (const [a, b, px, py] of [[1.18, 0.12, 0, 0.58], [1.18, 0.12, 0, -0.58], [0.12, 1.06, -0.53, 0], [0.12, 1.06, 0.53, 0], [0.06, 1.06, 0, 0], [0.95, 0.06, 0, 0]] as const) {
    box(a, b, 0.16, PALETTE.FRAME, px, py, 0.04, w);
  }
  snowBlock(1.36, 0.14, 0.34, 0, -0.7, 0.12, w);
}

/** Four cabin types. The footprint matches the original collision size. The door faces +z. */
export function buildHouse(type = 0, festive = false): THREE.Group {
  const g = new THREE.Group();
  const wall = [PALETTE.BRICK_RED, PALETTE.WOOD_WARM, PALETTE.BRICK_TAN, PALETTE.STONE][type % 4]!;
  const roof = [PALETTE.ROOF_SLATE, PALETTE.ROOF_RED, PALETTE.ROOF_WOOD, PALETTE.ROOF_RED][type % 4]!;
  const w = type === 2 ? 4.8 : 5.6;
  const h = [3.2, 4.0, 2.9, 3.6][type % 4]!;
  const d = type === 3 ? 5.2 : 4.6;
  const rise = 2.3, base = 0.3, top = h + base;

  box(w + 0.3, 0.5, d + 0.3, PALETTE.STONE, 0, 0.2, 0, g);
  box(w, h, d, wall, 0, h / 2 + base, 0, g);
  const tri = new THREE.Shape();
  tri.moveTo(-d / 2, 0); tri.lineTo(d / 2, 0); tri.lineTo(0, rise); tri.closePath();
  const gable = new THREE.ExtrudeGeometry(tri, { depth: w, bevelEnabled: false });
  gable.translate(0, 0, -w / 2);
  gable.rotateY(Math.PI / 2);
  add(gable, wall, P(0, top, 0), g);

  const half = d / 2 + 0.55, ang = Math.atan2(rise, d / 2), slope = half / Math.cos(ang), ridge = top + rise + 0.12;
  for (const s of [-1, 1]) {
    const p = new THREE.Group();
    p.position.set(0, ridge, 0);
    p.rotation.x = s * ang;
    g.add(p);
    box(w + 0.9, 0.2, slope, roof, 0, 0, (s * slope) / 2, p);
    snowBlock(w + 0.96, 0.28, slope * 0.6, 0, 0.2, s * slope * 0.3, p);
    box(w + 0.92, 0.2, 0.14, PALETTE.TRIM, 0, -0.04, s * slope, p);
    for (let x = -w / 2; x < w / 2; x += 0.45) {
      const len = 0.12 + Math.random() * 0.4;
      const c = add(new THREE.ConeGeometry(0.045, len, 5), PALETTE.ICICLE, P(x, -0.14 - len / 2, s * (slope + 0.02)), p);
      c.rotation.x = Math.PI - s * ang;
    }
  }
  const cap = add(new THREE.CylinderGeometry(0.22, 0.22, w + 1, 10), PALETTE.SNOW_SOFT, P(0, ridge + 0.14, 0), g);
  cap.rotation.z = Math.PI / 2;
  box(0.75, 1.9, 0.75, PALETTE.BRICK_RED, w * 0.27, top + rise * 0.75, -d * 0.18, g);
  snowBlock(0.95, 0.22, 0.95, w * 0.27, top + rise * 0.75 + 1.03, -d * 0.18, g);
  g.userData['chimney'] = P(w * 0.27, top + rise * 0.75 + 1.25, -d * 0.18);

  box(1.0, 2.0, 0.14, PALETTE.TRIM, 0, 1.35, d / 2 + 0.04, g);
  box(0.1, 0.1, 0.1, PALETTE.LAMP_WARM, 0.3, 1.3, d / 2 + 0.14, g);
  box(1.6, 0.18, 0.8, PALETTE.ROOF_WOOD, 0, 2.55, d / 2 + 0.4, g);
  snowBlock(1.66, 0.18, 0.86, 0, 2.72, d / 2 + 0.4, g);
  box(1.4, 0.24, 0.6, PALETTE.STONE, 0, 0.14, d / 2 + 0.4, g);
  if (festive) {
    const wreath = add(new THREE.TorusGeometry(0.32, 0.09, 8, 16), PALETTE.WREATH, P(0, 2.02, d / 2 + 0.15), g);
    wreath.rotation.x = 0.02;
    box(0.22, 0.16, 0.1, PALETTE.RIBBON_RED, 0, 1.72, d / 2 + 0.18, g);
    for (const [bx, by, m] of [[-0.22, 2.18, PALETTE.FAIRY_GOLD], [0.22, 2.18, PALETTE.FAIRY_RED], [0, 2.34, PALETTE.FAIRY_GOLD]] as const) {
      add(new THREE.SphereGeometry(0.055, 6, 6), m, P(bx, by, d / 2 + 0.2), g);
    }
    // Warm eaves fairy lights along front overhang
    const lights = [PALETTE.FAIRY_GOLD, PALETTE.FAIRY_RED, PALETTE.FAIRY_GREEN, PALETTE.FAIRY_BLUE];
    for (let i = 0; i < 9; i++) {
      const lx = -w / 2 - 0.1 + (i / 8) * (w + 0.2);
      add(new THREE.SphereGeometry(0.075, 6, 6), lights[i % lights.length]!, P(lx, top - 0.14, d / 2 + 0.52), g);
    }
  }
  for (const s of [-1, 1]) {
    windowAt(s * w * 0.31, 1.85, d / 2 + 0.03, 0, g);
    windowAt(s * w * 0.31, 1.85, -d / 2 - 0.03, Math.PI, g);
    windowAt(s * (w / 2 + 0.03), 1.85, 0, (s * Math.PI) / 2, g);
  }
  return g;
}

export function tier(r: number, h: number, seg = 22, rows = 4) {
  const g = new THREE.ConeGeometry(r, h, seg, rows, true), p = g.getAttribute('position'), col: number[] = [];
  const green = new THREE.Color('#1d3b2c'), white = new THREE.Color('#dfe9f4');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), t = 1 - (y / h + 0.5), a = Math.atan2(p.getZ(i), p.getX(i));
    const jag = 1 + (Math.round((a * seg) / (2 * Math.PI)) % 2 ? 0.24 : -0.14) * t;
    p.setXYZ(i, p.getX(i) * jag, y - (jag - 1) * 0.5, p.getZ(i) * jag);
    const snow = THREE.MathUtils.clamp((0.62 - t) * 2.2 + Math.sin(a * 7 + r * 9 + y * 5) * 0.4, 0, 1);
    const c = green.clone().lerp(white, snow);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
let pineGeo: THREE.BufferGeometry | null = null;
export function buildPine(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  if (!pineGeo) {
    pineGeo = mergeGeometries([0, 1, 2, 3, 4].map(i => tier(2.1 - i * 0.35, 1.7 - i * 0.09).translate(0, 1.7 + i * 0.8, 0)));
  }
  add(new THREE.CylinderGeometry(0.2, 0.34, 1.9, 9), PALETTE.WOOD_DARK, P(0, 0.85, 0), g);
  add(pineGeo!.clone(), PALETTE.PINE, null, g).rotation.y = Math.random() * 6;
  return g;
}

export function buildLantern(red = false): THREE.Group {
  const g = new THREE.Group();
  rod(P(0, 0, 0), P(0, 3.6, 0), 0.11, PALETTE.INK, g);
  rod(P(0, 3.55, 0), P(0.65, 3.55, 0), 0.07, PALETTE.INK, g);
  box(0.42, 0.54, 0.42, red ? PALETTE.LAMP_RED : PALETTE.LAMP_WARM, 0.65, 3.22, 0, g);
  box(0.6, 0.12, 0.6, PALETTE.INK, 0.65, 3.55, 0, g);
  snowBlock(0.62, 0.16, 0.62, 0.65, 3.68, 0, g);
  glow(red ? '#ff5a44' : '#ff9d40', 2.6, P(0.65, 3.22, 0), g);
  lightPool(red ? PALETTE.POOL_RED : PALETTE.POOL_WARM, 8, 0.65, 0, g);
  return g;
}

export function buildRock(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const rock = add(new THREE.DodecahedronGeometry(1.2 * scale, 2), PALETTE.ROCK, P(0, 0.55 * scale, 0), g);
  rock.scale.set(1.2, 0.72, 1.0);
  const cap = add(new THREE.SphereGeometry(scale, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), PALETTE.SNOW_SOFT, P(0, 1.1 * scale, 0), g);
  cap.scale.set(1.05, 0.45, 0.9);
  return g;
}

export function buildFence(len = 4): THREE.Group {
  const g = new THREE.Group();
  for (let x = -len / 2; x <= len / 2; x += 1.5) {
    box(0.18, 1.1, 0.18, PALETTE.PEELING_WOOD, x, 0.55, 0, g);
    snowBlock(0.28, 0.14, 0.28, x, 1.15, 0, g);
  }
  for (const y of [0.45, 0.85]) box(len, 0.1, 0.09, PALETTE.PEELING_WOOD, 0, y, 0, g);
  return g;
}

/** Alpha-masked chain-link security/lot fence with steel posts and snowy top rail. */
export function buildChainFence(len = 6): THREE.Group {
  const g = new THREE.Group();
  for (let x = -len / 2; x <= len / 2; x += 2.0) {
    rod(P(x, 0, 0), P(x, 1.9, 0), 0.06, PALETTE.STEEL, g);
    snowBlock(0.2, 0.1, 0.2, x, 1.96, 0, g);
  }
  rod(P(-len / 2, 1.88, 0), P(len / 2, 1.88, 0), 0.045, PALETTE.STEEL, g);
  const meshGeo = new THREE.PlaneGeometry(len, 1.75);
  const uv = meshGeo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (len * 0.65), uv.getY(i) * 1.1);
  add(meshGeo, PALETTE.CHAIN_LINK, P(0, 0.98, 0), g);
  return g;
}

export function buildBoat(): THREE.Group {
  const g = new THREE.Group();
  loft([[-2.8, 0.0, 0.9, 0.75], [-1.2, 0.0, 1.1, 1.35], [1.4, 0.0, 1.0, 1.25], [3.0, 0.2, 1.25, 0.22]], PALETTE.WOOD_DARK, g, 0, 0.65);
  box(1.4, 1.0, 1.1, PALETTE.WOOD_WARM, -0.8, 1.3, 0, g);
  snowBlock(1.55, 0.2, 1.25, -0.8, 1.88, 0, g);
  box(0.6, 0.45, 0.08, PALETTE.WINDOW, -0.8, 1.35, 0.57, g);
  box(0.35, 0.4, 0.35, PALETTE.LAMP_RED, 2.4, 1.45, 0, g);
  glow('#ff5a44', 2, P(2.4, 1.45, 0), g);
  return g;
}

export function buildPickupMesh(kind: string): THREE.Mesh {
  const col = kind === 'Frost' ? '#61f5ff' : kind === 'Shield' ? '#ac89ff' : kind === 'Extend' ? '#80ff83' : '#ffcb3d';
  const mat = new THREE.MeshPhysicalMaterial({
    color: col, emissive: col, emissiveIntensity: 0.95,
    roughness: 0.12, metalness: 0.45, clearcoat: 1.0, clearcoatRoughness: 0.06,
    envMapIntensity: 1.5, flatShading: true,
  });
  const geo = kind === 'Shield' ? new THREE.IcosahedronGeometry(0.8, 0) : new THREE.OctahedronGeometry(0.85, 0);
  const m = new THREE.Mesh(geo, mat);
  glow(col, 3.6, P(0, 0, 0), m);
  return m;
}

/* ---------- Christmas & Village diorama props ---------- */

/** Golden hanging holiday bell with clapper and red ribbon bow. */
export function buildBellDecor(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  const pts = [
    new THREE.Vector2(0.02, 0.72),
    new THREE.Vector2(0.18, 0.68),
    new THREE.Vector2(0.24, 0.45),
    new THREE.Vector2(0.32, 0.2),
    new THREE.Vector2(0.46, 0.04),
    new THREE.Vector2(0.42, 0.0),
  ];
  add(new THREE.LatheGeometry(pts, 18), PALETTE.GOLD_BELL, P(0, -0.35, 0), g);
  add(new THREE.SphereGeometry(0.11, 10, 8), PALETTE.GOLD_BELL, P(0, -0.38, 0), g);
  // Red bow on top
  for (const s of [-1, 1]) {
    const loop = add(new THREE.TorusGeometry(0.16, 0.055, 8, 12), PALETTE.RIBBON_RED, P(s * 0.16, 0.44, 0.04), g);
    loop.rotation.z = s * 0.45;
  }
  add(new THREE.SphereGeometry(0.09, 8, 8), PALETTE.RIBBON_RED, P(0, 0.4, 0.06), g);
  return g;
}

/** Peppermint-striped curved J candy cane planted in a tiny snow mound. */
export function buildCandyCane(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  const curve = new THREE.CatmullRomCurve3([
    P(0, 0, 0),
    P(0, 1.5, 0),
    P(0, 2.5, 0),
    P(0.22, 3.05, 0),
    P(0.68, 3.12, 0),
    P(0.95, 2.7, 0),
  ]);
  add(new THREE.TubeGeometry(curve, 22, 0.22, 12, false), PALETTE.CANDY_CANE, null, g);
  add(new THREE.SphereGeometry(0.22, 10, 8), PALETTE.CANDY_CANE, P(0.95, 2.7, 0), g);
  const mound = add(new THREE.SphereGeometry(0.55, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), PALETTE.SNOW_SOFT, P(0, 0, 0), g);
  mound.scale.set(1.0, 0.42, 1.0);
  // Little bow tied near the bend
  for (const s of [-1, 1]) {
    const b = add(new THREE.BoxGeometry(0.26, 0.12, 0.09), PALETTE.RIBBON_RED, P(s * 0.18, 2.15, 0.22), g);
    b.rotation.z = s * 0.35;
  }
  return g;
}

/** Single wrapped gift box with cross ribbons and top bow. */
function singleGift(w: number, h: number, d: number, wrap: THREE.Material, ribbon: THREE.Material, x: number, z: number, ry: number, parent: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  parent.add(g);
  box(w, h, d, wrap, 0, h / 2, 0, g);
  box(w + 0.05, h * 0.18, d + 0.05, wrap, 0, h - h * 0.07, 0, g);
  box(w + 0.07, h + 0.03, Math.min(w, d) * 0.2, ribbon, 0, h / 2 + 0.01, 0, g);
  box(Math.min(w, d) * 0.2, h + 0.03, d + 0.07, ribbon, 0, h / 2 + 0.01, 0, g);
  for (const s of [-1, 1]) {
    const bow = add(new THREE.TorusGeometry(0.14, 0.045, 7, 12), ribbon, P(s * 0.13, h + 0.12, 0), g);
    bow.rotation.z = s * 0.55;
  }
  snowBlock(w * 0.6, 0.09, d * 0.6, w * 0.1, h + 0.08, d * 0.08, g);
  return g;
}

/** Cluster of 3-4 festive wrapped presents. */
export function buildGiftCluster(scale = 1, seed = 0): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  const wraps = [PALETTE.GIFT_RED, PALETTE.GIFT_GREEN, PALETTE.GIFT_BLUE, PALETTE.GIFT_CREAM];
  const ribs = [PALETTE.RIBBON_GOLD, PALETTE.RIBBON_RED];
  singleGift(0.95, 0.85, 0.95, wraps[seed % 4]!, ribs[seed % 2]!, 0, 0, 0.2 + seed * 0.4, g);
  singleGift(0.7, 0.6, 0.7, wraps[(seed + 1) % 4]!, ribs[(seed + 1) % 2]!, 0.72, 0.35, -0.35 + seed * 0.3, g);
  singleGift(0.62, 0.95, 0.62, wraps[(seed + 2) % 4]!, ribs[seed % 2]!, -0.62, 0.42, 0.55, g);
  singleGift(0.58, 0.48, 0.78, wraps[(seed + 3) % 4]!, ribs[(seed + 1) % 2]!, 0.18, -0.78, 0.1, g);
  return g;
}

/** Decorated Christmas tree with fairy lights, ornaments, bells, glowing star topper & ground glow. */
export function buildChristmasTree(scale = 1, grand = false): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  if (grand) {
    // Octagonal stone plaza base with snow rim
    add(new THREE.CylinderGeometry(3.6, 4.0, 0.65, 8), PALETTE.STONE, P(0, 0.32, 0), g);
    add(new THREE.CylinderGeometry(3.75, 3.75, 0.18, 8), PALETTE.SNOW_SOFT, P(0, 0.7, 0), g);
  }
  const baseY = grand ? 0.6 : 0;
  const tiers = grand ? 6 : 5;
  add(new THREE.CylinderGeometry(0.28, 0.48, 2.2, 9), PALETTE.WOOD_DARK, P(0, baseY + 1.0, 0), g);
  const pine = new THREE.Group();
  const tierGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < tiers; i++) {
    const r = (grand ? 3.2 : 2.15) - i * (grand ? 0.44 : 0.35);
    const h = (grand ? 2.2 : 1.7) - i * 0.1;
    tierGeos.push(tier(r, h).translate(0, baseY + 1.85 + i * (grand ? 1.1 : 0.8), 0));
  }
  add(mergeGeometries(tierGeos), PALETTE.PINE, null, pine);
  g.add(pine);

  const fairyMats = [PALETTE.FAIRY_GOLD, PALETTE.FAIRY_RED, PALETTE.FAIRY_GREEN, PALETTE.FAIRY_BLUE];
  const bulbs = grand ? 42 : 22;
  const maxH = baseY + 1.85 + (tiers - 1) * (grand ? 1.1 : 0.8) + 0.4;
  for (let i = 0; i < bulbs; i++) {
    const t = i / (bulbs - 1);
    const y = baseY + 1.55 + t * (maxH - baseY - 1.5);
    const rad = ((grand ? 3.0 : 2.0) * (1 - t * 0.82)) + 0.12;
    const a = t * Math.PI * (grand ? 11 : 7) + i * 0.18;
    const mat = fairyMats[i % fairyMats.length]!;
    add(new THREE.SphereGeometry(grand ? 0.16 : 0.11, 8, 6), mat, P(Math.cos(a) * rad, y, Math.sin(a) * rad), g);
    if (grand && i % 4 === 0) {
      glow(i % 8 === 0 ? '#ffd26a' : '#ff5a44', 1.6, P(Math.cos(a) * rad, y, Math.sin(a) * rad), g);
    }
    if (i % 5 === 2) {
      const ba = a + 0.7;
      add(new THREE.SphereGeometry(grand ? 0.22 : 0.14, 10, 8), i % 10 === 2 ? PALETTE.GOLD_BELL : PALETTE.RIBBON_RED, P(Math.cos(ba) * (rad - 0.05), y - 0.18, Math.sin(ba) * (rad - 0.05)), g);
    }
  }
  // Golden star topper
  const topY = maxH + (grand ? 1.15 : 0.9);
  const star = add(new THREE.OctahedronGeometry(grand ? 0.65 : 0.4, 0), PALETTE.FAIRY_GOLD, P(0, topY, 0), g);
  star.scale.set(1.0, 1.25, 0.4);
  const star2 = add(new THREE.OctahedronGeometry(grand ? 0.65 : 0.4, 0), PALETTE.FAIRY_GOLD, P(0, topY, 0), g);
  star2.scale.set(0.4, 1.25, 1.0);
  glow('#ffd86b', grand ? 7.5 : 4.2, P(0, topY, 0), g);
  lightPool(PALETTE.POOL_GOLD, grand ? 22 : 10, 0, 0, g);
  if (grand) {
    // Hanging golden bells around the lower boughs
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const bell = buildBellDecor(0.75);
      bell.position.set(Math.cos(a) * 2.55, baseY + 1.55, Math.sin(a) * 2.55);
      bell.rotation.y = -a;
      g.add(bell);
    }
  }
  return g;
}

/** Classic winter snowman with carrot nose, scarf, button eyes, and snowy top hat. */
export function buildSnowman(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  add(new THREE.SphereGeometry(0.85, 14, 12), PALETTE.SNOW_SOFT, P(0, 0.72, 0), g);
  add(new THREE.SphereGeometry(0.62, 14, 12), PALETTE.SNOW_SOFT, P(0, 1.85, 0), g);
  add(new THREE.SphereGeometry(0.42, 14, 12), PALETTE.SNOW_SOFT, P(0, 2.68, 0), g);
  // Scarf
  const scarf = add(new THREE.TorusGeometry(0.42, 0.11, 8, 16), PALETTE.RIBBON_RED, P(0, 2.34, 0), g);
  scarf.rotation.x = Math.PI / 2;
  const tail = box(0.18, 0.56, 0.08, PALETTE.RIBBON_RED, 0.24, 2.02, 0.42, g);
  tail.rotation.z = -0.25;
  // Carrot nose
  const nose = add(new THREE.ConeGeometry(0.08, 0.45, 8), PALETTE.CARROT, P(0, 2.66, 0.55), g);
  nose.rotation.x = Math.PI / 2;
  // Eyes & buttons
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.055, 6, 6), PALETTE.INK, P(s * 0.15, 2.78, 0.37), g);
  for (const by of [2.05, 1.75, 1.45]) add(new THREE.SphereGeometry(0.06, 6, 6), PALETTE.INK, P(0, by, 0.58), g);
  // Top hat + red band + snow dust
  add(new THREE.CylinderGeometry(0.54, 0.54, 0.08, 14), PALETTE.INK, P(0, 3.04, 0), g);
  add(new THREE.CylinderGeometry(0.32, 0.35, 0.58, 14), PALETTE.INK, P(0, 3.34, 0), g);
  add(new THREE.CylinderGeometry(0.34, 0.34, 0.12, 14), PALETTE.RIBBON_RED, P(0, 3.12, 0), g);
  snowBlock(0.42, 0.12, 0.42, 0, 3.66, 0, g);
  // Stick arms
  for (const s of [-1, 1]) rod(P(s * 0.52, 1.95, 0), P(s * 1.25, 2.35, 0.15), 0.05, PALETTE.TRIM, g);
  return g;
}

/** Festive Christmas market stall with striped awning, snow cap, gift crates & hanging warm lamp. */
export function buildMarketStall(): THREE.Group {
  const g = new THREE.Group();
  box(2.8, 0.18, 1.8, PALETTE.STONE, 0, 0.09, 0, g);
  for (const sx of [-1.25, 1.25]) {
    box(0.14, 2.1, 0.14, PALETTE.TRIM, sx, 1.15, 0.72, g);
    box(0.14, 2.5, 0.14, PALETTE.TRIM, sx, 1.35, -0.72, g);
  }
  // Plank counter + back boards
  box(2.6, 0.85, 0.55, PALETTE.WOOD_WARM, 0, 0.6, 0.58, g);
  box(2.74, 0.12, 0.72, PALETTE.TRIM, 0, 1.05, 0.6, g);
  box(2.6, 2.0, 0.12, PALETTE.WOOD_DARK, 0, 1.2, -0.72, g);
  // Sloped striped awning + snow cap
  const awning = new THREE.Group();
  awning.position.set(0, 2.45, 0);
  awning.rotation.x = 0.25;
  g.add(awning);
  box(3.1, 0.14, 2.2, PALETTE.AWNING, 0, 0, 0.05, awning);
  box(3.1, 0.26, 0.08, PALETTE.AWNING, 0, -0.16, 1.12, awning);
  snowBlock(3.14, 0.2, 1.25, 0, 0.15, -0.35, awning);
  // Little fairy bulbs along front valance
  const bulbs = [PALETTE.FAIRY_GOLD, PALETTE.FAIRY_RED, PALETTE.FAIRY_GREEN];
  for (let i = 0; i < 6; i++) {
    add(new THREE.SphereGeometry(0.065, 6, 6), bulbs[i % bulbs.length]!, P(-1.2 + i * 0.48, 2.06, 1.1), g);
  }
  // Counter display: tiny gifts & crates
  singleGift(0.45, 0.42, 0.45, PALETTE.GIFT_RED, PALETTE.RIBBON_GOLD, -0.75, 0.58, 0.25, g).position.y = 1.11;
  singleGift(0.38, 0.35, 0.38, PALETTE.GIFT_GREEN, PALETTE.RIBBON_RED, 0.05, 0.62, -0.2, g).position.y = 1.11;
  box(0.58, 0.32, 0.44, PALETTE.WOOD_WARM, 0.8, 1.26, 0.6, g);
  // Hanging warm lamp + soft rear bounce glow so stalls never look like dark boxes
  rod(P(0, 2.22, 0.68), P(0, 1.98, 0.68), 0.03, PALETTE.INK, g);
  box(0.28, 0.32, 0.28, PALETTE.LAMP_WARM, 0, 1.84, 0.68, g);
  glow('#ff9d40', 3.8, P(0, 1.84, 0.68), g);
  lightPool(PALETTE.POOL_WARM, 11.5, 0, 1.2, g);
  return g;
}

/** Stone village well with dark water, winch, bucket, snowy gable roof & holiday wreath. */
export function buildWell(): THREE.Group {
  const g = new THREE.Group();
  add(new THREE.CylinderGeometry(0.95, 1.05, 0.8, 16, 1, true), PALETTE.STONE, P(0, 0.4, 0), g);
  const curb = add(new THREE.TorusGeometry(0.95, 0.18, 8, 18), PALETTE.STONE, P(0, 0.82, 0), g);
  curb.rotation.x = Math.PI / 2;
  const water = add(new THREE.CircleGeometry(0.84, 16), PALETTE.WATER_DARK, P(0, 0.64, 0), g);
  water.rotation.x = -Math.PI / 2;
  const rimSnow = add(new THREE.TorusGeometry(0.95, 0.12, 7, 18), PALETTE.SNOW_SOFT, P(0, 0.96, 0), g);
  rimSnow.rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) {
    box(0.18, 2.1, 0.18, PALETTE.TRIM, s * 0.92, 1.55, 0, g);
  }
  rod(P(-0.92, 1.95, 0), P(0.92, 1.95, 0), 0.08, PALETTE.WOOD_DARK, g);
  rod(P(0, 1.95, 0), P(0, 1.25, 0), 0.03, PALETTE.TRIM, g);
  add(new THREE.CylinderGeometry(0.2, 0.16, 0.3, 10), PALETTE.WOOD_WARM, P(0, 1.15, 0), g);
  // Shingled mini gable roof + snow
  const ang = 0.65, slope = 1.15;
  for (const s of [-1, 1]) {
    const p = new THREE.Group();
    p.position.set(0, 3.05, 0);
    p.rotation.x = s * ang;
    g.add(p);
    box(2.35, 0.14, slope, PALETTE.ROOF_RED, 0, 0, (s * slope) / 2, p);
    snowBlock(2.4, 0.2, slope * 0.72, 0, 0.14, s * slope * 0.3, p);
  }
  // Tiny festive wreath & warm glow
  add(new THREE.TorusGeometry(0.28, 0.08, 7, 14), PALETTE.WREATH, P(0, 2.38, 0.08), g);
  box(0.18, 0.18, 0.18, PALETTE.LAMP_WARM, 0, 2.38, 0.2, g);
  glow('#ff9d40', 2.2, P(0, 2.38, 0.2), g);
  lightPool(PALETTE.POOL_WARM, 6.5, 0, 0, g);
  return g;
}

/** Festive street archway spanning across a road with garland, fairy lights, golden bell & side lanterns. */
export function buildFestiveArch(span = 11.6): THREE.Group {
  const g = new THREE.Group();
  const half = span / 2;
  for (const s of [-1, 1]) {
    box(0.85, 0.9, 0.85, PALETTE.STONE, s * half, 0.45, 0, g);
    box(0.45, 4.4, 0.45, PALETTE.TRIM, s * half, 2.9, 0, g);
    snowBlock(0.95, 0.22, 0.95, s * half, 0.98, 0, g);
    // Side warm lamp
    box(0.42, 0.52, 0.42, PALETTE.LAMP_WARM, s * (half - 0.55), 3.6, 0, g);
    glow('#ff9d40', 3.4, P(s * (half - 0.55), 3.6, 0), g);
    lightPool(PALETTE.POOL_WARM, 10, s * (half - 0.5), 0, g);
  }
  // Arched evergreen garland
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    pts.push(P(-half + t * span, 4.7 + Math.sin(t * Math.PI) * 1.65, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  add(new THREE.TubeGeometry(curve, 20, 0.28, 8, false), PALETTE.WREATH, null, g);
  // Fairy bulbs along the arch
  const bulbs = [PALETTE.FAIRY_GOLD, PALETTE.FAIRY_RED, PALETTE.FAIRY_GREEN, PALETTE.FAIRY_BLUE];
  for (let i = 1; i < 16; i++) {
    const pt = curve.getPoint(i / 16);
    const m = bulbs[i % bulbs.length]!;
    add(new THREE.SphereGeometry(0.11, 7, 6), m, P(pt.x, pt.y - 0.24, 0.16), g);
    if (i % 3 === 0) glow(i % 2 === 0 ? '#ffd26a' : '#ff5a44', 1.8, P(pt.x, pt.y - 0.24, 0.16), g);
  }
  // Central golden bell hanging from the crown + subtle warm highlight glow
  const bell = buildBellDecor(1.0);
  bell.position.set(0, 5.75, 0);
  g.add(bell);
  glow('#ffd26a', 2.8, P(0, 5.65, 0), g);
  return g;
}

/* ---------- Night Harbour real buildings & dockyard props ---------- */

/** Industrial harbour warehouse with sliding cargo doors, loading canopy, loft windows & snow roof. */
export function buildWarehouse(): THREE.Group {
  const g = new THREE.Group();
  const w = 14.5, h = 5.4, d = 9.2, rise = 2.8, base = 0.35, top = h + base;
  box(w + 0.4, 0.6, d + 0.4, PALETTE.STONE, 0, 0.25, 0, g);
  box(w, h, d, PALETTE.BRICK_RED, 0, h / 2 + base, 0, g);
  // Dark timber upper band & corner pilasters
  box(w + 0.14, 0.3, d + 0.14, PALETTE.TRIM, 0, top - 0.15, 0, g);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(0.45, h, 0.45, PALETTE.STONE, sx * (w / 2 - 0.1), h / 2 + base, sz * (d / 2 - 0.1), g);
  }
  // Solid gables + pitched slate roof with snow slabs & icicles
  const tri = new THREE.Shape();
  tri.moveTo(-d / 2, 0); tri.lineTo(d / 2, 0); tri.lineTo(0, rise); tri.closePath();
  const gable = new THREE.ExtrudeGeometry(tri, { depth: w, bevelEnabled: false });
  gable.translate(0, 0, -w / 2);
  gable.rotateY(Math.PI / 2);
  add(gable, PALETTE.WOOD_DARK, P(0, top, 0), g);

  const half = d / 2 + 0.7, ang = Math.atan2(rise, d / 2), slope = half / Math.cos(ang), ridge = top + rise + 0.14;
  for (const s of [-1, 1]) {
    const p = new THREE.Group();
    p.position.set(0, ridge, 0);
    p.rotation.x = s * ang;
    g.add(p);
    box(w + 1.1, 0.24, slope, PALETTE.ROOF_SLATE, 0, 0, (s * slope) / 2, p);
    snowBlock(w + 1.14, 0.3, slope * 0.62, 0, 0.22, s * slope * 0.28, p);
    box(w + 1.12, 0.22, 0.16, PALETTE.TRIM, 0, -0.04, s * slope, p);
  }
  const ridgeCap = add(new THREE.CylinderGeometry(0.24, 0.24, w + 1.15, 10), PALETTE.SNOW_SOFT, P(0, ridge + 0.16, 0), g);
  ridgeCap.rotation.z = Math.PI / 2;

  // Twin wide sliding cargo doors on front (+z) + loading canopy + warm dock lamps
  for (const dx of [-3.4, 3.4]) {
    box(3.4, 3.2, 0.18, PALETTE.WOOD_DARK, dx, 1.95, d / 2 + 0.08, g);
    box(3.65, 0.2, 0.28, PALETTE.STEEL, dx, 3.65, d / 2 + 0.12, g);
    box(0.32, 0.36, 0.32, PALETTE.LAMP_WARM, dx, 4.1, d / 2 + 0.42, g);
    glow('#ff9d40', 3.4, P(dx, 4.1, d / 2 + 0.42), g);
    lightPool(PALETTE.POOL_WARM, 11, dx, d / 2 + 2.4, g);
  }
  // Loading canopy awning with snow
  box(11.6, 0.18, 1.7, PALETTE.ROOF_SLATE, 0, 4.05, d / 2 + 0.85, g);
  snowBlock(11.68, 0.22, 1.76, 0, 4.22, d / 2 + 0.85, g);
  // Warm interior-mapped loft windows along front, back & sides
  for (const s of [-1, 1]) {
    for (const wx of [-4.2, 0, 4.2]) {
      windowAt(wx, 4.65, s * (d / 2 + 0.04), s > 0 ? 0 : Math.PI, g);
    }
    windowAt(s * (w / 2 + 0.04), 3.6, -1.8, (s * Math.PI) / 2, g);
    windowAt(s * (w / 2 + 0.04), 3.6, 1.8, (s * Math.PI) / 2, g);
  }
  return g;
}

/** Tall striped stone harbour lighthouse perched on a breakwater base with glowing beacon room. */
export function buildLighthouse(): THREE.Group {
  const g = new THREE.Group();
  // Stone breakwater plinth
  add(new THREE.CylinderGeometry(4.4, 5.2, 1.6, 14), PALETTE.STONE, P(0, 0.8, 0), g);
  add(new THREE.CylinderGeometry(4.5, 4.5, 0.24, 14), PALETTE.SNOW_SOFT, P(0, 1.65, 0), g);
  // Alternating white/stone and red bands up the tapered tower
  const bands: [number, number, number, THREE.Material][] = [
    [2.7, 2.35, 3.6, PALETTE.FRAME],
    [2.35, 2.02, 3.2, PALETTE.ROOF_RED],
    [2.02, 1.72, 3.2, PALETTE.FRAME],
    [1.72, 1.48, 3.0, PALETTE.ROOF_RED],
    [1.48, 1.32, 2.6, PALETTE.FRAME],
  ];
  let y = 1.6;
  for (const [rb, rt, bh, mat] of bands) {
    add(new THREE.CylinderGeometry(rt, rb, bh, 16), mat, P(0, y + bh / 2, 0), g);
    y += bh;
  }
  // Iron gallery deck & rail
  add(new THREE.CylinderGeometry(2.05, 1.9, 0.35, 16), PALETTE.INK, P(0, y + 0.15, 0), g);
  const rail = add(new THREE.TorusGeometry(1.92, 0.07, 6, 20), PALETTE.INK, P(0, y + 0.95, 0), g);
  rail.rotation.x = Math.PI / 2;
  // Glowing glass lantern room
  add(new THREE.CylinderGeometry(1.15, 1.15, 2.1, 14), PALETTE.LAMP_WARM, P(0, y + 1.3, 0), g);
  glow('#ffcf7a', 14.0, P(0, y + 1.3, 0), g);
  // Red conical dome roof + snow ring + finial
  add(new THREE.ConeGeometry(1.55, 2.0, 16), PALETTE.ROOF_RED, P(0, y + 3.25, 0), g);
  const roofSnow = add(new THREE.TorusGeometry(1.18, 0.18, 7, 16), PALETTE.SNOW_SOFT, P(0, y + 2.42, 0), g);
  roofSnow.rotation.x = Math.PI / 2;
  add(new THREE.SphereGeometry(0.22, 8, 8), PALETTE.GOLD_BELL, P(0, y + 4.3, 0), g);
  // Small glowing ground pool at breakwater base
  lightPool(PALETTE.POOL_GOLD, 18, 0, 0, g);
  return g;
}

/** Two-story Harbourmaster / Customs office with porch, chimney smoke & warm windows. */
export function buildCustomsHouse(): THREE.Group {
  const g = new THREE.Group();
  const w = 7.4, h = 5.2, d = 5.4, rise = 2.4, base = 0.35, top = h + base;
  box(w + 0.4, 0.55, d + 0.4, PALETTE.STONE, 0, 0.25, 0, g);
  box(w, 2.4, d, PALETTE.STONE, 0, 1.55, 0, g);
  box(w, 2.8, d, PALETTE.WOOD_WARM, 0, 4.15, 0, g);
  box(w + 0.14, 0.2, d + 0.14, PALETTE.TRIM, 0, 2.75, 0, g);
  const tri = new THREE.Shape();
  tri.moveTo(-d / 2, 0); tri.lineTo(d / 2, 0); tri.lineTo(0, rise); tri.closePath();
  const gable = new THREE.ExtrudeGeometry(tri, { depth: w, bevelEnabled: false });
  gable.translate(0, 0, -w / 2);
  gable.rotateY(Math.PI / 2);
  add(gable, PALETTE.WOOD_WARM, P(0, top, 0), g);

  const half = d / 2 + 0.6, ang = Math.atan2(rise, d / 2), slope = half / Math.cos(ang), ridge = top + rise + 0.12;
  for (const s of [-1, 1]) {
    const p = new THREE.Group();
    p.position.set(0, ridge, 0);
    p.rotation.x = s * ang;
    g.add(p);
    box(w + 1.0, 0.22, slope, PALETTE.ROOF_SLATE, 0, 0, (s * slope) / 2, p);
    snowBlock(w + 1.04, 0.26, slope * 0.62, 0, 0.2, s * slope * 0.3, p);
  }
  box(0.85, 2.3, 0.85, PALETTE.BRICK_RED, w * 0.28, top + rise * 0.72, -d * 0.16, g);
  snowBlock(1.0, 0.22, 1.0, w * 0.28, top + rise * 0.72 + 1.22, -d * 0.16, g);
  g.userData['chimney'] = P(w * 0.28, top + rise * 0.72 + 1.45, -d * 0.16);

  // Covered front porch + red harbour lamp
  box(1.1, 2.1, 0.14, PALETTE.TRIM, 0, 1.4, d / 2 + 0.04, g);
  box(2.2, 0.18, 1.1, PALETTE.ROOF_RED, 0, 2.65, d / 2 + 0.55, g);
  snowBlock(2.24, 0.18, 1.16, 0, 2.8, d / 2 + 0.55, g);
  box(0.32, 0.36, 0.32, PALETTE.LAMP_RED, 1.25, 2.3, d / 2 + 0.45, g);
  glow('#ff5a44', 3.0, P(1.25, 2.3, d / 2 + 0.45), g);
  lightPool(PALETTE.POOL_RED, 9.5, 1.0, d / 2 + 1.8, g);

  for (const s of [-1, 1]) {
    windowAt(s * 2.1, 1.7, d / 2 + 0.04, 0, g);
    windowAt(s * 2.1, 4.1, d / 2 + 0.04, 0, g);
    windowAt(s * 2.1, 4.1, -d / 2 - 0.04, Math.PI, g);
    windowAt(s * (w / 2 + 0.04), 4.1, 0, (s * Math.PI) / 2, g);
  }
  return g;
}

/** Tall ochre steel harbour gantry crane spanning above the loading apron. */
export function buildGantryCrane(): THREE.Group {
  const g = new THREE.Group();
  const legX = 3.2, legZ = 5.4, h = 10.5;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(0.85, 0.65, 0.85, PALETTE.STONE, sx * legX, 0.32, sz * legZ, g);
    rod(P(sx * legX, 0.6, sz * legZ), P(sx * (legX * 0.55), h, sz * (legZ * 0.65)), 0.24, PALETTE.OCHRE, g);
  }
  // Cross beams
  for (const sz of [-1, 1]) {
    rod(P(-legX * 0.55, h, sz * legZ * 0.65), P(legX * 0.55, h, sz * legZ * 0.65), 0.24, PALETTE.OCHRE, g);
    rod(P(-legX * 0.78, h * 0.55, sz * legZ * 0.82), P(legX * 0.78, h * 0.55, sz * legZ * 0.82), 0.16, PALETTE.STEEL, g);
  }
  // Top girder & boom arm reaching toward the water
  box(3.4, 1.0, 18.0, PALETTE.OCHRE, 0, h + 0.6, 2.2, g);
  snowBlock(3.45, 0.22, 18.0, 0, h + 1.2, 2.2, g);
  // Operator cab with warm window
  box(2.0, 1.9, 2.2, PALETTE.STEEL, 1.9, h - 0.5, 1.8, g);
  box(0.1, 0.9, 1.4, PALETTE.WINDOW, 2.92, h - 0.4, 1.8, g);
  // Cables & hanging cargo hook
  rod(P(0, h + 0.1, 8.2), P(0, 4.4, 8.2), 0.06, PALETTE.INK, g);
  box(1.1, 0.6, 1.1, PALETTE.STEEL, 0, 4.2, 8.2, g);
  // Amber warning beacon on top
  box(0.45, 0.45, 0.45, PALETTE.LAMP_WARM, 0, h + 1.5, 10.6, g);
  glow('#ffaa40', 4.6, P(0, h + 1.5, 10.6), g);
  lightPool(PALETTE.POOL_WARM, 14, 0, 0, g);
  return g;
}

/** Corrugated shipping container with corner posts & rounded snow roof cap. */
export function buildShippingContainer(colorIdx = 0): THREE.Group {
  const g = new THREE.Group();
  const mats = [PALETTE.CONT_NAVY, PALETTE.CONT_RUST, PALETTE.CONT_GREEN, PALETTE.CONT_OCHRE];
  const m = mats[colorIdx % mats.length]!;
  box(6.2, 2.6, 2.5, m, 0, 1.3, 0, g);
  for (const sx of [-3.05, 3.05]) for (const sz of [-1.2, 1.2]) {
    box(0.22, 2.7, 0.22, PALETTE.STEEL, sx, 1.35, sz, g);
  }
  for (let x = -2.4; x <= 2.4; x += 0.8) {
    box(0.12, 2.42, 2.56, m, x, 1.3, 0, g);
  }
  snowBlock(6.28, 0.22, 2.58, 0, 2.7, 0, g);
  return g;
}

/** Grouped wooden cargo crates & barrels with snow dust. */
export function buildCrateStack(): THREE.Group {
  const g = new THREE.Group();
  box(2.0, 1.6, 2.0, PALETTE.WOOD_DARK, 0, 0.8, 0, g);
  snowBlock(2.06, 0.16, 2.06, 0, 1.66, 0, g);
  const c2 = box(1.5, 1.2, 1.5, PALETTE.WOOD_WARM, 1.85, 0.6, 0.55, g);
  c2.rotation.y = 0.25;
  snowBlock(1.56, 0.14, 1.56, 1.85, 1.26, 0.55, g);
  add(new THREE.CylinderGeometry(0.45, 0.45, 1.25, 12), PALETTE.PEELING_WOOD, P(-1.55, 0.62, 0.65), g);
  add(new THREE.CylinderGeometry(0.45, 0.45, 1.25, 12), PALETTE.WOOD_DARK, P(-1.2, 0.62, -0.55), g);
  return g;
}

/** Cast-iron dock mooring bollard with flange base & snow cap. */
export function buildBollard(): THREE.Group {
  const g = new THREE.Group();
  box(0.7, 0.14, 0.7, PALETTE.INK, 0, 0.07, 0, g);
  add(new THREE.CylinderGeometry(0.22, 0.26, 0.72, 10), PALETTE.INK, P(0, 0.44, 0), g);
  add(new THREE.CylinderGeometry(0.32, 0.26, 0.18, 10), PALETTE.INK, P(0, 0.82, 0), g);
  snowBlock(0.42, 0.1, 0.42, 0, 0.94, 0, g);
  return g;
}

/* ---------- Hot Spring Festival — Japanese shrine & onsen town props ---------- */

function paperLantern(x: number, y: number, z: number, parent: THREE.Object3D, mat: THREE.Material = PALETTE.LAMP_WARM, glowCol = '#ffb060', glowSize = 2.4, withGlow = true) {
  add(new THREE.SphereGeometry(0.28, 10, 8), mat, P(x, y, z), parent).scale.set(1, 1.22, 1);
  add(new THREE.CylinderGeometry(0.17, 0.17, 0.09, 10), PALETTE.LACQUER_BLACK, P(x, y + 0.36, z), parent);
  add(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 10), PALETTE.LACQUER_BLACK, P(x, y - 0.36, z), parent);
  if (withGlow) glow(glowCol, glowSize, P(x, y, z), parent);
}

/** Vermilion torii gate: tapered pillars, black bases, gold bands, curved kasagi lintel, snow cap & optional hanging plaque. */
export function buildTorii(scale = 1, span = 9.6, plate?: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  const half = span / 2, pillarH = 6.0;
  for (const s of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.66, 0.78, 0.55, 14), PALETTE.LACQUER_BLACK, P(s * half, 0.27, 0), g);
    add(new THREE.CylinderGeometry(0.42, 0.5, pillarH, 14), PALETTE.VERMILION, P(s * half, 0.55 + pillarH / 2, 0), g);
    add(new THREE.CylinderGeometry(0.54, 0.54, 0.16, 14), PALETTE.GOLD_BELL, P(s * half, 4.2, 0), g);
  }
  // nuki (lower tie beam) piercing the pillars
  box(span + 1.5, 0.42, 0.44, PALETTE.VERMILION, 0, 4.46, 0, g);
  // gakuzuka (central strut)
  box(0.52, 1.0, 0.32, PALETTE.VERMILION, 0, 5.18, 0, g);
  // shimaki (lower lintel)
  box(span + 2.5, 0.42, 0.6, PALETTE.VERMILION, 0, 5.72, 0, g);
  // kasagi (top lintel, black lacquer) with upturned ends
  box(span + 3.4, 0.46, 0.86, PALETTE.LACQUER_BLACK, 0, 6.24, 0, g);
  for (const s of [-1, 1]) {
    const tip = box(1.7, 0.44, 0.92, PALETTE.LACQUER_BLACK, s * (half + 2.02), 6.4, 0, g);
    tip.rotation.z = s * 0.3;
    box(0.5, 0.34, 0.7, PALETTE.VERMILION, s * (half + 1.95), 5.94, 0, g);
  }
  snowBlock(span + 2.7, 0.2, 0.76, 0, 6.58, 0, g);
  if (plate) {
    for (const s of [-1, 1]) {
      const sign = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.55, 0.12), plate);
      sign.position.set(0, 5.2, s * 0.38);
      g.add(sign);
      const chev = box(0.95, 0.15, 0.18, PALETTE.LACQUER_BLACK, 0.4, s > 0 ? 5.92 : 4.42, s * 0.34, g);
      chev.rotation.z = 0.55;
    }
  }
  return g;
}

/** Japanese stone lantern (tōrō) with snow-capped roof and warm glowing chamber. */
export function buildStoneLantern(scale = 1, lit = true): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  add(new THREE.CylinderGeometry(0.6, 0.78, 0.34, 6), PALETTE.STONE, P(0, 0.17, 0), g);
  add(new THREE.CylinderGeometry(0.28, 0.38, 1.3, 8), PALETTE.STONE, P(0, 0.95, 0), g);
  add(new THREE.CylinderGeometry(0.64, 0.46, 0.26, 6), PALETTE.STONE, P(0, 1.7, 0), g);
  box(0.84, 0.72, 0.84, PALETTE.STONE, 0, 2.19, 0, g);
  if (lit) {
    box(0.52, 0.46, 0.9, PALETTE.LAMP_WARM, 0, 2.19, 0, g);
    box(0.9, 0.46, 0.52, PALETTE.LAMP_WARM, 0, 2.19, 0, g);
    lightPool(PALETTE.POOL_WARM, 8, 0, 0, g);
  }
  add(new THREE.ConeGeometry(0.96, 0.62, 6), PALETTE.STONE, P(0, 2.88, 0), g);
  snowBlock(1.24, 0.2, 1.24, 0, 3.14, 0, g);
  add(new THREE.SphereGeometry(0.15, 8, 6), PALETTE.STONE, P(0, 3.36, 0), g);
  return g;
}

/** Swooping festival line of glowing paper lanterns strung between two wooden posts. */
export function buildLanternString(span = 14, count = 7, red = true): THREE.Group {
  const g = new THREE.Group();
  const half = span / 2, postH = 4.3, sag = 1.35;
  for (const s of [-1, 1]) {
    box(0.26, postH, 0.26, PALETTE.TRIM, s * half, postH / 2, 0, g);
    box(0.5, 0.22, 0.5, PALETTE.LACQUER_BLACK, s * half, 0.11, 0, g);
    snowBlock(0.42, 0.12, 0.42, s * half, postH + 0.06, 0, g);
    add(new THREE.SphereGeometry(0.12, 7, 6), PALETTE.GOLD_BELL, P(s * half, postH - 0.05, 0), g);
  }
  const curve = new THREE.CatmullRomCurve3([
    P(-half, postH - 0.12, 0), P(-half * 0.5, postH - 0.12 - sag * 0.78, 0), P(0, postH - 0.12 - sag, 0),
    P(half * 0.5, postH - 0.12 - sag * 0.78, 0), P(half, postH - 0.12, 0),
  ]);
  add(new THREE.TubeGeometry(curve, 18, 0.035, 5, false), PALETTE.INK, null, g);
  for (let i = 0; i < count; i++) {
    const p = curve.getPoint((i + 1) / (count + 1));
    const mat = i % 2 === 0 && red ? PALETTE.LAMP_RED : PALETTE.LAMP_WARM;
    rod(P(p.x, p.y, 0), P(p.x, p.y - 0.14, 0), 0.02, PALETTE.INK, g);
    add(new THREE.SphereGeometry(0.3, 10, 8), mat, P(p.x, p.y - 0.48, 0), g).scale.set(1, 1.25, 1);
    add(new THREE.CylinderGeometry(0.17, 0.17, 0.09, 10), PALETTE.LACQUER_BLACK, P(p.x, p.y - 0.12, 0), g);
    add(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 10), PALETTE.LACQUER_BLACK, P(p.x, p.y - 0.86, 0), g);
    lightPool(red && i % 2 === 0 ? PALETTE.POOL_RED : PALETTE.POOL_WARM, 7, p.x, 0, g);
  }
  return g;
}

/** Grand vermilion shrine (haiden): glowing shoji, curved tiled roof, shimenawa rope, offering box & stone steps. Door faces +z. */
export function buildShrine(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  const W = 16, D = 11, podH = 1.1, wallW = 12.2, wallD = 8.2, wallH = 4.0, floorY = podH, wallTop = floorY + wallH;
  // Stone podium, dark timber veranda, front steps
  box(W + 1.8, podH, D + 1.8, PALETTE.STONE, 0, podH / 2, 0, g);
  box(W + 0.5, 0.2, D + 0.5, PALETTE.WOOD_DARK, 0, floorY + 0.02, 0, g);
  for (let i = 0; i < 3; i++) {
    const sy = floorY - 0.18 - i * 0.3, sz = D / 2 + 1.24 + i * 0.64, sw = 7.6 - i * 0.5;
    box(sw, 0.3, 0.72, PALETTE.STONE, 0, sy, sz, g);
    snowBlock(sw * 0.9, 0.09, 0.5, 0, sy + 0.19, sz, g);
  }
  box(8.4, 0.16, 1.2, PALETTE.STONE, 0, 0.08, D / 2 + 3.1, g);
  // Plaster hall body with dark timber lower & upper bands
  box(wallW, wallH, wallD, PALETTE.PLASTER, 0, floorY + wallH / 2, -0.5, g);
  box(wallW + 0.16, 0.6, wallD + 0.16, PALETTE.WOOD_DARK, 0, floorY + 0.3, -0.5, g);
  box(wallW + 0.16, 0.36, wallD + 0.16, PALETTE.WOOD_DARK, 0, wallTop - 0.18, -0.5, g);
  // Vermilion pillars: front/back colonnade + side bays on stone footings
  for (const x of [-5.9, -3.55, -1.2, 1.2, 3.55, 5.9]) {
    for (const z of [4.3, -4.2]) {
      box(0.42, wallH + 0.5, 0.42, PALETTE.VERMILION, x, floorY + (wallH + 0.5) / 2, z, g);
      box(0.62, 0.22, 0.62, PALETTE.STONE, x, floorY + 0.11, z, g);
    }
  }
  for (const x of [-5.9, 5.9]) for (const z of [-1.6, 1.4]) {
    box(0.42, wallH + 0.5, 0.42, PALETTE.VERMILION, x, floorY + (wallH + 0.5) / 2, z, g);
  }
  // Vermilion tie beams
  for (const z of [4.3, -4.2]) box(W - 1.4, 0.3, 0.32, PALETTE.VERMILION, 0, 4.86, z, g);
  for (const s of [-1, 1]) box(0.3, 0.3, 8.9, PALETTE.VERMILION, s * 5.9, 4.86, 0, g);
  // Front glowing shoji panels latticed in dark timber + central double doors with gold pulls
  for (const px of [-4.72, -2.37, 2.37, 4.72]) {
    box(1.82, 2.35, 0.12, PALETTE.WINDOW, px, 2.95, 3.62, g);
    for (const gy of [2.1, 2.8, 3.5, 4.12]) box(1.92, 0.07, 0.16, PALETTE.WOOD_DARK, px, gy, 3.67, g);
    for (const gx of [-0.5, 0, 0.5]) box(0.07, 2.4, 0.16, PALETTE.WOOD_DARK, px + gx, 2.95, 3.67, g);
  }
  for (const s of [-1, 1]) {
    box(0.86, 2.5, 0.16, PALETTE.WOOD_DARK, s * 0.5, 2.95, 3.62, g);
    box(0.1, 0.4, 0.2, PALETTE.GOLD_BELL, s * 0.16, 3.0, 3.73, g);
  }
  box(2.1, 0.22, 0.3, PALETTE.VERMILION, 0, 4.35, 3.68, g);
  // Side shoji windows
  for (const s of [-1, 1]) for (const wz of [-2.2, 0.8]) {
    box(0.14, 1.5, 1.7, PALETTE.WINDOW, s * 6.16, 3.2, wz, g);
    for (const gy of [2.62, 3.2, 3.78]) box(0.2, 0.07, 1.84, PALETTE.WOOD_DARK, s * 6.18, gy, wz, g);
    box(0.22, 0.12, 1.95, PALETTE.WOOD_DARK, s * 6.18, 4.0, wz, g);
  }
  // Offering box (saisen-bako), hanging bell rope & gold bell
  box(2.2, 0.86, 1.05, PALETTE.WOOD_DARK, 0, floorY + 0.45, 5.0, g);
  for (let k = -2; k <= 2; k++) box(0.14, 0.08, 0.95, PALETTE.WOOD_WARM, k * 0.38, floorY + 0.92, 5.0, g);
  box(2.3, 0.12, 1.15, PALETTE.GOLD_BELL, 0, floorY + 0.06, 5.0, g);
  rod(P(0, 4.86, 5.08), P(0, 4.05, 5.08), 0.07, PALETTE.STRAW, g);
  add(new THREE.SphereGeometry(0.24, 10, 8), PALETTE.GOLD_BELL, P(0, 4.0, 5.08), g);
  // Shimenawa straw rope with folded paper shide & tassels
  const rope = add(new THREE.CylinderGeometry(0.23, 0.3, 10.2, 10), PALETTE.STRAW, P(0, 4.5, 4.56), g);
  rope.rotation.z = Math.PI / 2;
  for (const sx of [-3.7, -1.25, 1.25, 3.7]) {
    for (let k = 0; k < 3; k++) {
      const sh = box(0.3, 0.26, 0.06, PALETTE.PAPER, sx + (k % 2 ? 0.14 : -0.03), 4.16 - k * 0.27, 4.8, g);
      sh.rotation.z = k % 2 ? 0.28 : -0.28;
    }
  }
  for (const sx of [-2.5, 2.5]) add(new THREE.ConeGeometry(0.15, 0.62, 7), PALETTE.STRAW, P(sx, 4.06, 4.56), g);
  // Hanging paper lanterns under the front eaves
  for (const lx of [-5.3, -2.95, 2.95, 5.3]) {
    rod(P(lx, 6.85, 6.25), P(lx, 6.5, 6.25), 0.03, PALETTE.INK, g);
    paperLantern(lx, 6.15, 6.25, g, lx % 2 > 0 ? PALETTE.LAMP_WARM : PALETTE.LAMP_RED, lx % 2 > 0 ? '#ffb060' : '#ff5a44', 2.8);
    lightPool(lx % 2 > 0 ? PALETTE.POOL_WARM : PALETTE.POOL_RED, 9, lx, 6.4, g);
  }
  // Curved two-tier tiled roof with snow, black eave trims & vermilion underside
  const zc = -0.5;
  const roofSlab = (yMid: number, zMid: number, slopeLen: number, ang: number, w: number, th: number, snowW: number, snowLen: number, eave: boolean) => {
    const grp = new THREE.Group();
    grp.position.set(0, yMid, zMid);
    grp.rotation.x = ang;
    g.add(grp);
    box(w, th, slopeLen, PALETTE.ROOF_TILE, 0, 0, 0, grp);
    snowBlock(snowW, 0.2, snowLen, 0, th / 2 + 0.13, 0, grp);
    if (eave) {
      const sd = Math.sign(ang);
      box(w + 0.18, 0.24, 0.22, PALETTE.LACQUER_BLACK, 0, -0.02, sd * slopeLen * 0.5, grp);
      box(w - 0.2, 0.14, 0.16, PALETTE.VERMILION, 0, -0.17, sd * (slopeLen * 0.5 - 0.12), grp);
    }
  };
  for (const sd of [-1, 1]) {
    roofSlab(9.02, zc + sd * 2.4, 5.7, sd * 0.488, W + 3.4, 0.3, W + 2.6, 3.9, false); // upper sweep
    roofSlab(7.12, zc + sd * 6.25, 3.22, sd * 0.407, W + 4.8, 0.26, W + 4.1, 2.05, true); // lower sweep
  }
  // Ridge beam, snow ridge roll & golden end ornaments
  box(W + 3.9, 0.55, 0.82, PALETTE.ROOF_TILE, 0, 10.42, zc, g);
  const ridgeSnow = add(new THREE.CylinderGeometry(0.23, 0.23, W + 4.0, 10), PALETTE.SNOW_SOFT, P(0, 10.84, zc), g);
  ridgeSnow.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) {
    box(0.62, 0.8, 1.0, PALETTE.LACQUER_BLACK, s * (W / 2 + 1.92), 10.5, zc, g);
    const horn = box(1.1, 0.3, 0.45, PALETTE.GOLD_BELL, s * (W / 2 + 2.35), 10.95, zc, g);
    horn.rotation.z = s * 0.55;
  }
  // Plaster gable triangles with vermilion king posts & gold crests
  for (const s of [-1, 1]) {
    const tri = new THREE.Shape();
    tri.moveTo(-3.9, 0); tri.lineTo(3.9, 0); tri.lineTo(0, 4.3); tri.closePath();
    const gab = new THREE.ExtrudeGeometry(tri, { depth: 0.34, bevelEnabled: false });
    gab.translate(0, 0, -0.17);
    gab.rotateY(Math.PI / 2);
    add(gab, PALETTE.PLASTER, P(s * 6.05, 5.15, zc), g);
    box(0.36, 2.4, 0.34, PALETTE.VERMILION, s * 6.2, 6.55, zc, g);
    const orn = add(new THREE.OctahedronGeometry(0.55, 0), PALETTE.GOLD_BELL, P(s * 6.34, 7.85, zc), g);
    orn.scale.set(0.28, 1, 0.78);
  }
  // Warm shrine glow & ground light pools
  glow('#ffd26a', 8.5, P(0, 6.2, 4.6), g);
  lightPool(PALETTE.POOL_GOLD, 30, 0, 8, g);
  lightPool(PALETTE.POOL_WARM, 22, 0, 21, g);
  return g;
}

/** Five-story vermilion & plaster pagoda with tiled eaves, snow-capped roofs and a golden spire. */
export function buildPagoda(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  box(9.8, 1.1, 9.8, PALETTE.STONE, 0, 0.55, 0, g);
  box(10.4, 0.22, 10.4, PALETTE.WOOD_DARK, 0, 1.16, 0, g);
  for (let i = 0; i < 2; i++) {
    box(3.9 - i * 0.45, 0.3, 0.66, PALETTE.STONE, 0, 0.86 - i * 0.3, 5.55 + i * 0.58, g);
    snowBlock((3.9 - i * 0.45) * 0.9, 0.08, 0.46, 0, 1.04 - i * 0.3, 5.55 + i * 0.58, g);
  }
  let y = 1.27;
  for (let i = 0; i < 5; i++) {
    const half = 3.3 * Math.pow(0.88, i);
    const bh = i === 0 ? 3.45 : 2.35;
    box(half * 1.62, bh, half * 1.62, PALETTE.PLASTER, 0, y + bh / 2, 0, g);
    box(half * 1.74, 0.34, half * 1.74, PALETTE.WOOD_DARK, 0, y + 0.17, 0, g);
    box(half * 1.74, 0.3, half * 1.74, PALETTE.VERMILION, 0, y + bh - 0.15, 0, g);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      box(0.34, bh, 0.34, PALETTE.VERMILION, sx * half, y + bh / 2, sz * half, g);
    }
    // Glowing shoji window on each of the four faces
    const wy = y + bh * 0.57, ww = half * 0.82, wh = bh * 0.48;
    box(ww, wh, 0.12, PALETTE.WINDOW, 0, wy, half * 0.82 + 0.02, g);
    box(ww, wh, 0.12, PALETTE.WINDOW, 0, wy, -half * 0.82 - 0.02, g);
    box(0.12, wh, ww, PALETTE.WINDOW, half * 0.82 + 0.02, wy, 0, g);
    box(0.12, wh, ww, PALETTE.WINDOW, -half * 0.82 - 0.02, wy, 0, g);
    for (const sd of [-1, 1]) {
      box(ww * 1.08, 0.09, 0.18, PALETTE.WOOD_DARK, 0, wy + wh * 0.5, sd * (half * 0.82 + 0.04), g);
      box(ww * 1.08, 0.09, 0.18, PALETTE.WOOD_DARK, 0, wy - wh * 0.5, sd * (half * 0.82 + 0.04), g);
      box(0.18, 0.09, ww * 1.08, PALETTE.WOOD_DARK, sd * (half * 0.82 + 0.04), wy + wh * 0.5, 0, g);
      box(0.18, 0.09, ww * 1.08, PALETTE.WOOD_DARK, sd * (half * 0.82 + 0.04), wy - wh * 0.5, 0, g);
    }
    // Wide eave slab with black lacquer & vermilion rim, then a four-sided tiled pyramid roof
    const ry0 = y + bh;
    box(half * 5.2, 0.22, half * 5.2, PALETTE.LACQUER_BLACK, 0, ry0 + 0.11, 0, g);
    box(half * 4.9, 0.14, half * 4.9, PALETTE.VERMILION, 0, ry0 + 0.27, 0, g);
    const roofH = i === 0 ? 2.0 : 1.62;
    const roofBase = ry0 + 0.34;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(half * 3.3, roofH, 4), PALETTE.ROOF_TILE);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(0, roofBase + roofH / 2, 0);
    g.add(roof);
    const snowRoof = new THREE.Mesh(new THREE.ConeGeometry(half * 2.05, roofH * 0.55, 4), PALETTE.SNOW_SOFT);
    snowRoof.rotation.y = Math.PI / 4;
    snowRoof.position.set(0, roofBase + roofH * 0.72, 0);
    g.add(snowRoof);
    y = roofBase + roofH * 0.78;
  }
  // Golden sōrin spire with nine rings
  const spireBase = y + 0.05;
  rod(P(0, spireBase - 0.3, 0), P(0, spireBase + 4.6, 0), 0.13, PALETTE.GOLD_BELL, g);
  for (let k = 0; k < 5; k++) add(new THREE.CylinderGeometry(0.44 - k * 0.05, 0.44 - k * 0.05, 0.1, 10), PALETTE.GOLD_BELL, P(0, spireBase + 0.85 + k * 0.62, 0), g);
  add(new THREE.SphereGeometry(0.24, 10, 8), PALETTE.GOLD_BELL, P(0, spireBase + 4.75, 0), g);
  glow('#ffcf7a', 6.5, P(0, 13.5, 0), g);
  lightPool(PALETTE.POOL_GOLD, 24, 0, 0, g);
  return g;
}

/** Two-story hot-spring ryokan: glowing shoji, noren curtain, red entrance lanterns, tiled roofs, pent eave skirt & bath vent. Door faces +z. */
export function buildBathhouse(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  const W = 15, D = 10, base = 0.5, h1 = 3.3, h2 = 2.9, top1 = base + h1, top2 = top1 + h2;
  box(W + 1.2, base, D + 1.2, PALETTE.STONE, 0, base / 2, 0, g);
  box(W + 0.8, 0.22, D + 0.8, PALETTE.WOOD_DARK, 0, base + 0.09, 0, g);
  // Ground floor plaster body & dark timber skirt
  box(W, h1, D, PALETTE.PLASTER, 0, base + h1 / 2, 0, g);
  box(W + 0.14, 0.95, D + 0.14, PALETTE.WOOD_DARK, 0, base + 0.475, 0, g);
  // Vermilion posts across the front + corners
  for (const x of [-7.2, -4.3, -1.4, 1.4, 4.3, 7.2]) box(0.34, h1, 0.34, PALETTE.VERMILION, x, base + h1 / 2 + 0.05, D / 2 + 0.06, g);
  for (const s of [-1, 1]) box(0.34, h1, 0.34, PALETTE.VERMILION, s * (W / 2 + 0.06), base + h1 / 2 + 0.05, s * 3.0, g);
  // Front shoji bays with lattice bars
  for (const px of [-5.75, -2.85, 2.85, 5.75]) {
    box(2.2, 1.75, 0.12, PALETTE.WINDOW, px, base + 1.7, D / 2 + 0.04, g);
    for (const gy of [1.15, 1.7, 2.25]) box(2.32, 0.07, 0.16, PALETTE.WOOD_DARK, px, base + gy, D / 2 + 0.08, g);
    for (const gx of [-0.55, 0, 0.55]) box(0.07, 1.82, 0.16, PALETTE.WOOD_DARK, px + gx, base + 1.7, D / 2 + 0.08, g);
  }
  // Central entrance: timber frame, glowing sliding doors, indigo noren curtain
  box(2.7, 2.55, 0.2, PALETTE.WOOD_DARK, 0, base + 1.42, D / 2 + 0.02, g);
  box(2.1, 2.2, 0.14, PALETTE.WINDOW, 0, base + 1.32, D / 2 + 0.12, g);
  box(0.08, 2.2, 0.18, PALETTE.WOOD_DARK, 0, base + 1.32, D / 2 + 0.16, g);
  box(2.8, 0.1, 0.1, PALETTE.WOOD_DARK, 0, base + 2.52, D / 2 + 0.34, g);
  for (const nx of [-0.9, -0.3, 0.3, 0.9]) {
    box(0.52, 0.95, 0.05, PALETTE.NOREN, nx, base + 2.02, D / 2 + 0.34, g);
    box(0.3, 0.2, 0.06, PALETTE.PAPER, nx, base + 2.12, D / 2 + 0.37, g);
  }
  // Entrance red paper lanterns with warm pools
  for (const lx of [-1.95, 1.95]) {
    rod(P(lx, base + 3.05, D / 2 + 0.5), P(lx, base + 2.92, D / 2 + 0.5), 0.03, PALETTE.INK, g);
    paperLantern(lx, base + 2.6, D / 2 + 0.5, g, PALETTE.LAMP_RED, '#ff5a44', 3.4);
    lightPool(PALETTE.POOL_RED, 11, lx, D / 2 + 1.6, g);
  }
  lightPool(PALETTE.POOL_WARM, 18, 0, D / 2 + 2.6, g);
  // Upper floor with shoji row, timber rails & vermilion corner posts
  box(W - 2.0, h2, D - 2.0, PALETTE.PLASTER, 0, top1 + h2 / 2, -0.3, g);
  box(W - 1.9, 0.5, D - 1.9, PALETTE.WOOD_DARK, 0, top1 + 0.25, -0.3, g);
  box(W - 1.9, 0.34, D - 1.9, PALETTE.WOOD_DARK, 0, top2 - 0.17, -0.3, g);
  for (const s of [-1, 1]) for (const sz of [-1, 1]) {
    box(0.36, h2, 0.36, PALETTE.VERMILION, s * (W / 2 - 1.1), top1 + h2 / 2, -0.3 + sz * (D / 2 - 1.1), g);
  }
  for (const wx of [-4.25, -2.15, 0, 2.15, 4.25]) {
    box(1.7, 1.45, 0.12, PALETTE.WINDOW, wx, top1 + 1.5, 3.74, g);
    box(1.82, 0.08, 0.16, PALETTE.WOOD_DARK, wx, top1 + 1.5, 3.78, g);
    box(0.08, 1.52, 0.16, PALETTE.WOOD_DARK, wx, top1 + 1.5, 3.78, g);
  }
  // Pent eave skirt wrapping the first floor
  const pent = (w: number, len: number, ang: number, x: number, y: number, z: number, rotY: number) => {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.set(ang, rotY, 0, 'YXZ');
    g.add(grp);
    box(w, 0.2, len, PALETTE.ROOF_TILE, 0, 0, 0, grp);
    snowBlock(w - 0.5, 0.18, len * 0.64, 0, 0.2, 0, grp);
    box(w + 0.12, 0.2, 0.18, PALETTE.LACQUER_BLACK, 0, -0.03, len / 2, grp);
  };
  pent(W + 2.4, 2.9, 0.3, 0, 3.9, D / 2 + 1.25, 0);
  pent(W + 2.4, 2.9, -0.3, 0, 3.9, -D / 2 - 1.25, Math.PI);
  pent(D + 1.2, 2.9, 0.3, W / 2 + 1.3, 3.9, 0, Math.PI / 2);
  pent(D + 1.2, 2.9, 0.3, -W / 2 - 1.3, 3.9, 0, -Math.PI / 2);
  // Main gable roof with snow & ridge roll
  const rise = 3.0, half = D / 2 + 0.5, ang = Math.atan2(rise, half - 0.6), slope = (half + 0.5) / Math.cos(ang), ridge = top2 + rise + 0.15;
  for (const s of [-1, 1]) {
    const p = new THREE.Group();
    p.position.set(0, ridge, -0.3);
    p.rotation.x = s * ang;
    g.add(p);
    box(W + 1.8, 0.26, slope, PALETTE.ROOF_TILE, 0, 0, (s * slope) / 2, p);
    snowBlock(W + 1.4, 0.24, slope * 0.62, 0, 0.22, s * slope * 0.3, p);
    box(W + 1.92, 0.22, 0.2, PALETTE.LACQUER_BLACK, 0, -0.04, s * slope, p);
  }
  const ridgeCap = add(new THREE.CylinderGeometry(0.23, 0.23, W + 2.0, 10), PALETTE.SNOW_SOFT, P(0, ridge + 0.2, -0.3), g);
  ridgeCap.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) {
    const tri = new THREE.Shape();
    tri.moveTo(-4, 0); tri.lineTo(4, 0); tri.lineTo(0, rise); tri.closePath();
    const gab = new THREE.ExtrudeGeometry(tri, { depth: 0.3, bevelEnabled: false });
    gab.translate(0, 0, -0.15);
    gab.rotateY(Math.PI / 2);
    add(gab, PALETTE.WOOD_DARK, P(s * 6.52, top2, -0.3), g);
    const orn = add(new THREE.OctahedronGeometry(0.42, 0), PALETTE.GOLD_BELL, P(s * 6.74, top2 + 1.9, -0.3), g);
    orn.scale.set(0.3, 1, 0.8);
  }
  // Wooden bath steam vent on the roof
  box(1.0, 1.3, 1.0, PALETTE.WOOD_DARK, -4.2, ridge + 0.15, -1.6, g);
  snowBlock(1.15, 0.18, 1.15, -4.2, ridge + 0.88, -1.6, g);
  g.userData['chimney'] = P(-4.2, ridge + 1.0, -1.6);
  glow('#ffb060', 7.0, P(0, base + 2.4, D / 2 + 1.2), g);
  return g;
}

/** Small open-front tea pavilion with a four-sided tiled roof, noren curtain, warm lantern & shoji glow. */
export function buildTeaHouse(scale = 1, red = true): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  box(7.8, 0.46, 7.0, PALETTE.STONE, 0, 0.23, 0, g);
  box(8.2, 0.18, 7.4, PALETTE.WOOD_DARK, 0, 0.55, 0, g);
  const floor = 0.64;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    box(0.36, 3.05, 0.36, PALETTE.VERMILION, sx * 3.25, floor + 1.52, sz * 2.75, g);
    box(0.52, 0.2, 0.52, PALETTE.STONE, sx * 3.25, floor + 0.1, sz * 2.75, g);
  }
  // Back & side plaster walls with a timber mid rail
  box(6.5, 2.75, 0.24, PALETTE.PLASTER, 0, floor + 1.38, -2.65, g);
  box(0.24, 2.75, 5.4, PALETTE.PLASTER, -3.25, floor + 1.38, 0, g);
  box(0.24, 2.75, 5.4, PALETTE.PLASTER, 3.25, floor + 1.38, 0, g);
  for (const s of [-1, 1]) box(0.3, 0.26, 5.6, PALETTE.WOOD_DARK, s * 3.25, floor + 1.2, 0, g);
  box(6.7, 0.28, 0.3, PALETTE.WOOD_DARK, 0, floor + 1.2, -2.65, g);
  // Front beam, noren curtain & open-view shoji screen at the back
  box(6.9, 0.32, 0.32, PALETTE.VERMILION, 0, floor + 2.95, 2.75, g);
  box(2.8, 1.6, 0.1, PALETTE.WINDOW, 0, floor + 1.5, -2.5, g);
  box(3.0, 0.1, 0.16, PALETTE.WOOD_DARK, 0, floor + 2.36, -2.46, g);
  box(0.1, 1.7, 0.16, PALETTE.WOOD_DARK, 0, floor + 1.5, -2.46, g);
  for (const nx of [-1.0, -0.34, 0.34, 1.0]) {
    box(0.56, 0.9, 0.05, PALETTE.NOREN, nx, floor + 2.36, 2.78, g);
    box(0.3, 0.18, 0.06, PALETTE.PAPER, nx, floor + 2.46, 2.81, g);
  }
  // Counter bench & tea set inside
  box(3.4, 0.62, 0.9, PALETTE.WOOD_WARM, 0, floor + 0.31, 0.9, g);
  add(new THREE.CylinderGeometry(0.22, 0.22, 0.22, 8), PALETTE.WOOD_DARK, P(-0.8, floor + 0.73, 0.9), g);
  add(new THREE.SphereGeometry(0.2, 8, 6), PALETTE.GOLD_BELL, P(0.6, floor + 0.82, 0.9), g);
  // Four-sided hip roof with black eave slab, vermilion rim, snow cap & gold finial
  box(9.2, 0.24, 8.2, PALETTE.LACQUER_BLACK, 0, 3.86, 0, g);
  box(8.7, 0.14, 7.7, PALETTE.VERMILION, 0, 4.02, 0, g);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(6.2, 2.5, 4), PALETTE.ROOF_TILE);
  roof.rotation.y = Math.PI / 4;
  roof.position.set(0, 5.3, 0);
  g.add(roof);
  const snowRoof = new THREE.Mesh(new THREE.ConeGeometry(3.7, 1.35, 4), PALETTE.SNOW_SOFT);
  snowRoof.rotation.y = Math.PI / 4;
  snowRoof.position.set(0, 5.78, 0);
  g.add(snowRoof);
  add(new THREE.SphereGeometry(0.24, 9, 7), PALETTE.GOLD_BELL, P(0, 6.62, 0), g);
  rod(P(0, floor + 2.8, 2.95), P(0, floor + 2.66, 2.95), 0.03, PALETTE.INK, g);
  paperLantern(0, floor + 2.38, 2.95, g, red ? PALETTE.LAMP_RED : PALETTE.LAMP_WARM, red ? '#ff5a44' : '#ffb060', 3.2);
  lightPool(red ? PALETTE.POOL_RED : PALETTE.POOL_WARM, 13, 0, 3.9, g);
  lightPool(PALETTE.POOL_WARM, 16, 0, 0, g);
  return g;
}

/** Festival yatai stall: striped awning, snow cap, hanging paper lanterns, bowls & crates on the counter. */
export function buildFestivalStall(): THREE.Group {
  const g = new THREE.Group();
  box(3.2, 0.2, 2.0, PALETTE.STONE, 0, 0.1, 0, g);
  for (const sx of [-1.4, 1.4]) {
    box(0.16, 2.2, 0.16, PALETTE.WOOD_DARK, sx, 1.2, 0.78, g);
    box(0.16, 2.72, 0.16, PALETTE.WOOD_DARK, sx, 1.46, -0.72, g);
  }
  box(2.9, 0.85, 0.6, PALETTE.WOOD_WARM, 0, 0.62, 0.6, g);
  box(3.06, 0.12, 0.78, PALETTE.LACQUER_BLACK, 0, 1.08, 0.6, g);
  box(2.9, 2.1, 0.12, PALETTE.WOOD_DARK, 0, 1.3, -0.72, g);
  const aw = new THREE.Group();
  aw.position.set(0, 2.66, 0);
  aw.rotation.x = 0.26;
  g.add(aw);
  box(3.5, 0.14, 2.3, PALETTE.AWNING, 0, 0, 0.05, aw);
  box(3.5, 0.3, 0.1, PALETTE.AWNING, 0, -0.2, 1.16, aw);
  snowBlock(3.54, 0.2, 1.3, 0, 0.16, -0.4, aw);
  // Hanging paper lanterns under the front valance
  for (let i = 0; i < 4; i++) {
    const lx = -1.23 + i * 0.82;
    rod(P(lx, 2.56, 1.2), P(lx, 2.45, 1.2), 0.025, PALETTE.INK, g);
    add(new THREE.SphereGeometry(0.2, 9, 7), i % 2 ? PALETTE.LAMP_WARM : PALETTE.LAMP_RED, P(lx, 2.26, 1.2), g).scale.set(1, 1.25, 1);
    add(new THREE.CylinderGeometry(0.12, 0.12, 0.07, 8), PALETTE.LACQUER_BLACK, P(lx, 2.51, 1.2), g);
    add(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 8), PALETTE.LACQUER_BLACK, P(lx, 2.01, 1.2), g);
  }
  // Steaming bowls & a lacquer crate on the counter
  for (let i = 0; i < 3; i++) add(new THREE.CylinderGeometry(0.22, 0.16, 0.14, 9), PALETTE.FRAME, P(-0.95, 1.21 + i * 0.13, 0.58), g);
  add(new THREE.CylinderGeometry(0.24, 0.2, 0.24, 9), PALETTE.LACQUER_BLACK, P(-0.25, 1.26, 0.58), g);
  add(new THREE.SphereGeometry(0.21, 9, 7), PALETTE.VERMILION, P(0.55, 1.3, 0.6), g);
  box(0.62, 0.34, 0.5, PALETTE.WOOD_WARM, 1.1, 1.31, 0.6, g);
  glow('#ffb060', 3.6, P(0, 2.26, 1.25), g);
  lightPool(PALETTE.POOL_WARM, 12, 0, 1.8, g);
  return g;
}

/** Stone komainu guardian fox on a pedestal with a red bib. Faces +z. */
export function buildKomainu(scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  box(1.15, 0.95, 1.5, PALETTE.STONE, 0, 0.48, 0, g);
  box(1.3, 0.16, 1.65, PALETTE.STONE, 0, 0.97, 0, g);
  snowBlock(1.16, 0.14, 1.5, 0, 1.1, 0, g);
  add(new THREE.CylinderGeometry(0.24, 0.4, 1.0, 8), PALETTE.STONE, P(0, 1.7, -0.1), g);
  add(new THREE.SphereGeometry(0.34, 9, 7), PALETTE.STONE, P(0, 2.36, 0.02), g);
  for (const s of [-1, 1]) {
    add(new THREE.ConeGeometry(0.14, 0.36, 5), PALETTE.STONE, P(s * 0.18, 2.75, 0.02), g);
    add(new THREE.SphereGeometry(0.05, 6, 5), PALETTE.INK, P(s * 0.13, 2.42, 0.3), g);
  }
  const snout = add(new THREE.ConeGeometry(0.16, 0.5, 6), PALETTE.STONE, P(0, 2.32, 0.32), g);
  snout.rotation.x = Math.PI / 2;
  const tail = add(new THREE.ConeGeometry(0.2, 0.95, 6), PALETTE.STONE, P(0, 2.15, -0.42), g);
  tail.rotation.x = -0.5;
  box(0.5, 0.28, 0.1, PALETTE.LAMP_RED, 0, 2.08, 0.3, g);
  return g;
}

/** Soft low-poly snow dollop (much cheaper than a rounded box, used in quantity on foliage). */
function snowPuff(x: number, y: number, z: number, sx: number, sy: number, sz: number, parent: THREE.Object3D) {
  const m = add(new THREE.SphereGeometry(1, 10, 6), PALETTE.SNOW_SOFT, P(x, y, z), parent);
  m.scale.set(sx, sy, sz);
}

/** Red maple or pink-blossom tree with snow resting on its crown. */
export function buildBlossomTree(kind: 'maple' | 'sakura', scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  const mat = kind === 'maple' ? PALETTE.MAPLE : PALETTE.SAKURA;
  add(new THREE.CylinderGeometry(0.13, 0.25, 2.3, 6), PALETTE.WOOD_DARK, P(0, 1.1, 0), g);
  rod(P(0, 1.9, 0), P(0.72, 3.0, 0.2), 0.08, PALETTE.WOOD_DARK, g);
  rod(P(0, 1.8, 0), P(-0.62, 2.9, -0.25), 0.08, PALETTE.WOOD_DARK, g);
  const blobs: [number, number, number, number][] = [
    [0, 3.55, 0, 1.25], [0.95, 3.1, 0.3, 0.9], [-0.9, 3.15, -0.25, 0.95], [0.15, 3.05, -0.85, 0.85], [-0.2, 3.0, 0.85, 0.8],
  ];
  for (const [x, y, z, r] of blobs) {
    const b = add(new THREE.IcosahedronGeometry(r, 0), mat, P(x, y, z), g);
    b.scale.set(1.1, 0.82, 1.1);
    b.rotation.set(x, y, z);
  }
  snowPuff(0.05, 4.2, 0, 0.86, 0.3, 0.8, g);
  snowPuff(0.95, 3.66, 0.3, 0.55, 0.22, 0.52, g);
  snowPuff(-0.88, 3.7, -0.25, 0.58, 0.22, 0.54, g);
  return g;
}

/** Clump of tall green bamboo stalks with snowy leaf tufts. */
export function buildBambooCluster(scale = 1, stalks = 8): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  for (let i = 0; i < stalks; i++) {
    const a = (i / stalks) * Math.PI * 2 + (i % 3) * 0.7;
    const rad = 0.25 + (i % 4) * 0.32;
    const t = new THREE.Group();
    t.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad);
    t.rotation.z = Math.cos(a) * 0.035 * (i % 2 ? 1 : -1);
    t.rotation.x = Math.sin(a) * 0.03;
    g.add(t);
    const h = 6.2 + (i % 5) * 0.75;
    add(new THREE.CylinderGeometry(0.1, 0.16, h, 5), PALETTE.BAMBOO, P(0, h / 2, 0), t);
    for (let k = 0; k < 3; k++) add(new THREE.CylinderGeometry(0.18, 0.18, 0.12, 5), PALETTE.BAMBOO, P(0, 1.4 + k * 1.9, 0), t);
    for (let k = 0; k < 3; k++) {
      const leaf = add(new THREE.IcosahedronGeometry(0.62, 0), PALETTE.BAMBOO_LEAF, P(Math.cos(a + k * 2.1) * 0.5, h - 0.5 - k * 0.75, Math.sin(a + k * 2.1) * 0.5), t);
      leaf.scale.set(1.15, 0.62, 1.15);
      leaf.rotation.y = a + k;
    }
    if (i % 3 === 0) snowPuff(0, h + 0.08, 0, 0.42, 0.16, 0.42, t);
  }
  return g;
}

/** Flat drive-over vermilion garden bridge with arched railings, gold post caps. Deck runs along z. */
export function buildRedBridge(len = 20, width = 11): THREE.Group {
  const g = new THREE.Group();
  box(width, 0.24, len, PALETTE.WOOD_WARM, 0, 0.12, 0, g);
  for (let z = -len / 2 + 0.8; z <= len / 2 - 0.8; z += 2.1) box(width + 0.34, 0.14, 0.34, PALETTE.VERMILION, 0, 0.24, z, g);
  const arch = (z: number) => 1.0 + 0.85 * (1 - (z / (len / 2)) ** 2);
  for (const s of [-1, 1]) {
    const rx = s * (width / 2 - 0.16);
    box(0.3, 0.26, len, PALETTE.LACQUER_BLACK, rx, 0.34, 0, g);
    const segs = 8;
    let prevY = arch(-len / 2), prevZ = -len / 2;
    box(0.38, prevY, 0.5, PALETTE.VERMILION, rx, prevY / 2, -len / 2 + 0.25, g);
    for (let i = 1; i <= segs; i++) {
      const z1 = -len / 2 + (i / segs) * len;
      const y1 = arch(z1);
      box(0.26, y1, 0.26, PALETTE.VERMILION, rx, y1 / 2, z1, g);
      add(new THREE.SphereGeometry(0.16, 7, 5), PALETTE.GOLD_BELL, P(rx, y1 + 0.14, z1), g);
      const dz = z1 - prevZ, dy = y1 - prevY, dl = Math.hypot(dz, dy);
      const rail = box(0.2, 0.18, dl, PALETTE.VERMILION, rx, (y1 + prevY) / 2, (z1 + prevZ) / 2, g);
      rail.rotation.x = -Math.atan2(dy, dz);
      prevY = y1;
      prevZ = z1;
    }
  }
  return g;
}

export function exportGLB(obj: THREE.Object3D, filename = 'ink-model.glb'): Promise<ArrayBuffer | null> {
  const copy = obj.clone(true);
  // glTF has no sprites or ShaderMaterial: drop glow sprites and swap the parallax window shader for a warm emissive pane in the exported copy only.
  const strip: THREE.Object3D[] = [];
  copy.traverse(o => {
    if ((o as THREE.Sprite).isSprite) strip.push(o);
    else if (o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial) {
      o.material = new THREE.MeshStandardMaterial({ color: '#ffc46b', emissive: '#ff9d40', emissiveIntensity: 0.7, roughness: 0.7 });
    }
  });
  strip.forEach(o => o.removeFromParent());
  // Drop the empty scenery groups left behind after baking so the exported hierarchy only holds real meshes.
  const prune = (o: THREE.Object3D) => {
    for (const c of [...o.children]) {
      prune(c);
      if (!c.children.length && !(c as THREE.Mesh).isMesh && !(c as THREE.Points).isPoints && !(c as THREE.Line).isLine) c.removeFromParent();
    }
  };
  prune(copy);
  return new Promise(resolve => {
    new GLTFExporter().parse(
      copy,
      buf => {
        if (!(buf instanceof ArrayBuffer)) { resolve(null); return; }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([buf]));
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        resolve(buf);
      },
      err => { console.error('GLB export error:', err); resolve(null); },
      { binary: true },
    );
  });
}
