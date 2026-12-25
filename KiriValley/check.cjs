const {spawn}=require('child_process'),fs=require('fs'),path=require('path')
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--remote-debugging-port=0','--user-data-dir='+fs.mkdtempSync(require('os').tmpdir()+'/kiri-check-'),'--no-first-run','--no-default-browser-check','--enable-webgl','--enable-unsafe-swiftshader','--window-size=1280,720','about:blank'],{windowsHide:true})
const wait=n=>new Promise(resolve=>setTimeout(resolve,n))
let started=false
chrome.stderr.on('data',async data=>{
 const addr=String(data).match(/listening on ws:\/\/(.*)\/devtools/);if(!addr||started)return;started=true;
 try{
 const list=await (await fetch('http://'+addr[1]+'/json')).json()
 const ws=new WebSocket(list.find(t=>t.type==='page').webSocketDebuggerUrl)
 await new Promise(resolve=>ws.onopen=resolve)
 let id=0,pending={}
 const call=(method,params={})=>new Promise(resolve=>{pending[++id]=resolve;ws.send(JSON.stringify({id,method,params}))})
 ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id)pending[m.id]?.(m.result||m.error);else if(m.method==='Runtime.exceptionThrown'||m.params?.type==='error'||m.params?.entry?.level==='error')console.log(JSON.stringify(m).slice(0,2500))}
 const ev=async expression=>{let a=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(a.exceptionDetails)throw Error(JSON.stringify(a.exceptionDetails));return a.result?.value}
 await call('Runtime.enable');await call('Log.enable');await call('Page.enable')
 await call('Emulation.setDeviceMetricsOverride',{width:1120,height:630,deviceScaleFactor:1,mobile:false})
 const shot=async name=>{const r=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(name+'.png',Buffer.from(r.data,'base64'))}
 const game=process.argv[2]==='game'
 await call('Page.navigate',{url:'http://127.0.0.1:5187/'+(game?'?map=6':'valley-check.html')});await wait(1400);
 for(let i=0;i<60;i++){if(await ev(game?"!!document.querySelector('#btn-play-now')?.onclick":"!!window.start"))break;await wait(400)}
 console.log(await ev("[location.href,document.body.innerText.slice(0,280)]"))
 if(game){
 await wait(2400);await ev("document.querySelector('#btn-play-now').click()");await wait(800);await shot('selection');
 await ev("document.querySelector('#btn-map-next').click();document.querySelector('#btn-mode-next').click();document.querySelector('#btn-launch-race').click()")
 await wait(7500);await shot('gameplay');console.log(await ev('document.body.innerText.slice(0,450)'))
 }else{
 for(let enhanced of [false,true]){
 console.log(await ev('window.start('+enhanced+')'))
 for(let i=0;i<3;i++){
 const src=await ev('window.snap('+i+')')
 fs.writeFileSync((enhanced?'after':'before')+i+'.png',Buffer.from(src.split(',')[1],'base64'))
 }
 }
 }
 await call('Browser.close');process.exit(0)
 }catch(e){console.log(e);chrome.kill();process.exit(1)}
})
chrome.on('exit',code=>{if(!started){console.log('Chrome failed',code);process.exit(1)}})
setTimeout(()=>{chrome.kill();process.exit(2)},155000)
