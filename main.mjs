import * as T from 'three';
import {createOcean} from './ocean.mjs';
import {WhaleSound} from './whale-sound.mjs';

const $=id=>document.getElementById(id);
const canvas=$('sea'),root=document.body, sound=new WhaleSound();
const appCheck=location.hostname==='localhost' && new URLSearchParams(location.search).has('check');
const sent=new Set();
function check(stage){
  // Optional USB test. Only stage names, never poses, URLs, images or audio.
  if(!appCheck || sent.has(stage))return;
  sent.add(stage);
  fetch('/check?stage='+stage,{cache:'no-store',credentials:'omit'}).catch(()=>{});
}
check('boot');
window.addEventListener('error',()=>check('error'));
function info(title,message){
  $('headline').textContent=title;
  $('message').textContent=message;
  if(!$('info').open)$('info').showModal();
}
$('help').onclick=()=>info('交互指南','电脑或手机\n左右拖动画面改变雨向，轻点水面唤起金色流光。空格暂停，M 静音，F 全屏。\n\nPICO 头显\n在头显浏览器选择「进入 VR」。坐着面向前方，轻轻转头就能拨雨。手部追踪可用时，也可以捏合拇指与食指，再左右移动。\n\n短篇约 90 秒。头显内会循环播放，可用系统的退出沉浸功能返回。');
function unavailable(){
  info('在 PICO 里观看','此页面暂时无法开启沉浸模式。电脑上可以点「开始体验」直接观看。\n\n使用 USB 时，在电脑运行「启动PICO.cmd」，连接已开启 USB 调试的头显，在头显自带浏览器打开 http://localhost:8765/，再点「进入 VR」。\n\n如果已经在头显中，请检查连接、浏览器权限及 WebXR 支持。');
}

