import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { BuiltMap,MapDef } from './maps';
import type { Campus, Block } from './campus';
import { buildNav,type Road } from './campus/geom';
import { valleySurfaces } from './kiriSurface';

type Level={paths:Road[];gates:number[][];lights:number[][];instances:Record<string,number[][]>};
// Collapse small details into shared vertices for the distant instance layer.
function distantGeometry(src:T.BufferGeometry,cell:number){
  const p=src.getAttribute('position'),idx=src.index;
  const buckets=new Map<string,number>(),ids:number[]=[],v:number[]=[],f:number[]=[];
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const k=[x,y,z].map(n=>Math.round(n/cell)).join('/');
    if(!buckets.has(k)){buckets.set(k,v.length/3);v.push(x,y,z);}
    ids.push(buckets.get(k)!);
  }
  for(let i=0;i<(idx?.count??p.count);i+=3){
    const a=ids[idx?idx.getX(i):i],b=ids[idx?idx.getX(i+1):i+1],c=ids[idx?idx.getX(i+2):i+2];
    if(a!==b&&b!==c&&a!==c)f.push(a,b,c);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(v,3));geo.setIndex(f);geo.computeVertexNormals();
  return geo;
}
function isMesh(o:T.Object3D):o is T.Mesh {return (o as T.Mesh).isMesh===true;}
const decks=[185,48,-62,-154];
const clamp=T.MathUtils.clamp;
async function load(path:string){
  const r=await fetch(import.meta.env.BASE_URL+'kiri/'+path);
  if(!r.ok)throw Error('Could not load '+path);
  return r;
}

