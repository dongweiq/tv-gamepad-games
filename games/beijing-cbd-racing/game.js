import * as THREE from './lib/three.module.min.js';

// All coordinates remain in CBD_DATA metres (x east, z south).
const DATA = window.CBD_DATA;
const root = document.getElementById('game');
const hud = document.getElementById('hud');
const ctx = hud.getContext('2d');
const statusEl = document.getElementById('padStatus');
const W = 1280, H = 720, ROAD_HALF = 11, CAR_RADIUS = 2.1;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x192337, 300, 2200);
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
root.insertBefore(renderer.domElement, hud);
const cameras = [0, 1].map(() => new THREE.PerspectiveCamera(64, 8 / 9, .3, 6000));
scene.add(new THREE.HemisphereLight(0xc5d0ff, 0x151624, 2));
const sun = new THREE.DirectionalLight(0xffb07c, 1.9);
sun.position.set(-700, 700, -400); scene.add(sun);
const skyCanvas = document.createElement('canvas'); skyCanvas.width = 2; skyCanvas.height = 256;
const skyCtx = skyCanvas.getContext('2d');
const gradient = skyCtx.createLinearGradient(0, 0, 0, 256);
gradient.addColorStop(0, '#090e28'); gradient.addColorStop(.55, '#394360'); gradient.addColorStop(1, '#ca8567');
skyCtx.fillStyle = gradient; skyCtx.fillRect(0, 0, 2, 256);
const skyTexture = new THREE.CanvasTexture(skyCanvas);
scene.background = skyTexture;
const materials = new Map();
function material(color, glow = false) {
  const key = `${color}:${glow}`;
  if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({
    color, roughness: .8, metalness: .15, emissive: glow ? color : 0, emissiveIntensity: glow ? 1.3 : 0,
  }));
  return materials.get(key);
}
const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
function box(parent, x, y, z, w, h, d, color, glow = false) {
  const mesh = new THREE.Mesh(boxGeometry, material(color, glow));
  mesh.position.set(x, y, z); mesh.scale.set(w, h, d); parent.add(mesh); return mesh;
}
function geometry(positions, colors = null) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
function triangle(out, a, b, c) { out.push(...a, ...b, ...c); }
function quad(out, a, b, c, d) { triangle(out, a, b, c); triangle(out, a, c, d); }
function meshFrom(out, color, glow = false) {
  const m = material(color, glow); m.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(geometry(out), m); scene.add(mesh); return mesh;
}
// Cached sample segments support projection, off-road checks and the collision grid.
const curve = new THREE.CatmullRomCurve3(DATA.track.map(([x,z]) => new THREE.Vector3(x,0,z)), true, 'centripetal');
const SAMPLE_COUNT = 1600;
const samples = curve.getPoints(SAMPLE_COUNT);
const lengths = [0];
for (let i = 0; i < SAMPLE_COUNT; i++) lengths.push(lengths[i] + samples[i].distanceTo(samples[i + 1]));
const trackLength = lengths[SAMPLE_COUNT];
function tangentAt(index) {
  return samples[(index + 1) % SAMPLE_COUNT].clone().sub(samples[index % SAMPLE_COUNT]).normalize();
}
function nearestTrack(pos) {
  let best = { distance: Infinity };
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const a = samples[i], b = samples[i + 1], dx = b.x-a.x, dz = b.z-a.z;
    const t = THREE.MathUtils.clamp(((pos.x-a.x)*dx+(pos.z-a.z)*dz)/(dx*dx+dz*dz),0,1);
    const x=a.x+dx*t, z=a.z+dz*t, d=(pos.x-x)**2+(pos.z-z)**2;
    if (d < best.distance) best = {distance:d, index:i, point:new THREE.Vector3(x,0,z), s:lengths[i]+(lengths[i+1]-lengths[i])*t};
  }
  best.distance = Math.sqrt(best.distance); return best;
}
const checkpoints = DATA.track.map(([x,z], index) => {
  const near = nearestTrack(new THREE.Vector3(x,0,z));
  return { ...near, control:index, forward:tangentAt(near.index), group:null, bars:[] };
});
const colliders = [], grid = new Map(), GRID = 70;
function addCollider(aabb) {
  const index=colliders.push(aabb)-1;
  for(let x=Math.floor(aabb.minX/GRID);x<=Math.floor(aabb.maxX/GRID);x++)
    for(let z=Math.floor(aabb.minZ/GRID);z<=Math.floor(aabb.maxZ/GRID);z++) {
      const key=`${x},${z}`; if(!grid.has(key)) grid.set(key,[]); grid.get(key).push(index);
    }
}
function addCity() {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(9000,9000),material(0x121c26));
  ground.rotation.x=-Math.PI/2; ground.position.y=-.05; scene.add(ground);
  const roads=[];
  DATA.roads.forEach(r => {
    // Symmetric ribbon with shared miter vertices at bends.
    const edges=r.p.map(([x,z],i)=>{
      const a=r.p[Math.max(0,i-1)], b=r.p[Math.min(r.p.length-1,i+1)];
      const dx=b[0]-a[0], dz=b[1]-a[1], len=Math.hypot(dx,dz)||1;
      return [[x-dz/len*r.w/2,.02,z+dx/len*r.w/2],[x+dz/len*r.w/2,.02,z-dx/len*r.w/2]];
    });
    for(let i=0;i<edges.length-1;i++) quad(roads,edges[i][0],edges[i][1],edges[i+1][1],edges[i+1][0]);
  });
  meshFrom(roads,0x252d39);
  const positions=[],colors=[],windows=[];
  DATA.buildings.forEach(b=>{
    const poly=b.p.filter((p,i,a)=>i===0||p[0]!==a[i-1][0]||p[1]!==a[i-1][1]);
    if(poly.length>3 && poly[0][0]===poly.at(-1)[0] && poly[0][1]===poly.at(-1)[1]) poly.pop();
    if(poly.length<3)return;
    const xs=poly.map(p=>p[0]),zs=poly.map(p=>p[1]);
    const aabb={minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)};
    const center=new THREE.Vector3((aabb.minX+aabb.maxX)/2,0,(aabb.minZ+aabb.maxZ)/2);
    // The supplied race controls cut across some real footprints. Clear the
    // 22 m event corridor in the rendered city so every gate is reachable.
    // Source coordinates and data stay intact.
    const intersectsCourse=samples.some(p=>p.x>=aabb.minX-14&&p.x<=aabb.maxX+14&&p.z>=aabb.minZ-14&&p.z<=aabb.maxZ+14);
    if(intersectsCourse)return;
    // Replace OSM footprints beneath the handcrafted landmarks, including collision.
    if(DATA.landmarks.some(l=>Math.hypot(center.x-l.p[0],center.z-l.p[1])<75))return;
    const start=positions.length;
    const roof=THREE.ShapeUtils.triangulateShape(poly.map(p=>new THREE.Vector2(...p)),[]);
    roof.forEach(t=>triangle(positions,...t.map(i=>[poly[i][0],b.h,poly[i][1]])));
    for(let i=0;i<poly.length;i++){
      const a=poly[i],c=poly[(i+1)%poly.length];
      quad(positions,[a[0],0,a[1]],[c[0],0,c[1]],[c[0],b.h,c[1]],[a[0],b.h,a[1]]);
      const dx=c[0]-a[0],dz=c[1]-a[1],len=Math.hypot(dx,dz);
      for(let y=8;y<b.h-3;y+=12) for(let s=4;s<len;s+=12){
        if((Math.floor(y/12)+Math.floor(s/12)+Math.round(center.x))%3===0)continue;
        windows.push(a[0]+dx*s/len-dz/len*.15, y, a[1]+dz*s/len+dx/len*.15);
      }
    }
    const color=new THREE.Color(b.h>180?0x51637c:b.h>80?0x39485e:0x29384b);
    for(let i=start;i<positions.length;i+=3)colors.push(color.r,color.g,color.b);
    addCollider(aabb);
  });
  const buildingMesh = new THREE.Mesh(geometry(positions,colors),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9,side:THREE.DoubleSide}));
  scene.add(buildingMesh); // All ordinary buildings share one geometry and one draw call.
  const wg=new THREE.BufferGeometry(); wg.setAttribute('position',new THREE.Float32BufferAttribute(windows,3));
  scene.add(new THREE.Points(wg,new THREE.PointsMaterial({color:0xffd5a2,size:1.4,sizeAttenuation:true})));
}
function makeLabel(text,x,y,z) {
  const c=document.createElement('canvas');c.width=512;c.height=96;
  const cctx=c.getContext('2d');cctx.fillStyle='#142039dd';cctx.fillRect(0,0,512,96);
  cctx.font='bold 44px sans-serif';cctx.textAlign='center';cctx.fillStyle='#f1dfba';cctx.fillText(text,256,65);
  const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),depthTest:false}));
  sprite.position.set(x,y,z);sprite.scale.set(110,21,1);scene.add(sprite);
}
function addLandmarks(){
  DATA.landmarks.forEach(l=>{
    const g=new THREE.Group();g.position.set(l.p[0],0,l.p[1]);scene.add(g);
    const h=l.h, color=0x7393ad;
    if(l.n==='中国尊'){
      const p=[]; const levels=[[0,34],[h*.25,24],[h*.6,20],[h*.84,26],[h,34]];
      for(let k=0;k<levels.length-1;k++)for(let i=0;i<8;i++){
        const a=i*Math.PI/4,b=(i+1)*Math.PI/4,[y,r]=levels[k],[yy,rr]=levels[k+1];
        quad(p,[Math.cos(a)*r,y,Math.sin(a)*r],[Math.cos(b)*r,y,Math.sin(b)*r],[Math.cos(b)*rr,yy,Math.sin(b)*rr],[Math.cos(a)*rr,yy,Math.sin(a)*rr]);
      }
      g.add(new THREE.Mesh(geometry(p),material(color)));box(g,0,h,0,48,3,48,0xffce99,true);
    }else if(l.n==='央视大楼'){
      const a=box(g,-42,h*.42,0,34,h*.86,38,color);a.rotation.z=-.17;
      const b=box(g,42,h*.42,15,34,h*.86,38,color);b.rotation.z=.17;
      box(g,0,h*.86,10,76,38,52,color);box(g,0,10,0,135,20,70,0x46566f);
    }else if(l.n==='国贸三期'){
      box(g,0,h*.43,0,26,h*.86,26,color);
      const top=new THREE.Mesh(new THREE.ConeGeometry(18,h*.14,4),material(0xb7a27f));
      top.position.y=h*.93;top.rotation.y=Math.PI/4;g.add(top);
    }else if(l.n==='北京银泰中心'){
      for(const x of [-45,0,45]){const hh=x===0?h:h*.75;box(g,x,hh/2,0,30,hh,35,color);box(g,x,hh,0,34,7,39,0xffce99,true);}
    }else{
      box(g,0,h,0,200,8,30,0x7879c9,true);
      for(const x of [-90,90])box(g,x,h/2,0,6,h,6,0x6d7c91);
    }
    makeLabel(l.n,l.p[0],h+25,l.p[1]);
    // Landmark bases participate in the same spatial collision grid.
    const half=l.n==='世贸天阶'?0:l.n==='国贸三期'?13:25;
    if(half)addCollider({minX:l.p[0]-half,maxX:l.p[0]+half,minZ:l.p[1]-half,maxZ:l.p[1]+half});
  });
}
function addTrack(){
  const road=[],edges=[],rails=[];
  const sides=samples.map((p,i)=>{
    const f=tangentAt(i%SAMPLE_COUNT), n=new THREE.Vector3(f.z,0,-f.x);
    return {left:p.clone().addScaledVector(n,-ROAD_HALF),right:p.clone().addScaledVector(n,ROAD_HALF),n};
  });
  for(let i=0;i<SAMPLE_COUNT;i++){
    const a=sides[i],b=sides[i+1];
    quad(road,[a.left.x,.16,a.left.z],[a.right.x,.16,a.right.z],[b.right.x,.16,b.right.z],[b.left.x,.16,b.left.z]);
    for(const sign of [-1,1]){
      const p=samples[i].clone().addScaledVector(a.n,sign*10.3),q=samples[i+1].clone().addScaledVector(b.n,sign*10.3);
      const v=a.n.clone().multiplyScalar(.17);
      quad(edges,[p.x,.2,p.z],[p.x+v.x,.2,p.z+v.z],[q.x+v.x,.2,q.z+v.z],[q.x,.2,q.z]);
      const r=samples[i].clone().addScaledVector(a.n,sign*12),s=samples[i+1].clone().addScaledVector(b.n,sign*12);
      quad(rails,[r.x,.4,r.z],[s.x,.4,s.z],[s.x,1.35,s.z],[r.x,1.35,r.z]);
    }
  }
  meshFrom(road,0x384454);meshFrom(edges,0xffd6aa,true);meshFrom(rails,0x8192a2);
  // Cheap instanced poles and emissive lamps; no shadow maps or per-pole lights.
  const lampCount=Math.floor(trackLength/75), poles=new THREE.InstancedMesh(boxGeometry,material(0x506078),lampCount),heads=new THREE.InstancedMesh(boxGeometry,material(0xffd6a1,true),lampCount);
  const dummy=new THREE.Object3D();
  for(let i=0;i<lampCount;i++){
    const p=curve.getPointAt(i/lampCount),f=curve.getTangentAt(i/lampCount),n=new THREE.Vector3(f.z,0,-f.x);
    p.addScaledVector(n,15);dummy.position.set(p.x,5,p.z);dummy.scale.set(.45,10,.45);dummy.updateMatrix();poles.setMatrixAt(i,dummy.matrix);
    dummy.position.y=10;dummy.scale.set(3,.3,1.5);dummy.updateMatrix();heads.setMatrixAt(i,dummy.matrix);
  }
  scene.add(poles,heads);
  checkpoints.forEach((cp,i)=>{
    const g=new THREE.Group();g.position.copy(cp.point);g.rotation.y=Math.atan2(cp.forward.x,cp.forward.z);
    cp.bars=[box(g,-11,4.5,0,.7,9,.7,0x78909b),box(g,11,4.5,0,.7,9,.7,0x78909b),box(g,0,9,0,22,.6,.6,0x78909b)];
    cp.group=g;scene.add(g);makeLabel(i===0?'国贸桥 · 起终点':`检查点 ${i}`,cp.point.x,15,cp.point.z);
  });
  const start=checkpoints[0],line=new THREE.Group();line.position.copy(start.point);line.position.y=.21;line.rotation.y=Math.atan2(start.forward.x,start.forward.z);
  for(let x=0;x<16;x++)for(let z=0;z<2;z++)box(line,-10.3+x*1.37,0,z*1.3,1.37,.05,1.3,(x+z)%2?0x202a36:0xffffff);
  scene.add(line);
}
function createCar(color){
  const g=new THREE.Group();
  box(g,0,.9,0,2.9,.9,5.8,color);box(g,0,1.6,-.4,2.3,.8,2.6,0x15283c);
  box(g,0,1.5,-2.4,3.2,.2,.6,color);
  for(const x of [-1.55,1.55])for(const z of [-1.8,1.8])box(g,x,.55,z,.55,1.05,1.1,0x0b0c14);
  for(const x of [-.95,.95]){
    box(g,x,1.05,2.94,.7,.25,.1,0xffecbf,true);box(g,x,1.05,-2.94,.7,.25,.1,0xff293a,true);
  }
  const beamGeo=new THREE.ConeGeometry(2.7,20,12,1,true);
  beamGeo.rotateX(Math.PI/2);beamGeo.translate(0,0,10);
  const beam=new THREE.Mesh(beamGeo,new THREE.MeshBasicMaterial({color:0xffdfa1,transparent:true,opacity:.07,depthWrite:false,side:THREE.DoubleSide}));
  beam.position.set(0,1.1,3);g.add(beam);
  const exhaust=box(g,0,.6,-4,1,.4,2,0x66dfff,true);exhaust.visible=false;
  scene.add(g);return {mesh:g,exhaust};
}
const players=[0,1].map(i=>({id:i,name:`${i+1}P`,color:i?'#58bbff':'#ff6076',...createCar(i?0x277de0:0xe33f59),pos:new THREE.Vector3(),yaw:0,speed:0,nitro:1,next:1,lap:1,passed:0,finished:false,finishTime:0,rank:0,hitCooldown:0,resetCooldown:0,boosting:false}));
const keys=new Set(),pressed=new Set();
const reserved=['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftRight','Escape'];
addEventListener('keydown',e=>{if(reserved.includes(e.code))e.preventDefault();if(!keys.has(e.code))pressed.add(e.code);keys.add(e.code);});
addEventListener('keyup',e=>{keys.delete(e.code);});
addEventListener('blur',()=>{keys.clear();pressed.clear();if(phase==='racing'||phase==='countdown')paused=true;});
let phase='ready',paused=false,countdown=3,raceTime=0,restartHold=0,restartLatched=false,finishOrder=[],last=performance.now();
const down=code=>keys.has(code);
function controls(i){
  const pad=window.Pads[i],left=i?'ArrowLeft':'KeyA',right=i?'ArrowRight':'KeyD',up=i?'ArrowUp':'KeyW',back=i?'ArrowDown':'KeyS';
  // axis carries analog steering; dir supplies digital D-pad at a neutral stick.
  const steer=pad.axis.x || ((pad.dir.right?1:0)-(pad.dir.left?1:0));
  return {steer:THREE.MathUtils.clamp(steer+(down(right)?1:0)-(down(left)?1:0),-1,1),
    gas:Math.max(pad.value('rt'),down(up)?1:0),brake:Math.max(pad.value('lt'),down(back)?1:0),
    boost:pad.held('a')||down(i?'ShiftRight':'Space'),reset:pad.justPressed('y')||pressed.has(i?'Enter':'KeyY')};
}
function resetPlayer(p){
  const safe=checkpoints[(p.next-1+checkpoints.length)%checkpoints.length];
  const f=safe.forward,n=new THREE.Vector3(f.z,0,-f.x);
  p.pos.copy(safe.point).addScaledVector(f,7).addScaledVector(n,p.id?3:-3);
  p.yaw=Math.atan2(f.x,f.z);p.speed=0;p.resetCooldown=.6;
  window.Pads[p.id].rumble(.2,100);
}
function resetRace(ready=false){
  finishOrder=[];raceTime=0;countdown=3;paused=false;restartHold=0;phase=ready?'ready':'countdown';
  players.forEach(p=>{p.next=1;p.lap=1;p.passed=0;p.finished=false;p.finishTime=0;p.rank=0;p.speed=0;p.nitro=1;p.hitCooldown=0;p.boosting=false;resetPlayer(p);p.mesh.position.copy(p.pos);p.mesh.rotation.y=p.yaw;
    const f=checkpoints[0].forward;cameras[p.id].position.copy(p.pos).addScaledVector(f,-22);cameras[p.id].position.y=10;
  });
}
function buildingCollision(p){
  const found=new Set();
  for(let x=Math.floor((p.pos.x-CAR_RADIUS)/GRID);x<=Math.floor((p.pos.x+CAR_RADIUS)/GRID);x++)for(let z=Math.floor((p.pos.z-CAR_RADIUS)/GRID);z<=Math.floor((p.pos.z+CAR_RADIUS)/GRID);z++)
    for(const index of grid.get(`${x},${z}`)||[])found.add(index);
  for(const index of found){
    const b=colliders[index],x=THREE.MathUtils.clamp(p.pos.x,b.minX,b.maxX),z=THREE.MathUtils.clamp(p.pos.z,b.minZ,b.maxZ);
    let dx=p.pos.x-x,dz=p.pos.z-z,d=Math.hypot(dx,dz);
    if(d>=CAR_RADIUS)continue;
    if(d<.001){
      const options=[[p.pos.x-b.minX,-1,0],[b.maxX-p.pos.x,1,0],[p.pos.z-b.minZ,0,-1],[b.maxZ-p.pos.z,0,1]].sort((a,b)=>a[0]-b[0]);
      const [depth,nx,nz]=options[0];p.pos.x+=nx*(depth+CAR_RADIUS+.1);p.pos.z+=nz*(depth+CAR_RADIUS+.1);
    }else{p.pos.x+=dx/d*(CAR_RADIUS-d+.12);p.pos.z+=dz/d*(CAR_RADIUS-d+.12);}
    p.speed*=-.18;
    if(p.hitCooldown<=0){window.Pads[p.id].rumble(.6,180);p.hitCooldown=.5;}
  }
}
function updatePlayer(p,input,dt){
  p.hitCooldown=Math.max(0,p.hitCooldown-dt);p.resetCooldown=Math.max(0,p.resetCooldown-dt);
  if(input.reset&&p.resetCooldown<=0)resetPlayer(p);
  const previous=p.pos.clone();
  const near=nearestTrack(p.pos),offroad=near.distance>ROAD_HALF+2;
  p.boosting=input.boost&&p.nitro>.015&&input.gas>0&&p.speed>2;
  p.nitro=THREE.MathUtils.clamp(p.nitro+(p.boosting?-.32:.10)*dt,0,1);
  p.speed+=input.gas*28*dt;
  if(input.brake>0)p.speed-=(p.speed>1?48:17)*input.brake*dt;
  const drag=offroad?1.85:.21;
  p.speed*=Math.exp(-drag*dt);
  if(p.boosting)p.speed+=34*dt;
  p.speed=THREE.MathUtils.clamp(p.speed,-13,offroad?24:p.boosting?100:73);
  if(!input.gas&&!input.brake&&Math.abs(p.speed)<.12)p.speed=0;
  p.yaw+=input.steer*(.25+Math.min(Math.abs(p.speed)/23,1)*1.16)*Math.sign(p.speed)*dt;
  p.pos.x+=Math.sin(p.yaw)*p.speed*dt;p.pos.z+=Math.cos(p.yaw)*p.speed*dt;
  buildingCollision(p);
  // Directed gate-plane crossing in the required order prevents shortcut/reverse laps.
  const gate=checkpoints[p.next], f=gate.forward;
  const before=(previous.x-gate.point.x)*f.x+(previous.z-gate.point.z)*f.z;
  const after=(p.pos.x-gate.point.x)*f.x+(p.pos.z-gate.point.z)*f.z;
  if(before<=0&&after>0){
    const t=-before/(after-before),cross=previous.clone().lerp(p.pos,t);
    if(cross.distanceTo(gate.point)<18){
      p.passed++;p.next=(p.next+1)%checkpoints.length;window.Pads[p.id].rumble(.18,65);
      if(gate.control===0){
        if(p.lap===3){p.finished=true;p.finishTime=raceTime;p.rank=finishOrder.push(p.id);p.speed=0;}
        else p.lap++;
      }
    }
  }
}
function carCollision(){
  const a=players[0],b=players[1],delta=a.pos.clone().sub(b.pos),d=delta.length();
  if(d>=4.4)return;
  if(d<.001)delta.set(1,0,0);else delta.divideScalar(d);
  const push=(4.4-d)/2+.02;a.pos.addScaledVector(delta,push);b.pos.addScaledVector(delta,-push);
  for(const p of players){p.speed*=.65;if(p.hitCooldown<=0){window.Pads[p.id].rumble(.4,110);p.hitCooldown=.4;}}
}
let pixelWidth=0,pixelHeight=0;
function resize(){
  const rect=root.getBoundingClientRect(),width=Math.round(rect.width),height=Math.round(rect.height);
  if(width===pixelWidth&&height===pixelHeight)return;
  pixelWidth=width;pixelHeight=height;renderer.setSize(width,height,false);
  const ratio=Math.min(window.devicePixelRatio||1,1.5);hud.width=Math.round(W*ratio);hud.height=Math.round(H*ratio);
  cameras.forEach(c=>{c.aspect=width/2/height;c.updateProjectionMatrix();});
}
addEventListener('resize',resize);
function text(str,x,y,size=22,color='#edf3ff',align='left'){
  ctx.font=`bold ${size}px Arial, sans-serif`;ctx.textAlign=align;ctx.fillStyle=color;ctx.fillText(str,x,y);
}
function panel(x,y,w,h){ctx.fillStyle='#091324d9';ctx.fillRect(x,y,w,h);}
function drawArrow(p,x,y){
  const target=checkpoints[p.next].point,angle=Math.atan2(target.x-p.pos.x,target.z-p.pos.z)-p.yaw;
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.fillStyle=p.color;ctx.beginPath();ctx.moveTo(0,-19);ctx.lineTo(13,14);ctx.lineTo(0,8);ctx.lineTo(-13,14);ctx.closePath();ctx.fill();ctx.restore();
}
function drawMap(){
  const x=640,y=568,scale=.078;
  panel(533,492,214,178);
  text('CBD 环线',640,517,20,'#e6c69b','center');
  ctx.lineWidth=3;ctx.strokeStyle='#8b9db7';ctx.beginPath();
  samples.forEach((p,i)=>{const xx=x+p.x*scale,yy=y+p.z*scale;i?ctx.lineTo(xx,yy):ctx.moveTo(xx,yy);});ctx.closePath();ctx.stroke();
  DATA.landmarks.forEach(l=>{ctx.fillStyle='#f1cf8c';ctx.fillRect(x+l.p[0]*scale-2,y+l.p[1]*scale-2,4,4);});
  players.forEach(p=>{
    const cp=checkpoints[p.next].point;ctx.strokeStyle=p.color;ctx.lineWidth=2;ctx.strokeRect(x+cp.x*scale-5,y+cp.z*scale-5,10,10);
    ctx.beginPath();ctx.fillStyle=p.color;ctx.arc(x+p.pos.x*scale,y+p.pos.z*scale,5,0,Math.PI*2);ctx.fill();
  });
}
function drawHUD(){
  ctx.setTransform(hud.width/W,0,0,hud.height/H,0,0);ctx.clearRect(0,0,W,H);
  players.forEach((p,i)=>{
    const x=i*640+36;panel(x-12,70,320,166);
    text(`${p.name}  ${Math.round(Math.abs(p.speed)*3.6)} km/h`,x,103,30,p.color);
    text(`第 ${p.lap} / 3 圈   检查点 ${p.passed%checkpoints.length} / ${checkpoints.length}`,x,136);
    const segment=nearestTrack(p.pos).index/SAMPLE_COUNT;
    text(DATA.trackNames[Math.min(DATA.trackNames.length-1,Math.floor(segment*DATA.trackNames.length))],x,167,24,'#ffd7a3');
    ctx.fillStyle='#263b51';ctx.fillRect(x,191,210,13);ctx.fillStyle=p.boosting?'#b9f7ff':'#51d6e3';ctx.fillRect(x,191,p.nitro*210,13);
    text('氮气',x+220,205,20);drawArrow(p,x+271,129);
    if(p.finished){panel(x,290,310,100);text(`第 ${p.rank} 名 · 完赛`,x+155,330,32,p.color,'center');text(`${p.finishTime.toFixed(2)} 秒`,x+155,365,22,'#fff','center');}
  });
  ctx.fillStyle='#ffffff55';ctx.fillRect(639,0,2,H);
  drawMap();
  text(`比赛 ${raceTime.toFixed(1)} s`,640,37,22,'#f4ddad','center');
  if(phase==='ready'||paused||phase==='finished'){
    panel(330,247,620,207);
    text(phase==='ready'?'北京 CBD · 双人夜赛':paused?'比赛暂停':'比赛结束',640,296,38,'#ffe0aa','center');
    text(phase==='ready'?'A / Start / 空格 开始  ·  共 3 圈':paused?'Start / P / Esc 继续':'A / Start / 空格 再赛一局',640,341,24,'#fff','center');
    text('长按 B / R 0.7 秒重开',640,380,22,'#c2d2e9','center');
    text('1P Y 复位  ·  2P Enter 复位',640,416,22,'#c2d2e9','center');
  }else if(phase==='countdown'){
    panel(554,273,172,123);text(`${Math.ceil(countdown)}`,640,361,80,'#ffdfa1','center');
  }else if(raceTime<1)text('出发！',640,325,48,'#6cffe2','center');
  if(restartHold>0){panel(465,460,350,28);ctx.fillStyle='#ffa06c';ctx.fillRect(465,460,350*Math.min(1,restartHold/.7),28);}
  text(DATA.attribution,1244,681,20,'#c5d1e5','right');
}
function render(dt){
  resize();
  players.forEach(p=>{
    p.mesh.position.copy(p.pos);p.mesh.rotation.y=p.yaw;p.exhaust.visible=p.boosting&&!paused&&phase==='racing';
    const forward=new THREE.Vector3(Math.sin(p.yaw),0,Math.cos(p.yaw));
    const target=p.pos.clone().addScaledVector(forward,-18-Math.abs(p.speed)*.065);target.y=8.5;
    const c=cameras[p.id];c.position.lerp(target,1-Math.exp(-8*dt));
    const look=p.pos.clone().addScaledVector(forward,12);look.y=2;c.lookAt(look);
  });
  statusEl.textContent=`1P ${Pad.connected?'● 手柄1':'○ WASD'}　｜　2P ${Pads[1].connected?'● 手柄2':'○ 方向键'}`;
  renderer.setScissorTest(true);
  for(let i=0;i<2;i++){
    const width=i?pixelWidth-Math.floor(pixelWidth/2):Math.floor(pixelWidth/2),x=i?Math.floor(pixelWidth/2):0;
    renderer.setViewport(x,0,width,pixelHeight);renderer.setScissor(x,0,width,pixelHeight);
    // Target gates are highlighted for each player's own viewport.
    checkpoints.forEach((cp,index)=>cp.bars.forEach(m=>{m.material=material(index===players[i].next?0x72ffcd:0x506579,index===players[i].next);}));
    renderer.render(scene,cameras[i]);
  }
  renderer.setScissorTest(false);drawHUD();
}
function loop(now){
  Pad.update(); // Exactly one shared update per frame, before reading either pad.
  requestAnimationFrame(loop);
  const dt=Math.min(.05,Math.max(.001,(now-last)/1000));last=now;
  const start=Pad.justPressed('start')||Pads[1].justPressed('start');
  const accept=Pad.justPressed('a')||Pads[1].justPressed('a')||pressed.has('Space');
  if((phase==='ready'||phase==='finished')&&(start||accept))resetRace();
  else if((phase==='racing'||phase==='countdown')&&(start||pressed.has('KeyP')||pressed.has('Escape')))paused=!paused;
  const restartHeld=down('KeyR')||Pad.held('b')||Pads[1].held('b');
  if(!restartHeld){restartHold=0;restartLatched=false;}
  else if(!restartLatched)restartHold+=dt;
  if(restartHold>=.7){resetRace();restartLatched=true;}
  if(!paused){
    if(phase==='countdown'){countdown-=dt;if(countdown<=0)phase='racing';}
    else if(phase==='racing'){
      raceTime+=dt;
      const inputs=players.map((p,i)=>controls(i));
      // Substeps keep fast cars from tunnelling through footprint AABBs.
      const steps=Math.ceil(dt/(1/120)),step=dt/steps;
      for(let j=0;j<steps;j++){
        players.forEach((p,i)=>{if(!p.finished)updatePlayer(p,{...inputs[i],reset:j===0&&inputs[i].reset},step);});
        carCollision();
      }
      if(players.every(p=>p.finished))phase='finished';
    }
  }
  render(dt);pressed.clear();
}
try{
  addCity();addLandmarks();addTrack();resetRace(true);resize();requestAnimationFrame(loop);
}catch(error){
  statusEl.textContent=`载入失败：${error.message}`;console.error(error);
}
