import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { classifyHand, gestureErrorMessage } from '../src/gestures.js';

function hand(open) {
  const points=Array.from({length:21},()=>({x:.5,y:.55,z:0}));
  points[0]={x:.5,y:.9,z:0};
  for(const tip of [8,12,16,20]){
    points[tip-2]={x:.5+(tip-12)*.02,y:.5,z:0};
    points[tip]={x:points[tip-2].x,y:open?.15:.7,z:0};
  }
  return points;
}

test('object landmarks classify open and closed hands at varying scales and rotations',()=>{
  for(const open of [true,false])for(const angle of [0,Math.PI/2,Math.PI])for(const scale of [.4,1,2]){
    const points=hand(open).map(p=>({x:scale*(p.x*Math.cos(angle)-p.y*Math.sin(angle)),y:scale*(p.x*Math.sin(angle)+p.y*Math.cos(angle)),z:p.z*scale}));
    assert.equal(classifyHand(points),open?'open':'closed');
  }
});

test('camera errors distinguish missing device, denied permission and occupied device',()=>{
  assert.match(gestureErrorMessage({name:'NotFoundError'},'camera'),/未找到可用摄像头/);
  assert.match(gestureErrorMessage({name:'NotAllowedError'},'camera'),/权限未允许/);
  assert.match(gestureErrorMessage({name:'NotReadableError'},'camera'),/占用/);
});

async function harness({cameraError,delayedCamera=false,gpuError=false,inferenceError=false}={}) {
  let stopped=0,closed=0,detections=0,resolveCamera;
  const calls=[],frames=new Map(),events={};
  const button={},status={},track={stop(){stopped++;}},stream={getTracks:()=>[track]};
  const video={readyState:0,videoWidth:0,videoHeight:0,currentTime:0,style:{},setAttribute(){},async play(){},pause(){},remove(){}};
  const media=delayedCamera?new Promise(resolve=>resolveCamera=resolve):Promise.resolve(stream);
  const context=vm.createContext({
    console:{error(){}},isSecureContext:true,
    navigator:{mediaDevices:{getUserMedia:()=>cameraError?Promise.reject(cameraError):media}},
    document:{hidden:false,body:{append(){}},createElement:()=>video},
    requestAnimationFrame:fn=>{const id=frames.size+1;frames.set(id,fn);return id;},
    cancelAnimationFrame:id=>frames.delete(id),addEventListener:(event,fn)=>events[event]=fn,
  });
  const sdk=new vm.SyntheticModule(['FilesetResolver','HandLandmarker'],function(){
    this.setExport('FilesetResolver',{forVisionTasks:async base=>{assert.equal(base,'/christmas-gift/assets/mediapipe');return {};}});
    this.setExport('HandLandmarker',{createFromOptions:async(files,options)=>{
      calls.push(options.baseOptions.delegate);
      if(gpuError&&options.baseOptions.delegate==='GPU')throw new Error('GPU unavailable');
      return {close(){closed++;},detectForVideo(){detections++;if(inferenceError)throw new Error('inference failed');return {landmarks:[hand(true)]};}};
    }});
  },{context});
  await sdk.link(()=>{});await sdk.evaluate();
  const source=await readFile(new URL('../src/gestures.js',import.meta.url),'utf8');
  const module=new vm.SourceTextModule(source,{context,importModuleDynamically:()=>sdk});
  await module.link(()=>{});await module.evaluate();
  const received=[];
  const stop=module.namespace.setupGestures({button,status,baseUrl:'/christmas-gift/',onHand:(...args)=>received.push(args)});
  return {button,status,video,events,received,calls,stop,
    resolveCamera:()=>resolveCamera(stream),
    stats:()=>({stopped,closed,detections,frames:frames.size}),
    tick(now){const entry=frames.entries().next().value;assert.ok(entry);frames.delete(entry[0]);entry[1](now);},
  };
}

test('missing camera displays actionable error and allows retry',async()=>{
  const h=await harness({cameraError:{name:'NotFoundError'}});
  await h.button.onclick();assert.match(h.status.textContent,/未找到可用摄像头/);
  assert.equal(h.button.textContent,'重新开启手势识别');
  await h.button.onclick();assert.match(h.status.textContent,/未找到可用摄像头/);
});

test('inference waits for decoded frames and confirms three consecutive gestures',async()=>{
  const h=await harness({gpuError:true});await h.button.onclick();
  assert.deepEqual(h.calls,['GPU','CPU']);
  h.tick(100);assert.equal(h.stats().detections,0);
  Object.assign(h.video,{readyState:2,videoWidth:640,videoHeight:480});
  for(let i=1;i<=3;i++){h.video.currentTime=i/10;h.tick(i*100+100);}
  assert.equal(h.received.at(-1)[1],'open');
  assert.equal(h.status.textContent,'张开手掌');
  h.stop();assert.equal(h.stats().stopped,1);assert.equal(h.stats().closed,1);assert.equal(h.stats().frames,0);
});

test('cancel while permission is pending stops the eventual stream without loading a model',async()=>{
  const h=await harness({delayedCamera:true});const opening=h.button.onclick();
  await h.button.onclick();h.resolveCamera();await opening;
  assert.equal(h.stats().stopped,1);assert.equal(h.calls.length,0);assert.equal(h.stats().frames,0);
});

test('runtime inference failure releases camera and model instead of dying silently',async()=>{
  const h=await harness({inferenceError:true});await h.button.onclick();
  Object.assign(h.video,{readyState:2,videoWidth:640,videoHeight:480,currentTime:1});h.tick(100);
  assert.match(h.status.textContent,/手势推理失败/);assert.equal(h.stats().stopped,1);assert.equal(h.stats().closed,1);
});

test('page exit releases the camera and cancels the inference loop',async()=>{
  const h=await harness();await h.button.onclick();h.events.pagehide();
  assert.equal(h.stats().stopped,1);assert.equal(h.stats().closed,1);assert.equal(h.stats().frames,0);
});