export async function buildKiri(def:MapDef,scene:T.Scene,enhanced=true):Promise<BuiltMap>{
  const [asset,bytes,level]=await Promise.all([
    load('valley.bin').then(r=>new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()).then(buf=>new GLTFLoader().parseAsync(buf,'')),
    load('terrain.bin').then(r=>r.arrayBuffer()),
    load('level.json').then(r=>r.json() as Promise<Level>)
  ]);
  const group=asset.scene;group.name='Kiri Valley';
  const fields=new Int16Array(bytes), {shade,clock}=valleySurfaces(enhanced);
  const roads=level.paths,main=roads[0].pts;
  // Raise the low bank under each transition to meet the final bridge plank.
  for(const d of decks)for(let a=-5;a<=5;a++)for(let offset=24;offset<=30;offset++)for(const side of [-1,1]){
    const index=(240-d-a)*481+240+side*offset;
    const blend=clamp((30-offset)/5,0,1);
    fields[index]=Math.round(T.MathUtils.lerp(fields[index],fields[(240-d)*481+240+31*side],blend));
  }
  const terrain=new T.PlaneGeometry(480,480,480,480).rotateX(-Math.PI/2);
  const p=terrain.getAttribute('position'),colors=new Float32Array(p.count*3);
  const h=(x:number,z:number)=>fields[clamp(z,0,480)*481+clamp(x,0,480)]*.01;
  for(let i=0;i<p.count;i++){
    const x=i%481,z=Math.floor(i/481),y=h(x,480-z);
    p.setY(i,y);
    // Horizon occlusion across four axes, at two radii.
    const row=480-z;
    let cavity=0;
    for(const r of [2,8]){
      const rise=h(x+r,row)+h(x-r,row)+h(x,row+r)+h(x,row-r)-4*y;
      cavity+=Math.max(0,rise/r);
    }
    const slope=Math.min(1,Math.hypot(h(x+1,row)-h(x-1,row),h(x,row+1)-h(x,row-1))*.42);
    const ao=clamp(1-.115*cavity,.46,1)*(.87+.13*Math.sin(y*.73+x*.11));
    colors.set([ao*(1+.53*slope),ao*(1-.07*slope),ao*(1+1.5*slope)],3*i);
  }
  terrain.setAttribute('color',new T.BufferAttribute(colors,3));terrain.computeVertexNormals();
  group.add(new T.Mesh(terrain,new T.MeshStandardMaterial({name:'Watershed',color:new T.Color(.134,.196,.069)})));
  const heightAt=(x:number,z:number)=>{
    const u=clamp(x+240,0,479.999),v=clamp(240-z,0,479.999),i=Math.floor(u),j=Math.floor(v);
    const mix=T.MathUtils.lerp;
    const y=mix(mix(h(i,j),h(i+1,j),u-i),mix(h(i,j+1),h(i+1,j+1),u-i),v-j);
    if(Math.abs(x)<=25)for(const d of decks)if(Math.abs(z-d)<5)return .176*(216-d)+(d===-154?28+17*(3/49)**2*(3-6/49):0)+.21+2.8*(1-(x/25)**2);
    if(Math.abs(x-69)<7 && z>=-4&&z<=12)return .176*(216-z)+.26;
    if(z< -81&&z> -124&&Math.abs(x+121)<9){
      const i=main.findIndex(([px,pz])=>px< -114 && pz<=z && pz< -80);
      if(i>0){
        const [a,b]=main[i-1],[c,d]=main[i];
        if(Math.abs(x-mix(a,c,(z-b)/(d-b)))<4.7)return y+.18+.44*clamp(Math.min(-z-81,124+z)/1.4,0,1);
      }
    }
    return y+.18;
  };
  const blocks:Block[]=[], bins=new Map<number,Block[]>();
  const key=(x:number,z:number)=>Math.floor(x/12)+64*Math.floor(z/12);
  function block(x:number,z:number,hw:number,hd=hw){
    const b={x,z,hw,hd,a:0};blocks.push(b);
    for(let u=Math.floor((x-hw-4)/12);u<=Math.floor((x+hw+4)/12);u++)
      for(let v=Math.floor((z-hd-4)/12);v<=Math.floor((z+hd+4)/12);v++){
        const k=u+64*v;if(!bins.has(k))bins.set(k,[]);bins.get(k)!.push(b);
      }
  }
  for(const [x,z,r] of [[-167,83,9],[178,15,9],[133,26,7],[170,-12,7],[-141,-126,10],[122,-220,12],[-48,-121,6]])block(x,z,r*.82);
  for(const [x,z] of [[-83,160],[37,35],[-97,-72],[92,-181]])block(x,z,1.15);
  for(const d of decks)for(const sign of [-1,1])block(0,d+sign*4.4,25,.16);
  for(const [x,y,z] of level.lights)if(y-heightAt(x,z)<3)block(x,z,.49);
  const checkpoints=level.gates.map(([x,z,a],index)=>{
    for(const sign of [-1,1])block(x+sign*5*Math.cos(a),z-sign*5*Math.sin(a),.72);
    return {x,z,index,r:4.35,angle:Math.PI/2-a};
  });
  // Keep the ravine closed except at bridge decks.
  for(let z=-232;z<=232;z+=2)if(decks.every(d=>Math.abs(d-z)>6))block(6*Math.sin((-z-62)*.041),z,12,1.04);
  block(-110,-100,4.55,12);
  function resolve(o:{x:number;z:number},radius:number,probe=false){
    const edge=232-radius;
    let hit=Math.abs(o.x)>edge||Math.abs(o.z)>edge;
    o.x=clamp(o.x,-edge,edge);o.z=clamp(o.z,-edge,edge);
    const near=bins.get(key(o.x,o.z));if(!near)return hit;
    for(const b of near){
      const dx=o.x-b.x,dz=o.z-b.z,ax=b.hw+radius-Math.abs(dx),az=b.hd+radius-Math.abs(dz);
      if(ax<=0||az<=0)continue;
      if(probe)return true;
      if(ax<az)o.x+=Math.sign(dx||1)*ax;else o.z+=Math.sign(dz||1)*az;
      hit=true;
    }
    return hit;
  }
  const foliage:{mesh:T.InstancedMesh;points:number[][];range:number;split:number;far:boolean}[]=[];
  const ropes:T.Object3D[]=[],prototypes:T.Object3D[]=[];
  group.traverse(o=>{
    if(o.userData.prototype)prototypes.push(o);
    if(o.userData.cord)ropes.push(o);
    if(isMesh(o)){
      if(o.name.includes('headwaters')){
        const pos=o.geometry.getAttribute('position');
        for(let i=0;i<pos.count;i++){
          const t=clamp((Math.abs(pos.getZ(i)-185)-7)/5,0,1);
          pos.setY(i,T.MathUtils.lerp(.34,pos.getY(i),t));
        }
        o.geometry.computeVertexNormals();
      }
      shade(o);
    }
  });
  for(const proto of prototypes){
    const name=proto.userData.prototype, pts=level.instances[name];
    const fern=name==='Sword fern',rock=name.startsWith('Schist');
    if(!fern)for(const [x,,z,,scale] of pts)block(x,z,(rock?1.78:.46)*scale);
    proto.removeFromParent();
    proto.traverse(o=>{
      if(!isMesh(o))return;
      const split=rock||fern?0:name.startsWith('Phyll')?30:48;
      for(const far of (split?[false,true]:[false])){
      const geo=far?distantGeometry(o.geometry,name.startsWith('Phyll')?.18:.68):o.geometry;
      if(far&&!geo.index?.count)continue;
      const mesh=new T.InstancedMesh(geo,o.material,pts.length);
      if(far)shade(mesh);
      mesh.name=name;mesh.count=0;mesh.castShadow=!fern&&!far;mesh.receiveShadow=true;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;group.add(mesh);
      foliage.push({mesh,points:pts,range:fern?28:rock?95:name.startsWith('Phyll')?73:125,split,far});
      }
    });
  }
  const pool=new Reflector(new T.PlaneGeometry(12,14),{textureWidth:384,textureHeight:256,color:0x638b88,clipBias:.003,multisample:0});
  pool.rotation.x=-Math.PI/2;pool.position.set(3.8,.36,185);pool.visible=false;group.add(pool);
  const tmp=new T.Object3D();
  let lastX=Infinity,lastZ=Infinity,lastQuality=false;
  const updateVisibility:Campus['updateVisibility']=(x,z,_range,reflections=true)=>{
    pool.visible=enhanced&&reflections&&Math.hypot(x-4,z-185)<55;
    if(Math.hypot(x-lastX,z-lastZ)<6&&lastQuality===reflections)return;
    lastX=x;lastZ=z;lastQuality=reflections;
    for(const {mesh,points,range,split,far} of foliage){
      const r=range*(reflections?1:.63);let count=0;
      for(const [u,y,v,angle,scale] of points){
        const d=(u-x)**2+(v-z)**2;if(d>=r*r || (split>0 && far!==(d>split*split)))continue;
        tmp.position.set(u,y,v);tmp.rotation.y=angle;tmp.scale.setScalar(scale*clamp((r-Math.sqrt(d))/10,0,1));
        tmp.updateMatrix();mesh.setMatrixAt(count++,tmp.matrix);
      }
      mesh.count=count;mesh.instanceMatrix.needsUpdate=true;
    }
  };
  const spawns=[14,51,88,128,158,202].map(i=>{
    const [x,z]=main[i], [u,v]=main[i+1];return {x,z,angle:i===14?Math.PI:Math.atan2(v-z,u-x)};
  });
  const campus:Campus={roads,blocks,boundary:[[-232,-232],[232,-232],[232,232],[-232,232]],greens:[],
    nav:buildNav(roads,checkpoints.map(c=>[c.x,c.z])),spawns,checkpoints:[],push:resolve,
    blocked:(x,z,m)=>resolve({x,z},m,true),heightAt,updateVisibility,exportModel:()=>group,setGrass:()=>{}};
  scene.add(group);
  return {group,def,landmarks:[],icePatches:[],smoke:[],steam:[],checkpoints,campus,
    animate(dt){clock.value=(clock.value+dt)%4;for(const rope of ropes)rope.rotation.x=.025*Math.sin(clock.value*Math.PI);}};
}
