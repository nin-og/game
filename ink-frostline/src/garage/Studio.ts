import * as THREE from 'three';

export function studio(scene: THREE.Scene) {
  scene.background=new THREE.Color('#091423');
  const floor=new THREE.Mesh(new THREE.CircleGeometry(20,128),
    new THREE.MeshStandardMaterial({color:'#182330',metalness:.16,roughness:.54}));
  floor.rotation.x=-Math.PI/2;
  floor.receiveShadow=true;
  scene.add(floor);
  const atlas=document.createElement('canvas');
  atlas.width=2048;atlas.height=512;
  const g=atlas.getContext('2d')!;
  const gradient=g.createLinearGradient(0,0,0,512);
  gradient.addColorStop(0,'#030812');gradient.addColorStop(.55,'#142438');
  gradient.addColorStop(.84,'#406177');gradient.addColorStop(1,'#081623');
  g.fillStyle=gradient;g.fillRect(0,0,2048,512);
  for(let i=0;i<2048;i+=8){
    g.fillStyle=i%128?'#0002':'#030c1bae';g.fillRect(i,0,i%128?2:5,512);
  }
  for(let i=0;i<2048;i+=256){
    g.shadowColor='#81eaff';g.shadowBlur=32;
    g.fillStyle='#c9faff';g.fillRect(i+12,454,228,4);
    g.fillStyle='#d1eafa';g.fillRect(i+12,180,3,220);
    g.fillRect(i+20,180,1,220);
  }
  const texture=new THREE.CanvasTexture(atlas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.wrapS=THREE.RepeatWrapping;
  texture.repeat.x=2;
  const wall=new THREE.Mesh(new THREE.CylinderGeometry(11,11,8,144,1,true),
    new THREE.MeshBasicMaterial({map:texture,side:THREE.BackSide,toneMapped:false}));
  wall.position.y=4;scene.add(wall);
  const turntable=new THREE.Group();scene.add(turntable);
  const ringMat=new THREE.MeshStandardMaterial({emissiveIntensity:1.4});
  const underglowLight=new THREE.PointLight('#77dfff',2,4);
  underglowLight.position.y=.38;scene.add(underglowLight);
  const deck=new THREE.Mesh(new THREE.CylinderGeometry(3.49,3.68,.25,128),
    new THREE.MeshPhysicalMaterial({color:'#243344',roughness:.31,metalness:.28,clearcoat:.12}));
  deck.position.y=.125;deck.receiveShadow=true;scene.add(deck);
  for(const r of [3.39,3.47,4.4,6.3]){
    const rail=new THREE.Mesh(new THREE.TorusGeometry(r,r===3.39?.014:.008,6,192),
      r===3.39?ringMat:new THREE.MeshBasicMaterial({color:'#7491a5'}));
    rail.rotation.x=Math.PI/2;rail.position.y=r<3.5?.252:.004;scene.add(rail);
  }
  const shade=document.createElement('canvas');shade.width=shade.height=128;
  const ctx=shade.getContext('2d')!,fade=ctx.createRadialGradient(64,64,15,64,64,64);
  fade.addColorStop(0,'#000');fade.addColorStop(.6,'#000b');fade.addColorStop(1,'#0000');
  ctx.fillStyle=fade;ctx.fillRect(0,0,128,128);
  const contact=new THREE.Mesh(new THREE.PlaneGeometry(6.2,3.25),new THREE.MeshBasicMaterial({
    map:new THREE.CanvasTexture(shade),transparent:true,depthWrite:false}));
  contact.rotation.x=-Math.PI/2;contact.position.y=.256;turntable.add(contact);
  return {turntable,ringMat,underglowLight};
}