async function main(){
  let renderer;
  try{
    renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:false,powerPreference:'high-performance',precision:'highp'});
  }catch{
    check('error');
    info('未能启动三维画面','请在支持 WebGL 2 的浏览器中启用硬件加速，然后重新打开本页。');
    return;
  }
  check('webgl');
  renderer.debug.onShaderError=(gl,p,v,f)=>{
    console.error('GLSL',gl.getProgramInfoLog(p),gl.getShaderInfoLog(v),gl.getShaderInfoLog(f));
    check('error');
  };
  renderer.setClearColor(0x020a15);
  renderer.xr.enabled=true;
  renderer.xr.setReferenceSpaceType('local');
  renderer.xr.setFramebufferScaleFactor(.82);
  renderer.xr.setFoveation(.45);
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(46,1,.065,210);
  const ocean=createOcean(scene);
  const v=new T.Vector3(),q=new T.Quaternion(),fwd=new T.Vector3(),up=new T.Vector3();
  const local=new T.Vector3(),origin=new T.Vector3(),dest=new T.Vector3();
  const center=new T.Vector3(),pointer=new T.Vector2(),hand=new T.Vector3();
  let running=false,paused=false,muted=false,immersive=false,canVR=false,requesting=false;
  let time=0,elapsed=0,previous=0,wind=0,target=0,press=0,keep=0;
  let drag=false,traceTime=0,ratio=1,portrait=false,focus=0;
  let idleTimer=0,tipTimer=0,firstPose=true,frames=0,tracking=false,freeze=false;
  const sat=x=>Math.max(-1,Math.min(1,x));
  function resize(){
    if(immersive||renderer.xr.isPresenting)return;
    ratio=innerWidth/Math.max(innerHeight,1);
    portrait=ratio<10/11;
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.65,1920/Math.max(innerWidth,innerHeight)));
    renderer.setSize(innerWidth,innerHeight,false);
    cam.aspect=ratio;
    cam.fov=T.MathUtils.radToDeg(2*Math.atan(Math.max(.419,(portrait?.51:.68)/ratio)));
    cam.updateProjectionMatrix();
    focus=canvas.height*.5*cam.projectionMatrix.elements[5];
  }
  resize();
  window.addEventListener('resize',resize);
  function ui(){
    root.classList.toggle('started',running);
    $('pause').classList.toggle('playing',!paused);
    $('pause').setAttribute('aria-label',paused?'继续播放':'暂停');
    $('xrMini').hidden=!canVR;
    $('mute').dataset.muted=String(muted);
    $('mute').setAttribute('aria-label',muted?'打开声音':'静音');
    $('mute').title=(muted?'打开声音':'静音')+' (M)';
    const t=Math.floor(time);
    $('time').textContent=Math.floor(t/60)+':'+String(t%60).padStart(2,'0')+' / 1:30';
    $('seek').value=String(time);
    $('seek').style.setProperty('--progress',time/90*100+'%');
  }
  function wake(){
    clearTimeout(idleTimer);root.classList.remove('idle');
    if(running&&!paused)idleTimer=setTimeout(()=>root.classList.add('idle'),3000);
  }
  function audioFailure(e){console.warn('音频没有启动',e);muted=true;ui()}
  function start(restart=true){
    if(restart){time=0;elapsed=0;press=wind=target=0;traceTime=0}
    running=true;paused=false;previous=0;freeze=false;drag=false;
    sound.start().catch(audioFailure);sound.setMuted(muted);
    ui();wake();
    clearTimeout(tipTimer);
    if(!immersive){
      $('tip').classList.add('show');
      tipTimer=setTimeout(()=>$('tip').classList.remove('show'),5200);
    }
  }
  function home(){
    running=paused=drag=false;
    wind=target=press=traceTime=0;time=0;sound.pause();
    $('tip').classList.remove('show');ui();wake();
  }
  function toggle(){
    if(!running)return start();
    if(paused&&time>=89.995)return start();
    paused=!paused;
    if(paused)sound.pause();else sound.resume().catch(audioFailure);
    previous=0;ui();wake();
  }
  $('start').onclick=()=>start();
  $('replay').onclick=()=>start();
  $('home').onclick=home;
  $('pause').onclick=toggle;
  $('seek').oninput=e=>{
    time=elapsed=Number(e.target.value);
    press=traceTime=0;previous=0;
    $('tip').classList.remove('show');ui();wake();
  };
  $('mute').onclick=()=>{
    muted=!muted;sound.setMuted(muted);
    if(!muted&&running&&!paused)sound.start().catch(audioFailure);
    ui();wake();
  };
  $('full').onclick=async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
    catch{info('全屏不可用','可以使用浏览器的全屏功能，或者在 PICO 浏览器中进入 VR。')}
  };
  if(!document.fullscreenEnabled)$('full').hidden=true;
  document.addEventListener('keydown',e=>{
    if($('info').open||immersive||e.repeat)return;
    if(e.code==='Space'){e.preventDefault();toggle()}
    if(e.code==='KeyF')$('full').click();
    if(e.code==='KeyM')$('mute').click();
    if(e.key==='Escape'&&!document.fullscreenElement&&running)home();
    if(e.code==='ArrowLeft'||e.code==='ArrowRight'){
      if(e.target===$('seek'))return;
      target=e.code==='ArrowLeft'?-1:1;keep=1.3;press=1;
    }
  });
  window.addEventListener('pointermove',wake);
  const track=e=>{
    pointer.set(sat(2*e.clientX/innerWidth-1),sat(1-2*e.clientY/innerHeight));
    if(drag){
      target=sat(pointer.x*1.6);keep=.85;traceTime=.8;
      if(running)$('tip').classList.remove('show');
    }
  };
  canvas.onpointermove=track;
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId);drag=true;
    track(e);press=1;wake();
  };
  canvas.onlostpointercapture=()=>{drag=false};
  canvas.onpointercancel=canvas.onpointerup=()=>{drag=false};
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();check('error');if(running&&!paused)toggle()});
  canvas.addEventListener('webglcontextrestored',()=>location.reload());
  document.addEventListener('visibilitychange',()=>{
    if(immersive||requesting)return;
    freeze=document.hidden;previous=0;
    if(running&&!paused){if(freeze)sound.pause();else sound.resume().catch(audioFailure)}
  });
  async function enterXR(){
    if(requesting||immersive)return;
    if(!navigator.xr || !window.isSecureContext)return unavailable();
    requesting=true;
    let session;
    try{
      const pending=navigator.xr.requestSession('immersive-vr',{optionalFeatures:['hand-tracking']});
      sound.start().catch(audioFailure);
      session=await pending;
      session.addEventListener('selectstart',()=>{press=1;keep=1;check('select')});
      session.addEventListener('visibilitychange',()=>{
        freeze=session.visibilityState==='hidden';previous=0;
        if(freeze)sound.pause();else if(!paused)sound.resume().catch(audioFailure);
      });
      firstPose=true;frames=0;tracking=false;
      await renderer.xr.setSession(session);
      immersive=true;ocean.setXR(true);start(!running||time>=89.9);check('immersive');
    }catch(e){
      console.warn('WebXR',e);check('failed');
      if(session)await session.end().catch(()=>{});
      if(!running||paused)sound.pause();
      if(e.name==='NotSupportedError'||!canVR)unavailable();
      else info('未进入 VR','请允许浏览器访问沉浸式内容，回到此页面再点一次「进入 VR」。\n\n'+e.message);
    }finally{requesting=false}
  }
  renderer.xr.addEventListener('sessionend',()=>{
    check('ended');
    immersive=freeze=false;previous=0;tracking=false;
    ocean.recenter(center,0);ocean.setXR(false);
    cam.position.set(0,0,0);cam.quaternion.identity();cam.near=.065;cam.far=210;
    resize();home();
  });
  $('xr').onclick=$('xrMini').onclick=enterXR;
  navigator.xr?.isSessionSupported('immersive-vr').then(ok=>{
    canVR=ok;ui();check(ok?'ready':'unsupported');
    if(ok){
      $('xr').classList.replace('ghost','filled');
      $('start').classList.replace('filled','ghost');
      $('start').lastChild.textContent='平面预览';
      $('choices').prepend($('xr'));
    }
  }).catch(()=>check('unsupported'));
  if(!navigator.xr)check('unsupported');
  // Yaw relative to the seated viewer's starting orientation. Never animate the headset.
  function updateXR(frame){
    const ref=renderer.xr.getReferenceSpace();
    const pose=frame.getViewerPose(ref);
    if(!pose)return false;
    const p=pose.transform.position;
    origin.set(p.x,p.y,p.z);q.copy(pose.transform.orientation);
    fwd.set(0,0,-1).applyQuaternion(q);up.set(0,1,0).applyQuaternion(q);
    if(firstPose){
      ocean.recenter(origin,Math.atan2(-fwd.x,-fwd.z));firstPose=false;
    }
    fwd.applyQuaternion(ocean.inverse);up.applyQuaternion(ocean.inverse);
    local.copy(origin).applyMatrix4(ocean.backToLocal);
    target=sat(fwd.x*2.65);
    let pinching=false;
    for(const source of frame.session.inputSources){
      if(source.hand&&frame.getJointPose){
        const a=frame.getJointPose(source.hand.get('index-finger-tip'),ref);
        const b=frame.getJointPose(source.hand.get('thumb-tip'),ref);
        if(a&&b){
          check('hands');
          hand.copy(a.transform.position);
          if(hand.distanceTo(v.copy(b.transform.position))<(tracking?.047:.032)){
            dest.copy(hand);target=sat(hand.sub(origin).applyQuaternion(ocean.inverse).x*3.);
            pinching=true;break;
          }
        }
      }else if(source.gamepad?.buttons[0]?.pressed&&source.targetRaySpace){
        const ray=frame.getPose(source.targetRaySpace,ref);
        if(ray){
          v.set(0,0,-1).applyQuaternion(q.copy(ray.transform.orientation));
          dest.copy(ray.transform.position).addScaledVector(v,2.2);
          target=sat(v.applyQuaternion(ocean.inverse).x*2);
          pinching=true;break;
        }
      }
    }
    if(pinching&&!tracking)press=1;
    tracking=pinching;
    if(pinching)traceTime=.28;
    if(pose.views.length===2&&++frames===6)check('stereo');
    return true;
  }
  let lastUI=-1;
  function animate(now,frame){
    if(freeze||immersive&&!frame)return;
    const dt=previous?Math.max(0,Math.min((now-previous)/1000,.25)):0;
    previous=now;
    if(!paused){
      elapsed+=dt;
      if(running){
        time+=dt;
        if(time>=90){
          if(immersive)time%=90;
          else {time=90;paused=true;sound.pause();wake();ui()}
        }
      }
    }
    if(immersive){
      if(!updateXR(frame))return;
    }else{
      if(!drag&&(keep-=dt)<0)target=.085*Math.sin(elapsed*.59);
      const near=T.MathUtils.smoothstep(time,36,63)*(1-T.MathUtils.smoothstep(time,71,87));
      const pitch=running?.19+.037*near:(portrait?-.064:.136);
      cam.rotation.set(pitch+pointer.y*.016,-pointer.x*.038,0,'YXZ');
      cam.position.set(pointer.x*(running?.54:.27),pointer.y*.21,0);
      cam.updateMatrixWorld();
      if(traceTime>0){
        dest.set(pointer.x,pointer.y,.25).unproject(cam).sub(cam.position).normalize().multiplyScalar(4.2).add(cam.position);
      }
      cam.getWorldDirection(fwd);up.set(0,1,0).applyQuaternion(cam.quaternion);local.copy(cam.position);
    }
    wind=T.MathUtils.damp(wind,target,4.8,dt);
    press*=Math.exp(-1.12*dt);traceTime-=dt;
    const eyeCam=immersive?renderer.xr.getCamera().cameras[0]:null;
    const focal=eyeCam?Math.abs(eyeCam.projectionMatrix.elements[5])*eyeCam.viewport.w*.5:focus;
    const state=ocean.update({time,dt,clock:elapsed,wind,cover:!running,portrait:portrait&&!immersive,
      xr:immersive,focal,pulse:press,trace:traceTime>0?dest:null});
    if(running&&!paused){
      sound.update({time,wind,rain:state.rain,eye:state.eye,listener:local.toArray(),forward:fwd.toArray(),up:up.toArray()});
      if(!immersive&&now-lastUI>100){ui();lastUI=now}
    }
    renderer.render(scene,cam);
  }
  ui();renderer.setAnimationLoop(animate);
}
main().catch(e=>{console.error(e);check('error');info('场景未能启动',e.message)});
