import * as T from 'three';
import {createWhale} from './whale-shape.mjs';

const common = `
uniform float clock, rain, wind, openEye, reveal, focal, pulse;
uniform vec3 lightPos;
const float seaLevel = -1.60;
float hash(vec2 p){
  vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float noise(vec2 p){
  vec2 f=fract(p); p=floor(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(p),hash(p+vec2(1,0)),f.x),
             mix(hash(p+vec2(0,1)),hash(p+vec2(1,1)),f.x),f.y);
}
`;
const viewVertex = `
varying vec3 world;
void main(){
  vec4 p=modelMatrix*vec4(position,1.);
  world=p.xyz;
  gl_Position=projectionMatrix*viewMatrix*p;
}
`;
const sky = `
varying vec3 world;
void main(){
  vec3 d=normalize(world-cameraPosition);
  float h=max(0.,d.y);
  float front=.55-.45*d.z;
  float horizon=exp(-abs(d.y+.006)*11.);
  vec3 col=mix(vec3(.004,.014,.045),vec3(.044,.125,.235),exp(-h*4.));
  vec3 spot=normalize(vec3(.25,.6,-1.));
  float ray=max(0.,dot(d,spot));
  vec2 p=d.xz/max(.12,d.y+.24);
  float fog=noise(p*2.+vec2(clock*.018,0.))*.72+noise(p*5.-clock*.024)*.28;
  float shaft=.45+.35*sin(36.*d.x-9.*d.y+clock*.12+3.*fog)+.2*sin(64.*d.x-18.*d.y+clock*.08);
  col+=vec3(.07,.19,.32)*pow(ray,5.)*(.22+fog*shaft)*(.47+.53*rain);
  col+=vec3(.16,.31,.43)*horizon*(.45+.55*rain)*front;
  col+=vec3(.22,.39,.54)*pow(horizon,5.)*(.26+fog)*front;
  col+= (hash(gl_FragCoord.xy)-.5)/235.;
  gl_FragColor=vec4(col,1.);
}
`;
const water = `
varying vec3 world;
void main(){
  vec3 d=world-cameraPosition;
  float dist=length(d.xz); vec3 v=normalize(d);
  vec2 q=world.xz;
  float t=clock*.78;
  float n=noise(q*vec2(.65,2.25)+vec2(t*.34,t));
  float chop=noise(q*vec2(2.85,13.6)+vec2(t*.31,n*1.6-t));
  float fine=noise(q*vec2(6.,34.)+vec2(n*1.2,t*1.4));
  float wave=(n*.4+chop*.36+fine*.24);
  float light=exp(-abs(v.y)*7.);
  vec3 col=mix(vec3(.005,.018,.043),vec3(.05,.149,.24),light);
  float shimmer=pow(wave,4.)*4.2 + smoothstep(.68,.85,wave)*.7;
  float cone=pow(max(.0,-v.z+.12*v.x),8.);
  col+=vec3(.03,.22,.38)*shimmer*(.12+cone)*(.4+rain*.74);
  col+=vec3(.30,.63,.92)*smoothstep(.695,.86,wave)*(.21+rain*.85)*(.22+cone);
  float dx=abs(v.x-normalize(lightPos-cameraPosition).x);
  col+=vec3(.8,.49,.19)*exp(-dx*27.)*shimmer*openEye*max(0.,-v.z)*light;
  col+=vec3(.19,.30,.47)*smoothstep(21.,116.,dist)*(.33+.67*rain);
  gl_FragColor=vec4(col,1.);
}
`;
const movement = `
vec3 swim(vec3 p) {
  float a=smoothstep(0.,8.9,-p.x);
  float swing=clock*.72+.41*p.x;
  p.y+=a*(.80*sin(swing)+.25);
  p.z+=.34*a*cos(swing);
  float fin=smoothstep(1.7,4.15,abs(p.z))*smoothstep(-3.,1.,p.x);
  p.y+=.34*fin*sin(clock*.59+sign(p.z));
  p.x+=.16*fin*cos(clock*.59);
  return p;
}
`;
const whaleVertex = movement + `
attribute float tint;
attribute vec2 rand;
varying vec3 light;
void main(){
  vec3 p=swim(position);
  float f=rand.x;
  float g=rand.y;
  float dissolve=1.-smoothstep(f*.82,.18+f*.82,reveal);
  float flake=fract(clock*(.38+.06*g)+f*38.);
  float trail=smoothstep(.936,1.,g);
  p.y-=flake*flake*trail*4.8;
  p.x+=wind*.82*flake*flake*trail;
  p+=normal*((.014+.01*abs(wind))*sin(clock*2.5+32.*g)+dissolve*dissolve*(g*3.5+.3));
  p.y+=dissolve*(g-.46)*5.;
  vec4 wp=modelMatrix*vec4(p,1.);
  vec3 n=normalize(mat3(modelMatrix)*normal);
  vec3 V=normalize(cameraPosition-wp.xyz);
  float viewDot=dot(n,V);
  float rim=pow(1.-abs(viewDot),2.4);
  float hit=max(0.,dot(n,normalize(vec3(-wind,.83,.38))));
  float stripe=sin(4.3*p.x-1.14*p.y+clock*.9+sin(p.z*2.1+clock*.42));
  float spark=pow(max(0.,sin(31.*g+f*14.+2.8*clock)),10.);
  float k=(.18+hit*.42+rim*1.12+stripe*.07+spark*.38);
  k*=tint*(.39+.73*f)*(.08+.92*smoothstep(-.38,.10,viewDot));
  k*=1.+pow(f,10.)*1.7;
  k*=1.+.45*pulse*(.5+.5*sin(1.6*p.x-clock*4.));
  k*=smoothstep(seaLevel,seaLevel+.42,wp.y);
  k*=mix(1.,(1.-flake)*.81,trail);
  k*=smoothstep(0.,.18,reveal)*(1.-dissolve*.93);
  vec3 color=mix(vec3(.24,.59,.98),vec3(.79,.93,1.),clamp(rim+.3*hit+.25*spark,0.,1.));
  float rad=.026+f*f*.027+.021*spark;
  #ifdef MIRROR
    wp.y=2.*seaLevel-wp.y;
    wp.x+=sin(clock*1.8+wp.y*4.+p.x)*.35+(g-.5)*1.7;
    wp.y+=.8*sin(p.x*24.+clock*2.);
    k*=.105*(.45+.55*sin(wp.y*8.+clock));
    rad*=2.4;
  #endif
  vec4 mv=viewMatrix*wp;
  float size=rad*focal/max(.1,-mv.z);
  gl_PointSize=clamp(size,1.,13.);
  light=color*k*min(1.,size)*smoothstep(.35,1.05,-mv.z);
  gl_Position=projectionMatrix*mv;
}
`;
const pointLight = `
varying vec3 light;
void main(){
  vec2 uv=gl_PointCoord*2.-1.;
  float d=dot(uv,uv);
  float falloff=exp(-3.25*d)*.82+exp(-11.*d)*.42;
  gl_FragColor=vec4(light*falloff,1.);
}
`;
const iris = `
varying vec2 st;
void main(){
  vec2 q=(st-.5)*vec2(.95,1.12);
  float r=length(q);
  float a=atan(q.y,q.x);
  float iris=1.-smoothstep(.068,.076,r);
  float thread=.5+.5*sin(a*39.+2.*sin(a*24.+clock*.22));
  vec3 c=vec3(.96,.52,.16)*(.065/(.023+r*2.4))*max(0.,1.-r*2.);
  c+=vec3(1.,.48,.11)*(.48+thread*.44)*iris;
  c+=vec3(1.,.72,.33)*exp(-180.*abs(r-.066));
  c*=.045+.955*smoothstep(.031,.036,length(q*vec2(1.,1.5)));
  float blink=min(1.,openEye*1.38);
  float lid=abs(q.y)+q.x*q.x*4.;
  c*=mix(1.-iris,1.,1.-smoothstep(.072*blink,.083*blink+.002,lid));
  c+=vec3(1.,1.,.86)*1.8*exp(-142.*length(q-vec2(-.021,.019)))*blink;
  gl_FragColor=vec4(c*openEye,1.);
}
`;
const rainVertex=`
attribute vec4 data;
varying vec3 light;
void main(){
  float h=fract(data.x+clock*(.38+.37*data.y));
  vec3 p=position;
  p.y=seaLevel+19.*(1.-h)-data.z*(.075+.33*data.y*data.y);
  p.x-=wind*(p.y-3.)*.33;
  float r=length(p.xz);
  float a=smoothstep(1.25,4.2,r)*(1.-smoothstep(20.,37.,r));
  float f=pow(data.w,5.);
  a*=smoothstep(seaLevel,seaLevel+.15,p.y)*(.33+.67*data.z)*(.15+f*.74);
  light=vec3(.37,.68,1.)*a*rain*(.86+pulse*.38);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}
`;
const threadLight=`
varying vec3 light;
void main(){gl_FragColor=vec4(light,1.);}
`;
const ringVertex=`
attribute vec4 offset;
varying vec3 light;
void main(){
  float age=fract(offset.z+clock*(.71+offset.w*.59));
  vec3 p=vec3(offset.x,seaLevel+.008,offset.y);
  p.xz+=position.xy*(.015+age*(.12+offset.w*.47));
  float k=(1.-age)*(1.-age)*(.25+offset.w);
  light=vec3(.22,.52,.88)*rain*.58*k;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}
`;
const starsVertex = `
attribute vec2 rand;
varying vec3 light;
void main(){
  vec3 p=position;
  p.x+=.53*sin(clock*.34+rand.y*25.)+wind*.32;
  p.y+=.45*cos(clock*.44+p.x);
  vec4 mv=modelViewMatrix*vec4(p,1.);
  float k=.35+.65*pow(.5+.5*sin(clock*1.49+p.z),2.);
  float s=rand.y*rand.y;
  light=mix(vec3(.18,.47,.69),vec3(.98,.61,.22),step(.969,rand.x))*k*(.47+s)*smoothstep(.45,2.,-mv.z);
  gl_PointSize=clamp((.014+.05*s)*focal/max(.1,-mv.z),.9,8.);
  gl_Position=projectionMatrix*mv;
}
`;
// In the coda the last gesture disperses into a small shoal of lanternfish.
const shoalVertex = `
attribute vec2 fish;
uniform float coda;
uniform vec3 releasePoint;
varying vec3 light;
void main(){
  float id=fish.x;
  float tick=clock*6.+id*117.;
  vec3 p=position;
  p.z+=sin(12.*p.x+tick)*.055*smoothstep(.04,.32,-p.x);
  float u=clamp((coda-id*.13)*1.14,0.,1.);
  float t=u*u*(3.-2.*u);
  float a=id*85.;
  float drift=sin(t*4.+a);
  p*=.52+.6*fract(id*5.2);
  p.y+=.32*sin(3.5*t+a)+sin(tick*.44)*.048;
  vec3 group=vec3(5.*t-1.9+.9*cos(a)+t*2.,.65+2.25*t+.62*drift,-4.-3.*t+.89*sin(a));
  p+=mix(releasePoint,group,smoothstep(0.,.45,u));
  vec4 mv=modelViewMatrix*vec4(p,1.);
  light=mix(vec3(.94,.35,.058),vec3(1.,.83,.35),fish.y)*(.18+.55*fish.y);
  light*=smoothstep(0.,.19,u)*(1.-smoothstep(.67,1.,u));
  gl_PointSize=clamp(.017*focal/max(.15,-mv.z),1.,6.);
  gl_Position=projectionMatrix*mv;
}
`;
const linear=(a,b,t)=>a+(b-a)*t;
const ease=(a,b,t)=>T.MathUtils.smoothstep(t,a,b);
const bell=(a,b,c,d,t)=>ease(a,b,t)*(1-ease(c,d,t));

