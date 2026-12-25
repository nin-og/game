const fs=require('fs'),esbuild=require('esbuild');
(async()=>{
 const result=await esbuild.build({entryPoints:['src/kiri.ts'],bundle:true,platform:'node',write:false,format:'cjs',external:['three'],define:{'import.meta.env.BASE_URL':'"./public/"'},plugins:[{name:'noise',setup(b){b.onLoad({filter:/materials\.ts$/},()=>({contents:'const hash ='+fs.readFileSync('src/materials.ts','utf8').split('const hash =')[1].split('return t;')[0]+'return t;}',loader:'ts'}))}}]})
 const mod={};new Function('module','require',result.outputFiles[0].text)(mod,require);
 global.fetch=async url=>new Response(fs.readFileSync(url));global.window={devicePixelRatio:1}
 const T=require('three'),scene=new T.Scene(),map=await mod.exports.buildKiri({id:6},scene),c=map.campus
 console.log('Spawns',c.spawns.map(({x,z})=>c.blocked(x,z,1.65)))
 for(let road of c.roads){
 let hits=[],peak=0,total=0
 for(let j=1;j<road.pts.length;j++){
 let [x,z]=road.pts[j-1], [u,v]=road.pts[j], n=Math.ceil(Math.hypot(u-x,v-z)*4);
 for(let t=0;t<n;t++){
 const a=x+(u-x)*t/n,b=z+(v-z)*t/n;total++
 const y=c.heightAt(a,b)
 if(Math.abs(y-c.heightAt(a+(u-x)/n,b+(v-z)/n))>.5)console.log('step',a,b,y);peak=Math.max(peak,Math.abs(y-c.heightAt(a+(u-x)/n,b+(v-z)/n)))
 if(c.blocked(a,b,1.65))hits.push([a,b,c.blocks.filter(k=>Math.abs(k.x-a)<k.hw+1.65&&Math.abs(k.z-b)<k.hd+1.65)])
 }}
 console.log(road.name,total,hits.length,'peak step',peak,JSON.stringify(hits.slice(0,2)))
 }
 for(let g of map.checkpoints){
 c.updateVisibility(g.x,g.z);let tris=0,draws=0
 map.group.traverseVisible(o=>{if(o.isMesh){draws++;tris+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*(o.count??1)}})
 console.log('CP',g.index,draws,tris,map.group.children.filter(o=>o.isInstancedMesh).map(o=>o.count),map.group.children.find(o=>o.name==='Maple')?.userData)
 }
})().catch(e=>{console.error(e);process.exitCode=1})
