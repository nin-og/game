import * as T from 'three';
import { fbm } from './materials';

// Seamless octave noise. The second texture packs cavity, roughness and grain.
function grainMaps() {
  const n=256, heights=new Float32Array(n*n);
  const normals=new Uint8Array(n*n*4), orm=new Uint8Array(n*n*4);
  for(let i=0;i<heights.length;i++) heights[i]=fbm(i%n/n,Math.floor(i/n)/n,8,5,127);
  for(let i=0;i<heights.length;i++){
    const h=heights[i], x=i%n;
    const dx=4*(heights[i-x+(x+255)%n]-heights[i-x+(x+1)%n]);
    const dy=4*(heights[(i-n+65536)%65536]-heights[(i+n)%65536]);
    const a=127/Math.hypot(dx,dy,1);
    normals.set([128+a*dx,128+a*dy,128+a,255],i*4);
    orm.set([166+h*88,103+150*h,64+190*h,255],i*4);
  }
  return [normals,orm].map(data=>{
    const t=new T.DataTexture(data,n,n); t.wrapS=t.wrapT=T.RepeatWrapping;
    t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;
    t.anisotropy=4;t.needsUpdate=true;return t;
  });
}

export function valleySurfaces(enhanced:boolean){
  const [normal,orm]=grainMaps(), clock={value:0};
  const cache=new Map<string,T.MeshStandardMaterial>();
  function shade(mesh:T.Mesh){
    const old=mesh.material as T.MeshStandardMaterial, name=old.name;
    const ground=name==='Watershed',water=name==='River', wood=/Sugi|Bark|Culm/.test(name);
    const plant=/Bamboo|Culm|Momiji|Cryptomeria|Velvet/.test(name);
    const road=/ascent|bypass/.test(name);
    const m=cache.get(name)??new T.MeshStandardMaterial({name,color:old.color,side:T.DoubleSide,roughness:.86});
    mesh.material=m;mesh.receiveShadow=true;mesh.castShadow=!ground&&!water&&!road;
    if(!enhanced)return;
    const geo=mesh.geometry,p=geo.getAttribute('position'),n=geo.getAttribute('normal');
    if(!geo.getAttribute('uv') || ground){
      const uv=new Float32Array(p.count*2);
      for(let i=0;i<p.count;i++){
        const top=ground||water||Math.abs(n.getY(i))>.65;
        uv[2*i]=(!top&&Math.abs(n.getX(i))>.65?p.getZ(i):p.getX(i))*(wood?.18:.235);
        uv[2*i+1]=(top?p.getZ(i):p.getY(i))*(wood?1.24:water?.08:.235);
      }
      geo.setAttribute('uv',new T.BufferAttribute(uv,2));
    }
    if(cache.has(name))return;
    cache.set(name,m);
    m.normalMap=normal;m.aoMap=m.roughnessMap=orm;m.normalScale.setScalar(water?.55:plant?.14:wood?.31:.68);
    m.roughness=water?.21:/basalt|Indigo/.test(name)?.62:1;
    if(ground)m.vertexColors=true;
    if(/Washi/.test(name)){m.emissive.setRGB(2.8,1.01,.21);m.color.multiplyScalar(.46);}
    if(/brass/.test(name)){m.metalness=.75;m.roughness=.37;}
    if(road)m.color.setRGB(.36,.208,.103);
    if(water)m.color.setRGB(.026,.19,.185);
    m.customProgramCacheKey=()=>[plant,water].join('-');
    m.onBeforeCompile=s=>{
      s.uniforms.valleyTime=clock;
      s.vertexShader='uniform float valleyTime;\n'+s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          ${plant?'transformed.x += min(0.32,0.002*position.y*position.y)*sin(1.5707963*valleyTime+instanceMatrix[3].x);':''}
        #endif
      `).replace('#include <uv_vertex>',`
        #include <uv_vertex>
        ${water?'vNormalMapUv.y -= valleyTime*.25; vRoughnessMapUv.y -= valleyTime*.25;':''}
      `);
      s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        float grain = texture2D(roughnessMap,vRoughnessMapUv).b;
        diffuseColor.rgb *= .56 + .84*grain;
        ${water?'diffuseColor.rgb+=vec3(.36,.54,.48)*smoothstep(.70,.86,grain);':''}
      `).replace('#include <opaque_fragment>',`
        float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
        outgoingLight+=vec3(.93,.72,.44)*rim*${water?'0.31':plant?'0.084':'0.036'};
        #if NUM_DIR_LIGHTS > 0
          ${plant?`float back=max(0.,dot(-normal,directionalLights[0].direction));
          float forward=pow(max(0.,dot(-normalize(vViewPosition),directionalLights[0].direction)),4.);
          outgoingLight+=diffuseColor.rgb*directionalLights[0].color*(.16+.48*forward)*back;`:''}
        #endif
        // Integrate a height-limited mist layer along the eye ray through the gorge.
        #ifdef USE_FOG
          vec3 endPoint = cameraPosition - (vec4(vViewPosition,0.) * viewMatrix).xyz;
          float opticalDepth=0.;
          for(int k=0;k<6;k++){
            vec3 q=mix(cameraPosition,endPoint,(float(k)+.5)/6.);
            float across=abs(q.x-6.*sin((-q.z-62.)*.041));
            float bed=.14*(216.-q.z)-4.+23.*smoothstep(100.,105.,-q.z);
            opticalDepth+=(1.-smoothstep(3.,32.,across))*(1.-smoothstep(2.,20.,q.y-bed));
          }
          outgoingLight=mix(outgoingLight,fogColor,1.-exp(-.0022*length(vViewPosition)*opticalDepth));
        #endif
        #include <opaque_fragment>
      `);
    };
  }
  return {shade,clock};
}
