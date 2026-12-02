// MediaPipe returns landmark objects with x/y/z properties, not coordinate arrays.
export function classifyHand(hand) {
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
  const extended=[8,12,16,20].filter(tip=>distance(hand[tip],hand[0])>distance(hand[tip-2],hand[0])*1.15).length;
  return extended>=3?'open':extended<=1?'closed':null;
}

export function gestureErrorMessage(error,stage) {
  if(error.name==='NotAllowedError'||error.name==='SecurityError')return '摄像头权限未允许。请在浏览器网站设置中允许摄像头，并检查系统摄像头权限。';
  if(error.name==='NotFoundError'||error.name==='OverconstrainedError')return '未找到可用摄像头。请连接或启用摄像头；手机请用 Safari 或 Chrome 打开。';
  if(error.name==='NotReadableError'||error.name==='AbortError')return '摄像头无法读取，可能被其他程序占用。关闭占用程序后重试。';
  if(stage==='model')return '手势模型加载失败，请检查网络后重试。';
  if(stage==='video')return '摄像头未输出视频，请检查设备后重试。';
  return '手势推理失败，请停止后重新开启，或换用 Safari / Chrome。';
}

export function setupGestures({button,status,baseUrl,onHand}) {
  let stream=null,detector=null,video=null,frame=0,session=0,active=false;
  function release() {
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach(track=>track.stop());
    stream=null;
    if(video){video.pause();video.srcObject=null;video.remove();video=null;}
    detector?.close();detector=null;
  }
  function stop() {
    session++;active=false;release();
    status.textContent='摄像头未开启';button.textContent='开启手势识别';
  }
  function fail(error,stage) {
    console.error('Hand gesture failed:',stage,error);
    stop();status.textContent=gestureErrorMessage(error,stage);button.textContent='重新开启手势识别';
  }
  button.onclick=async()=>{
    if(active){stop();return;}
    if(!globalThis.isSecureContext||!navigator.mediaDevices?.getUserMedia){
      status.textContent='当前浏览器不支持摄像头。请复制链接到 Safari 或 Chrome 中用 HTTPS 打开。';return;
    }
    const token=++session;active=true;
    let stage='camera';
    button.textContent='取消开启';status.textContent='等待摄像头授权…';
    try {
      const media=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:640},height:{ideal:480}}});
      if(token!==session){media.getTracks().forEach(track=>track.stop());return;}
      stream=media;stage='model';status.textContent='正在加载本地手势模型，首次需要片刻…';
      const {FilesetResolver,HandLandmarker}=await import('@mediapipe/tasks-vision');
      if(token!==session)return;
      const base=baseUrl.replace(/\/$/,'');
      const files=await FilesetResolver.forVisionTasks(`${base}/assets/mediapipe`);
      if(token!==session)return;
      const options={baseOptions:{modelAssetPath:`${base}/assets/models/hand_landmarker.task`,delegate:'GPU'},runningMode:'VIDEO',numHands:2};
      let model;
      try{model=await HandLandmarker.createFromOptions(files,options);}
      catch(error){if(token!==session)return;options.baseOptions.delegate='CPU';model=await HandLandmarker.createFromOptions(files,options);}
      if(token!==session){model.close();return;}
      detector=model;stage='video';
      video=document.createElement('video');video.muted=true;video.autoplay=true;video.playsInline=true;
      video.setAttribute('aria-hidden','true');
      video.style.cssText='position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;';
      document.body.append(video);video.srcObject=stream;
      await video.play();
      if(token!==session)return;
      button.textContent='停止摄像头';status.textContent='正在识别';
      let lastVideoTime=-1,lastInference=-Infinity,candidate=null,confirmed=null,confirmationFrames=0;
      const read=now=>{
        if(token!==session)return;
        if(!document.hidden&&video.readyState>=2&&video.videoWidth>0&&video.videoHeight>0&&video.currentTime!==lastVideoTime&&now-lastInference>=80){
          lastVideoTime=video.currentTime;lastInference=now;
          try{
            const result=detector.detectForVideo(video,now),hand=result.landmarks?.[0];
            if(!hand){status.textContent='未检测到手掌';candidate=confirmed=null;confirmationFrames=0;onHand(null,null);}
            else{
              const gesture=classifyHand(hand);
              confirmationFrames=gesture===candidate?confirmationFrames+1:1;candidate=gesture;
              if(confirmationFrames>=3)confirmed=gesture;
              status.textContent=confirmed==='open'?'张开手掌':confirmed==='closed'?'握拳':'已检测到手掌';
              onHand(hand,confirmed);
            }
          }catch(error){fail(error,'inference');return;}
        }
        frame=requestAnimationFrame(read);
      };
      frame=requestAnimationFrame(read);
    }catch(error){if(token===session)fail(error,stage);}
  };
  addEventListener('pagehide',stop);
  return stop;
}