export function createOcean(scene) {
  const stage=new T.Group();
  scene.add(stage);
  const uniforms={lightPos:{value:new T.Vector3()}};
  for(const name of ['clock','rain','wind','openEye','reveal','focal','pulse']) uniforms[name]={value:0};
  let seed=381;
  function rnd(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
  function shader(vertexShader,fragmentShader,additive=true,options={}){
    return new T.ShaderMaterial({uniforms,vertexShader:common+vertexShader,fragmentShader:common+fragmentShader,
      transparent:additive,blending:additive?T.AdditiveBlending:T.NoBlending,
      depthWrite:false,depthTest:false,...options});
  }
  function place(parent,obj,order){
    obj.frustumCulled=false;
    obj.renderOrder=order;parent.add(obj);return obj;
  }
  function attr(geo,key,arr,size){geo.setAttribute(key,new T.BufferAttribute(arr,size))}
  function sample(count,fn) {
    const list=new Float32Array(count);
    for(let i=0;i<count;i++)list[i]=fn(i);
    return list;
  }
  place(stage,new T.Mesh(new T.SphereGeometry(155,48,32),shader(viewVertex,sky,false,{side:T.BackSide})),-5);
  const surface=place(stage,new T.Mesh(new T.PlaneGeometry(240,240),shader(viewVertex,water,false)),-4);
  surface.rotation.x=-Math.PI/2;surface.position.y=-1.60;

  const body=new T.Group();stage.add(body);
  const total=106000;
  const shape=createWhale(total);
  const whale=new T.BufferGeometry();
  attr(whale,'position',shape.positions,3);
  attr(whale,'normal',shape.normals,3);
  attr(whale,'tint',shape.tint,1);
  attr(whale,'rand',sample(total*2,rnd),2);
  const points=place(body,new T.Points(whale,shader(whaleVertex,pointLight)),4);
  const mirrorGeometry=new T.BufferGeometry();
  for(const [name,attribute] of Object.entries(whale.attributes))mirrorGeometry.setAttribute(name,attribute);
  const mirror=place(body,new T.Points(mirrorGeometry,shader(whaleVertex,pointLight,true,{defines:{MIRROR:1}})),1);
  const eye=place(body,new T.Mesh(new T.PlaneGeometry(1.96,1.96),shader(`
    varying vec2 st;
    void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,iris)),6);
  eye.position.fromArray(shape.eye);eye.position.z+=.05;

  const drops=new T.BufferGeometry();
  const n=25400;
  const pos=new Float32Array(n*6),rands=new Float32Array(n*8);
  for(let j=0;j<n;j++){
    const x=(rnd()-.5)*54,z=(rnd()-.75)*51;
    pos.set([x,0,z,x,0,z],j*6);
    const u=rnd(),v=rnd(),w=rnd();
    rands.set([u,v,0,w,u,v,1,w],j*8);
  }
  attr(drops,'position',pos,3);attr(drops,'data',rands,4);
  place(stage,new T.LineSegments(drops,shader(rainVertex,threadLight)),3);

  const ripples=new T.InstancedBufferGeometry(),segments=28;
  attr(ripples,'position',sample(segments*6,i=>{
    const theta=Math.ceil(Math.floor(i/3)/2)*Math.PI*2/segments;
    return i%3===0?Math.cos(theta):i%3===1?Math.sin(theta):0;
  }),3);
  const coords=sample(4*900,i=>i%4===0?(rnd()-.5)*40:i%4===1?(rnd()-.78)*35:rnd());
  ripples.setAttribute('offset',new T.InstancedBufferAttribute(coords,4));
  place(stage,new T.LineSegments(ripples,shader(ringVertex,threadLight)),2);
  const dust=new T.BufferGeometry();
  attr(dust,'position',sample(16000*3,i=>i%3===1?rnd()*23-1.1:(rnd()-.5)*64),3);
  attr(dust,'rand',sample(32000,rnd),2);
  place(stage,new T.Points(dust,shader(starsVertex,pointLight)),5);
  const golden=new T.BufferGeometry();
  const trailPos=new Float32Array(360*3);
  attr(golden,'position',trailPos,3);
  attr(golden,'fade',sample(360,i=>(1-i/360)**2),1);
  const streak=place(stage,new T.Points(golden,shader(`
    attribute float fade;
    varying vec3 light;
    void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);
      gl_PointSize=clamp((.014+.03*fade+.065*pow(fade,18.))*focal/max(.2,-p.z),1.,17.);
      light=vec3(1.,.60,.2)*(.28+fade)*(.6+pulse);
      gl_Position=projectionMatrix*p;
    }`,pointLight)),7);
  const shoal=new T.BufferGeometry(),fishes=[],scales=[];
  for(let i=0;i<16;i++){
    for(let k=0;k<260;k++){
      const a=rnd()*Math.PI*2,u=rnd()*2-1;
      const radius=Math.sqrt(1-u*u)*(.83+.24*u);
      if(k<203)fishes.push(.23*u,.077*Math.cos(a)*radius,.042*Math.sin(a)*radius);
      else{
        const h=rnd();
        fishes.push(-.191-.12*h+.051*h*(1-Math.abs(u)),u*(h*.086+.011),.008*Math.cos(a));
      }
      scales.push(i/16,rnd());
    }
  }
  attr(shoal,'position',new Float32Array(fishes),3);
  attr(shoal,'fish',new Float32Array(scales),2);
  const releasePoint=new T.Vector3(-1,.32,-3.8);
  uniforms.releasePoint={value:releasePoint};uniforms.coda={value:0};
  const school=place(stage,new T.Points(shoal,shader(shoalVertex,pointLight)),8);
  const turn=new T.Quaternion();
  const vector=new T.Vector3();
  const unitY=new T.Vector3(0,1,0);
  const backToLocal=new T.Matrix4();
  const inverse=new T.Quaternion();
  const tracer=Array.from({length:18},()=>new T.Vector3());
  let tracing=false,traceLife=0;
  function recenter(position,yaw) {
    stage.position.copy(position);stage.quaternion.setFromAxisAngle(unitY,yaw);
    stage.updateMatrixWorld();backToLocal.copy(stage.matrixWorld).invert();
    inverse.copy(stage.quaternion).invert();
  }
  function setXR(xr) {
    whale.setDrawRange(0,xr?78000:total);
    mirrorGeometry.setDrawRange(0,xr?16000:32000);
    drops.setDrawRange(0,xr?34000:2*n);
    ripples.instanceCount=xr?400:900;
    dust.setDrawRange(0,xr?8500:16000);
  }
  setXR(false);
  function update({time:t,dt,clock,wind,cover,portrait,xr,focal,pulse,trace}){
    const s=uniforms;
    const close=bell(34,63,71,87,t);
    const first=bell(.3,8,20,27,t),second=bell(22,33,48,61,t),third=bell(49,60,77,88,t);
    const rain=cover?.78:Math.min(1,.06+.70*first+.94*second+.60*third+.22*Math.abs(wind)+pulse*.2);
    const movement=cover?0:Math.min(1,ease(2,13,t)*(.53+.24*first+.48*second+.52*third+.22*Math.abs(wind)+pulse*.4))*(1-ease(79,88,t));
    const glow=cover?1:Math.min(1,.28*bell(14,17,21,26,t)+.47*bell(30,38,45,53,t)+bell(58,63,73,79,t)+pulse*.48)*movement;
    const sway=Math.sin(clock*.47);
    const drift=cover?0:Math.sin(t*.22)*.035;
    let x=cover?(portrait?0:4.15):linear(-5.4,.4,ease(2,32,t))-4.9*close+19*ease(71,89,t);
    let y=cover?(portrait?6.2:4.8):linear(4.0,.61,close)+.32*Math.sin(t*.22);
    let z=cover?-20.6:-linear(18.8,11.9,ease(6,44,t))+7.78*close-3*ease(75,90,t);
    if(!cover && xr){z+=1.85*(1-close);y+=1.25*(1-close)}
    if(!cover && portrait){z-=9.2*(1-close)}
    if(!cover && !xr && !portrait){z-=2.6*(1-close)}
    body.position.set(x+.19*sway,y+.19*Math.sin(clock*.65),z+.12*Math.cos(clock*.4));
    body.rotation.set(.058*Math.sin(clock*.33),cover?-.13:linear(-.22,-.055,close)+.24*ease(72,85,t),
      (cover?.215:linear(.17,-.035,close))+.024*sway+drift,'YXZ');
    eye.quaternion.copy(turn.copy(body.quaternion).invert());
    s.lightPos.value.copy(eye.position).applyQuaternion(body.quaternion).add(body.position);
    s.clock.value=clock;s.wind.value=wind;s.rain.value=rain;s.reveal.value=cover?1:movement;
    s.focal.value=focal;s.openEye.value=glow;s.pulse.value=pulse;
    points.visible=movement>.006 || cover;eye.visible=glow>.002;
    mirror.visible=points.visible && close<.92;
    if(trace) {
      vector.copy(trace).applyMatrix4(backToLocal);
      if(t<79&&!cover)releasePoint.set(T.MathUtils.clamp(vector.x*1.85,-3,2),T.MathUtils.clamp(vector.y,-.6,2),-3.8);
      if(!tracing)tracer.forEach(v=>v.copy(vector));
      tracer[0].copy(vector);
      tracing=true;traceLife=1;
    } else if(cover){
      const angle=clock*.45;
      tracer[0].set(6.1+1.5*Math.cos(angle),.7+.84*Math.sin(angle),-12.5+.4*Math.sin(angle));
      if(!tracing) tracer.forEach((v,i)=>v.copy(tracer[0]).addScaledVector(unitY,-i*.08));
      tracing=true;traceLife=1;
    } else {traceLife=Math.max(0,traceLife-dt*1.5);if(!traceLife)tracing=false}
    streak.visible=tracing;
    if(cover)releasePoint.set(-1,.32,-3.8);
    school.visible=!cover&&t>79.5;
    uniforms.coda.value=ease(79.5,90,t);
    if(tracing){
      for(let i=1;i<tracer.length;i++)tracer[i].lerp(tracer[i-1],1-Math.exp(-19*dt));
      for(let i=0;i<360;i++){
        const u=i/360,ii=Math.floor(u*16);
        vector.lerpVectors(tracer[ii],tracer[ii+1],u*16-ii);
        const flicker=.052*u*(.6+Math.sin(371*i+clock*.6));
        vector.x+=flicker*Math.cos(i*35.);vector.y+=flicker*Math.sin(i*26.)-(1-traceLife)*.35;
        vector.toArray(trailPos,i*3);
      }
      golden.attributes.position.needsUpdate=true;golden.setDrawRange(0,Math.ceil(360*traceLife));
    }
    return {rain,eye:glow,close};
  }
  return {update,recenter,setXR,inverse,backToLocal};
}
