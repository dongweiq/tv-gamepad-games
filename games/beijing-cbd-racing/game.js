import * as THREE from './lib/three.module.min.js';
import { createVisuals } from './visuals.js?v=4';
import { KeybindSettings } from './keybinds.js?v=4';

// All coordinates remain in CBD_DATA metres (x east, z south).
const DATA = window.CBD_DATA;
const root = document.getElementById('game');
const hud = document.getElementById('hud');
const ctx = hud.getContext('2d');
const statusEl = document.getElementById('padStatus');
const W = 1280, H = 720, ROAD_HALF = 11, CAR_RADIUS = 2.1;
const scene = new THREE.Scene();
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
root.insertBefore(renderer.domElement, hud);
const cameras = [0, 1].map(() => new THREE.PerspectiveCamera(62, 8 / 9, .3, 6000));
const art = createVisuals(scene, renderer);
let visualTime=0;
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
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(9000,9000),art.ground);
  ground.rotation.x=-Math.PI/2; ground.position.y=-.05; scene.add(ground);
  const roads=[],sidewalks=[],laneLines=[],treePoints=[];
  DATA.roads.forEach(r => {
    // Symmetric ribbon with shared miter vertices at bends.
    const edges=r.p.map(([x,z],i)=>{
      const a=r.p[Math.max(0,i-1)], b=r.p[Math.min(r.p.length-1,i+1)];
      const dx=b[0]-a[0], dz=b[1]-a[1], len=Math.hypot(dx,dz)||1;
      return [[x-dz/len*r.w/2,.02,z+dx/len*r.w/2],[x+dz/len*r.w/2,.02,z-dx/len*r.w/2]];
    });
    for(let i=0;i<edges.length-1;i++) {
      quad(roads,edges[i][0],edges[i][1],edges[i+1][1],edges[i+1][0]);
      const a=r.p[i],b=r.p[i+1],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz)||1,nx=-dz/len,nz=dx/len;
      for(const sign of [-1,1]){const w=r.w/2;quad(sidewalks,[a[0]+nx*w*sign,.06,a[1]+nz*w*sign],[b[0]+nx*w*sign,.06,b[1]+nz*w*sign],[b[0]+nx*(w+1.8)*sign,.06,b[1]+nz*(w+1.8)*sign],[a[0]+nx*(w+1.8)*sign,.06,a[1]+nz*(w+1.8)*sign]);}
      if(r.w>=16){for(let t=0;t<len;t+=16){const e=Math.min(t+7,len);quad(laneLines,[a[0]+dx*t/len,.08,a[1]+dz*t/len],[a[0]+dx*t/len+nx*.16,.08,a[1]+dz*t/len+nz*.16],[a[0]+dx*e/len+nx*.16,.08,a[1]+dz*e/len+nz*.16],[a[0]+dx*e/len,.08,a[1]+dz*e/len]);}
        for(let t=20;t<len;t+=75){const pt=new THREE.Vector3(a[0]+dx*t/len+nx*(r.w/2+4),0,a[1]+dz*t/len+nz*(r.w/2+4));if(nearestTrack(pt).distance>18)treePoints.push(pt);}}
    }
  });
  art.mappedMesh(roads,art.uvFor(roads),null,art.asphalt);meshFrom(sidewalks,0x7b7b79);meshFrom(laneLines,0xbab5a1);art.trees(treePoints);
  const batches=Array.from({length:4},()=>({positions:[],colors:[]})),roofs=[],roofEdges=[];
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
    const type=(Math.round(Math.abs(center.x*7+center.z*13))+Math.floor(b.h/35))%4;
    const {positions,colors}=batches[type],start=positions.length;
    const roof=THREE.ShapeUtils.triangulateShape(poly.map(p=>new THREE.Vector2(...p)),[]);
    roof.forEach(t=>triangle(roofs,...t.map(i=>[poly[i][0],b.h,poly[i][1]])));
    for(let i=0;i<poly.length;i++){
      const a=poly[i],c=poly[(i+1)%poly.length];
      quad(positions,[a[0],0,a[1]],[c[0],0,c[1]],[c[0],b.h,c[1]],[a[0],b.h,a[1]]);
      quad(roofEdges,[a[0],b.h,a[1]],[c[0],b.h,c[1]],[c[0],b.h+.7,c[1]],[a[0],b.h+.7,a[1]]);
    }
    const color=new THREE.Color().setHSL(.56+type*.012,.10,.65+Math.abs(Math.sin(center.x+center.z))*.25);
    if(b.h>150)art.beacon(center.x,b.h+2,center.z);
    for(let i=start;i<positions.length;i+=3)colors.push(color.r,color.g,color.b);
    addCollider(aabb);
  });
  batches.forEach(({positions,colors},i)=>art.mappedMesh(positions,art.uvFor(positions,true),colors,art.facades[i]));
  art.mappedMesh(roofs,art.uvFor(roofs),null,art.roof);meshFrom(roofEdges,0x8b929a);
}
function makeLabel(text,x,y,z) {return art.label(text,x,y,z);}

function addLandmarks(){
  DATA.landmarks.forEach(l=>{
    const g=new THREE.Group();g.position.set(l.p[0],0,l.p[1]);scene.add(g);
    const h=l.h, color=0x7393ad;
    const type=l.n==='央视大楼'?3:l.n==='北京银泰中心'?1:2;
    const facade=art.facades[type].clone();facade.vertexColors=false;
    function dress(m){const pos=m.geometry.attributes.position;const uv=[];for(let i=0;i<pos.count;i++)uv.push((pos.getX(i)+pos.getZ(i))/24,pos.getY(i)/48);const geo=m.geometry.clone();geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));m.geometry=geo;m.material=facade;}

    if(l.n==='中国尊'){
      const p=[]; const levels=[[0,34],[h*.25,24],[h*.6,20],[h*.84,26],[h,34]];
      for(let k=0;k<levels.length-1;k++)for(let i=0;i<8;i++){
        const a=i*Math.PI/4,b=(i+1)*Math.PI/4,[y,r]=levels[k],[yy,rr]=levels[k+1];
        quad(p,[Math.cos(a)*r,y,Math.sin(a)*r],[Math.cos(b)*r,y,Math.sin(b)*r],[Math.cos(b)*rr,yy,Math.sin(b)*rr],[Math.cos(a)*rr,yy,Math.sin(a)*rr]);
      }
      const tower=new THREE.Mesh(geometry(p),facade);dress(tower);g.add(tower);
      const halo=new THREE.Mesh(new THREE.TorusGeometry(32,1.2,6,32),material(0xffcf91,true));halo.rotation.x=Math.PI/2;halo.position.y=h;g.add(halo);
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
    g.traverse(m=>{if(m.isMesh&&m.material===material(color)){
      // Box UVs need metre scaling because each landmark has different dimensions.
      const geo=m.geometry.clone(),uv=geo.attributes.uv;for(let i=0;i<uv.count;i++){uv.setXY(i,uv.getX(i)*Math.max(m.scale.x,m.scale.z)/24,uv.getY(i)*m.scale.y/48);}m.geometry=geo;m.material=facade;
    }});
    if(l.n==='世贸天阶')for(let x=-90;x<=90;x+=10)for(const z of [-10,10])art.sprite(g,x,h-5,z,4,0xffd4a0,.7);
    art.beacon(l.p[0],h+4,l.p[1]);art.label(l.n,l.p[0],h+25,l.p[1],42);
    // Landmark bases participate in the same spatial collision grid.
    const half=l.n==='世贸天阶'?0:l.n==='国贸三期'?13:25;
    if(half)addCollider({minX:l.p[0]-half,maxX:l.p[0]+half,minZ:l.p[1]-half,maxZ:l.p[1]+half});
  });
}
function addTrack(){
  const road=[],edges=[],rails=[],curbs=[[],[]],dashes=[];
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
      quad(edges,[p.x,.28,p.z],[p.x+v.x,.28,p.z+v.z],[q.x+v.x,.28,q.z+v.z],[q.x,.28,q.z]);
      const outer=samples[i].clone().addScaledVector(a.n,sign*11.7),outerNext=samples[i+1].clone().addScaledVector(b.n,sign*11.7);
      quad(curbs[Math.floor(lengths[i]/4)%2],[p.x,.25,p.z],[outer.x,.25,outer.z],[outerNext.x,.25,outerNext.z],[q.x,.25,q.z]);
      const r=samples[i].clone().addScaledVector(a.n,sign*12),s=samples[i+1].clone().addScaledVector(b.n,sign*12);
      quad(rails,[r.x,.4,r.z],[s.x,.4,s.z],[s.x,1.35,s.z],[r.x,1.35,r.z]);
    }
    if(Math.floor(lengths[i]/8)%2===0){const p=samples[i],q=samples[i+1];quad(dashes,[p.x-a.n.x*.12,.22,p.z-a.n.z*.12],[p.x+a.n.x*.12,.22,p.z+a.n.z*.12],[q.x+b.n.x*.12,.22,q.z+b.n.z*.12],[q.x-b.n.x*.12,.22,q.z-b.n.z*.12]);}
  }
  art.mappedMesh(road,art.uvFor(road),null,art.asphalt);meshFrom(edges,0xeae6d7);meshFrom(dashes,0xe5ddbc);meshFrom(curbs[0],0xce3844);meshFrom(curbs[1],0xede7db);meshFrom(rails,0x536777);
  // Cheap instanced poles and emissive lamps; no shadow maps or per-pole lights.
  const lampCount=Math.floor(trackLength/65)*2, poles=new THREE.InstancedMesh(boxGeometry,material(0x506078),lampCount),heads=new THREE.InstancedMesh(boxGeometry,material(0xffd6a1,true),lampCount);
  const dummy=new THREE.Object3D();
  for(let i=0;i<lampCount;i++){
    const p=curve.getPointAt(i/lampCount),f=curve.getTangentAt(i/lampCount),n=new THREE.Vector3(f.z,0,-f.x);
    p.addScaledVector(n,i%2?15:-15);dummy.position.set(p.x,5,p.z);dummy.scale.set(.45,10,.45);dummy.updateMatrix();poles.setMatrixAt(i,dummy.matrix);
    dummy.position.y=10;dummy.scale.set(3,.3,1.5);dummy.updateMatrix();heads.setMatrixAt(i,dummy.matrix);
    art.sprite(scene,p.x,10,p.z,9,0xffd49a,.82);art.patch(scene,p.x,.29,p.z,20,28,art.glow,0xffbf74,.25);
  }
  scene.add(poles,heads);
  const trees=[];for(let i=0;i<trackLength/40;i++){const t=i/Math.ceil(trackLength/40),p=curve.getPointAt(t),f=curve.getTangentAt(t);p.addScaledVector(new THREE.Vector3(f.z,0,-f.x),i%2?20:-20);trees.push(p);}art.trees(trees);
  for(let i=1;i<checkpoints.length;i+=2){const cp=checkpoints[i],g=new THREE.Group();g.position.copy(cp.point).addScaledVector(new THREE.Vector3(cp.forward.z,0,-cp.forward.x),24);g.rotation.y=Math.atan2(cp.forward.x,cp.forward.z);const sign=art.banner(['国贸 · 城市之光','CBD · 向光而行','北京欢迎你','日落大道'][Math.floor(i/2)%4],g,18,5);sign.position.y=7;box(g,-7,3,0,.5,6,.5,0x405268);box(g,7,3,0,.5,6,.5,0x405268);scene.add(g);}

  checkpoints.forEach((cp,i)=>{
    const g=new THREE.Group();g.position.copy(cp.point);g.rotation.y=Math.atan2(cp.forward.x,cp.forward.z);
    cp.bars=[box(g,-11,4.5,0,.7,9,.7,0x78909b),box(g,11,4.5,0,.7,9,.7,0x78909b),box(g,0,9,0,22,.6,.6,0x78909b)];
    if(i===0){const banner=art.banner('北京 CBD 大奖赛',g,22,3.4);banner.position.y=10.8;}
    cp.group=g;scene.add(g);makeLabel(i===0?'国贸桥 · 起终点':`检查点 ${i}`,cp.point.x,15,cp.point.z);
  });
  const start=checkpoints[0],line=new THREE.Group();line.position.copy(start.point);line.position.y=.21;line.rotation.y=Math.atan2(start.forward.x,start.forward.z);
  for(let x=0;x<16;x++)for(let z=0;z<2;z++)box(line,-10.3+x*1.37,0,z*1.3,1.37,.05,1.3,(x+z)%2?0x202a36:0xffffff);
  scene.add(line);
}
function createCar(color){
  const g=new THREE.Group(),paint=new THREE.MeshPhysicalMaterial({color,metalness:.8,roughness:.23,clearcoat:1,clearcoatRoughness:.16});
  const body=[],levels=[[-2.9,1.1,.65],[-2.2,1.48,1.05],[.7,1.5,1.05],[2.5,1.25,.8],[3,1,.6]];
  for(let i=0;i<levels.length-1;i++){const [z,w,y]=levels[i],[zz,ww,yy]=levels[i+1];quad(body,[-w,y,z],[w,y,z],[ww,yy,zz],[-ww,yy,zz]);for(const sign of [-1,1])quad(body,[w*sign,.4,z],[ww*sign,.4,zz],[ww*sign,yy,zz],[w*sign,y,z]);}
  const shell=new THREE.Mesh(geometry(body),paint);shell.material.side=THREE.DoubleSide;g.add(shell);
  const cabin=box(g,0,1.48,-.35,2.15,.9,2.55,0x101e2b);cabin.material=new THREE.MeshPhysicalMaterial({color:0x132535,metalness:.6,roughness:.12,clearcoat:1});
  // A thin warm belt catches the sunset and separates the body planes at TV
  // viewing distance.
  for(const z of [-1.15,.85]){const belt=box(g,0,1.12,z,1.56,.08,.08,0xffc56f,true);belt.material=new THREE.MeshStandardMaterial({color:0xffc56f,emissive:0xff7a36,emissiveIntensity:.45,roughness:.3});}
  const wing=box(g,0,1.5,-2.55,3.25,.14,.65,color);wing.material=paint;
  for(const x of [-1.05,1.05])box(g,x,1.16,-2.55,.12,.7,.13,0x1e2430);
  const hubMap=art.texture(128,128,c=>{c.fillStyle='#1d2532';c.fillRect(0,0,128,128);c.strokeStyle='#c9d4dd';c.lineWidth=7;c.beginPath();c.arc(64,64,48,0,Math.PI*2);c.stroke();for(let i=0;i<8;i++){const a=i*Math.PI/4;c.beginPath();c.moveTo(64,64);c.lineTo(64+Math.cos(a)*44,64+Math.sin(a)*44);c.stroke();}});
  const wheels=[];
  for(const x of [-1.48,1.48])for(const z of [-1.8,1.8]){
    const pivot=new THREE.Group();pivot.position.set(x,.58,z);g.add(pivot);
    const wheel=new THREE.Mesh(new THREE.CylinderGeometry(.62,.62,.48,12),new THREE.MeshStandardMaterial({color:0x101219,roughness:.92}));wheel.rotation.z=Math.PI/2;pivot.add(wheel);
    const rim=new THREE.Mesh(new THREE.CircleGeometry(.43,12),new THREE.MeshStandardMaterial({map:hubMap,metalness:.8,roughness:.35,side:THREE.DoubleSide}));rim.rotation.y=Math.PI/2;rim.position.x=x>0?.25:-.25;wheel.add(rim);rim.rotation.set(Math.PI/2,0,0);rim.position.set(0,x>0?-.25:.25,0);
    wheels.push({pivot,wheel,front:z>0});
    box(g,x,1.04,z,.4,.18,1.5,color).material=paint;
  }
  const brakeLights=[];
  for(const x of [-.95,.95]){box(g,x,.9,2.9,.65,.18,.1,0xffeac4,true);art.sprite(g,x,.9,3,1.9,0xffe4b8,.7);box(g,x,.92,-2.9,.7,.16,.1,0xff1834,true);brakeLights.push(art.sprite(g,x,.92,-3,1.7,0xff1834,.28));}
  art.patch(g,0,.06,0,6,9,art.shadow);
  const beam=art.patch(g,0,.09,11,8,22,art.headlight,0xffe1ad,.3);
  const exhaust=new THREE.Group();g.add(exhaust);const flames=[];
  for(const x of [-.7,.7]){const flame=art.sprite(exhaust,x,.55,-3.6,2.6,0x54cfff,.95);flame.scale.set(.7,3,1);flames.push(flame);}
  for(let i=0;i<6;i++){const trail=art.sprite(exhaust,0,.5,-4-i*1.4,2.5,0x3caeff,.3*(1-i/6));trail.scale.set(1.6,1.4,1);}
  exhaust.visible=false;scene.add(g);return {mesh:g,exhaust,wheels,brakeLights,flames,beam,visualYaw:0};
}

const players=[0,1].map(i=>({id:i,name:`${i+1}P`,color:i?'#58bbff':'#ff6076',...createCar(i?0x277de0:0xe33f59),pos:new THREE.Vector3(),yaw:0,speed:0,nitro:1,next:1,lap:1,passed:0,finished:false,finishTime:0,rank:0,hitCooldown:0,resetCooldown:0,boosting:false}));
const keys=new Set(),pressed=new Set();
const settings=new KeybindSettings(root);
let readySelection=0;
const reserved=['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftRight','Escape'];
addEventListener('keydown',e=>{
  if(reserved.includes(e.code)||settings.open)e.preventDefault();
  const wasDown=keys.has(e.code);keys.add(e.code);
  if(settings.keydown(e,keys))return;
  if(phase==='ready'&&e.code==='KeyK'&&!settings.open){settings.show(keys);return;}
  if(!wasDown)pressed.add(e.code);
});
addEventListener('keyup',e=>{keys.delete(e.code);});
addEventListener('blur',()=>{keys.clear();pressed.clear();if(phase==='racing'||phase==='countdown')paused=true;});
let phase='ready',paused=false,countdown=3,raceTime=0,restartHold=0,restartLatched=false,finishOrder=[],last=performance.now();
const down=code=>keys.has(code);
function controls(i){
  const pad=window.Pads[i];
  const steer=pad.axis.x || ((pad.dir.right?1:0)-(pad.dir.left?1:0));
  if(settings.open||settings.gate)return {steer:0,gas:0,brake:0,boost:false,reset:false};
  return {steer:THREE.MathUtils.clamp(steer+settings.steering(i,keys),-1,1),
    gas:Math.max(pad.value('rt'),settings.action(i,'gas',keys)?1:0),brake:Math.max(pad.value('lt'),settings.action(i,'brake',keys)?1:0),
    boost:pad.held('a')||settings.action(i,'boost',keys),reset:pad.justPressed('y')||settings.action(i,'reset',pressed)};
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
function panel(x,y,w,h){ctx.save();ctx.fillStyle='#0a1728b8';ctx.strokeStyle='#b5d4e53a';ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(x,y,w,h,12);ctx.fill();ctx.stroke();ctx.restore();}
function drawArrow(p,x,y){
  const target=checkpoints[p.next].point,angle=Math.atan2(target.x-p.pos.x,target.z-p.pos.z)-p.yaw;
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.fillStyle=p.color;ctx.beginPath();ctx.moveTo(0,-19);ctx.lineTo(13,14);ctx.lineTo(0,8);ctx.lineTo(-13,14);ctx.closePath();ctx.fill();ctx.restore();
}
function drawMap(){
  const x=640,y=612,scale=.045;
  panel(578,552,124,116);
  ctx.lineWidth=7;ctx.strokeStyle='#06101caa';ctx.beginPath();
  samples.forEach((p,i)=>{const xx=x+p.x*scale,yy=y+p.z*scale;i?ctx.lineTo(xx,yy):ctx.moveTo(xx,yy);});ctx.closePath();ctx.stroke();ctx.lineWidth=2;ctx.strokeStyle='#c0cbd2';ctx.stroke();
  DATA.landmarks.forEach(l=>{ctx.fillStyle='#f1cf8c';ctx.fillRect(x+l.p[0]*scale-2,y+l.p[1]*scale-2,4,4);});
  players.forEach(p=>{
    const cp=checkpoints[p.next].point;ctx.strokeStyle=p.color;ctx.lineWidth=2;ctx.strokeRect(x+cp.x*scale-5,y+cp.z*scale-5,10,10);
    ctx.save();ctx.translate(x+p.pos.x*scale,y+p.pos.z*scale);ctx.rotate(-p.yaw);ctx.fillStyle=p.color;ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,7);ctx.lineTo(-4,-4);ctx.lineTo(4,-4);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  });
}
function drawHUD(){
  ctx.setTransform(hud.width/W,0,0,hud.height/H,0,0);ctx.clearRect(0,0,W,H);
  players.forEach((p,i)=>{
    if(phase==='ready') { /* establish both split views from the same safe angle */ }
    const x=i*640+28,speed=Math.round(Math.abs(p.speed)*3.6);
    const ranking=[...players].sort((a,b)=>{
      if(a.finished||b.finished)return a.finished&&b.finished?a.rank-b.rank:a.finished?-1:1;
      return (b.passed+nearestTrack(b.pos).s/trackLength)-(a.passed+nearestTrack(a.pos).s/trackLength);
    }).findIndex(q=>q===p)+1;
    if(phase==='ready') return;
    const px=i?1280-28-168:20;panel(px,78,128,56);text(`${p.name}  第 ${ranking} 名`,px+12,101,18,p.color);text(`圈数 ${p.lap} / 3`,px+12,124,18);
    const segment=nearestTrack(p.pos).index/SAMPLE_COUNT;
    ctx.fillStyle='#1b5688e0';ctx.beginPath();ctx.roundRect(i*640+192,84,255,43,7);ctx.fill();ctx.strokeStyle='#b3d9ff99';ctx.stroke();
    text(DATA.trackNames[Math.min(DATA.trackNames.length-1,Math.floor(segment*DATA.trackNames.length))],i*640+320,113,22,'#fff','center');
    const sx=px+58,sy=604;panel(px,554,168,112);
    ctx.lineWidth=4;ctx.strokeStyle='#cedfe32b';ctx.beginPath();ctx.arc(sx,sy,43,Math.PI*.78,Math.PI*2.22);ctx.stroke();
    ctx.strokeStyle=p.color;ctx.beginPath();ctx.arc(sx,sy,43,Math.PI*.78,Math.PI*.78+Math.PI*1.44*Math.min(speed/360,1));ctx.stroke();
    text(String(speed).padStart(3,'0'),sx,sy+6,32,'#fff','center');text('km/h',sx,sy+27,16,'#b9cbd5','center');
    const nitro=ctx.createLinearGradient(px,0,px+166,0);nitro.addColorStop(0,'#2788e6');nitro.addColorStop(1,'#8bfff1');
    ctx.fillStyle='#ffffff20';ctx.fillRect(px,647,166,5);ctx.fillStyle=nitro;ctx.fillRect(px,647,p.nitro*166,5);
    drawArrow(p,px+145,585);text('N₂',px+145,629,20,'#98e9f6','center');
    if(p.boosting&&phase==='racing'&&!paused){
      ctx.save();ctx.beginPath();ctx.rect(i*640,0,640,H);ctx.clip();ctx.strokeStyle='#bdefff55';ctx.lineWidth=2;
      for(let j=0;j<20;j++){const a=j/20*Math.PI*2,len=45+Math.sin(visualTime*14+j)*22,cx=i*640+320,cy=360;ctx.beginPath();ctx.moveTo(cx+Math.cos(a)*280,cy+Math.sin(a)*300);ctx.lineTo(cx+Math.cos(a)*(280+len),cy+Math.sin(a)*(300+len));ctx.stroke();}ctx.restore();
    }
    if(p.finished){panel(x,290,310,100);text(`第 ${p.rank} 名 · 完赛`,x+155,330,32,p.color,'center');text(`${p.finishTime.toFixed(2)} 秒`,x+155,365,22,'#fff','center');}
  });
  ctx.fillStyle='#ffffff55';ctx.fillRect(639,0,2,H);
  if(phase!=='ready') drawMap();
  if(phase!=='ready'){panel(545,12,190,38);text(`比赛 ${raceTime.toFixed(1)} s`,640,38,20,'#f4ddad','center');}
  if(phase==='ready'||paused||phase==='finished'){
    panel(330,247,620,207);
    text(phase==='ready'?'北京 CBD · 日落大奖赛':paused?'比赛暂停':'比赛结束',640,296,38,'#ffe0aa','center');
    text(phase==='ready'?`${readySelection===0?'▶ ':''}开始比赛  ·  A / Start / 空格 / Enter  ·  共 3 圈`:paused?'Start / P / Esc 继续':'A / Start / 空格 再赛一局',640,341,24,'#fff','center');
    text(phase==='ready'?`${readySelection===1?'▶ ':''}键位设置  ·  ↑↓ 选择，A / Enter 确认  ·  Y / K 直达`:'长按已绑定的重开键 0.7 秒重开',640,380,22,'#c2d2e9','center');
    text(phase==='ready'?'小米 / 盖世小鸡支持自动识别，也可手动选预设':'复位 / 暂停键可在开始页键位设置中修改',640,416,22,'#c2d2e9','center');
  }else if(phase==='countdown'){
    ctx.save();ctx.translate(640,345);const pulse=1+(countdown%1)*.18;ctx.scale(pulse,pulse);text(`${Math.ceil(countdown)}`,0,25,100,'#ffdfa1','center');ctx.restore();
  }else if(raceTime<1)text('GO!',640,325,72,'#6cffe2','center');
  if(restartHold>0){panel(465,460,350,28);ctx.fillStyle='#ffa06c';ctx.fillRect(465,460,350*Math.min(1,restartHold/.7),28);}
  text(DATA.attribution,1244,681,20,'#c5d1e5','right');
}
function render(dt){
  resize();visualTime+=dt;
  players.forEach(p=>{
    p.mesh.position.copy(p.pos);p.mesh.position.y+=.22;p.mesh.rotation.y=p.yaw;p.exhaust.visible=p.boosting&&!paused&&phase==='racing';
    const active=!paused&&phase==='racing';
    const turn=THREE.MathUtils.clamp(THREE.MathUtils.euclideanModulo(p.yaw-p.visualYaw+Math.PI,Math.PI*2)-Math.PI,-.05,.05);p.visualYaw=p.yaw;
    p.wheels.forEach(w=>{if(active)w.wheel.rotateY(p.speed*dt/.62);w.pivot.rotation.y=w.front?THREE.MathUtils.clamp(turn/Math.max(dt,.001)*.22,-.4,.4):0;});
    const braking=active&&controls(p.id).brake>0;p.brakeLights.forEach(s=>{s.material.opacity=braking?.95:.25;s.scale.setScalar(braking?2.8:1.7);});
    p.flames.forEach((s,i)=>s.scale.y=2.5+Math.sin(visualTime*35+i)*.7);
    const forward=new THREE.Vector3(Math.sin(p.yaw),0,Math.cos(p.yaw));
    const c=cameras[p.id];
    if(phase==='ready'){
      const start=checkpoints[0], f=start.forward;
      c.position.copy(start.point).addScaledVector(f,-46); c.position.y=25;
      c.lookAt(start.point.clone().addScaledVector(f,18).setY(5)); c.fov=58; c.updateProjectionMatrix();
    }else{
      const target=p.pos.clone().addScaledVector(forward,-18-Math.abs(p.speed)*.065);target.y=8.5;
      c.position.lerp(target,1-Math.exp(-4*dt));
      const fov=62+Math.min(Math.abs(p.speed)/100,1)*10;c.fov=THREE.MathUtils.lerp(c.fov,fov,1-Math.exp(-3*dt));c.updateProjectionMatrix();
    }
    if(p.boosting&&active){c.position.x+=Math.sin(visualTime*47+p.id)*.035;c.position.y+=Math.sin(visualTime*53)*.025;}
    if(phase!=='ready'){const look=p.pos.clone().addScaledVector(forward,12);look.x+=forward.z*turn*80;look.z-=forward.x*turn*80;look.y=2;c.lookAt(look);}
  });
  statusEl.textContent=`1P ${Pad.connected?'● 手柄1':'○ WASD'}　｜　2P ${Pads[1].connected?'● 手柄2':'○ 方向键'}`;
  renderer.setScissorTest(true);
  for(let i=0;i<2;i++){
    const width=i?pixelWidth-Math.floor(pixelWidth/2):Math.floor(pixelWidth/2),x=i?Math.floor(pixelWidth/2):0;
    renderer.setViewport(x,0,width,pixelHeight);renderer.setScissor(x,0,width,pixelHeight);
    // Target gates are highlighted for each player's own viewport.
    checkpoints.forEach((cp,index)=>cp.bars.forEach(m=>{m.material=material(index===players[i].next?0x72ffcd:0x506579,index===players[i].next);}));
    art.update(visualTime,cameras[i]);renderer.render(scene,cameras[i]);
  }
  renderer.setScissorTest(false);document.getElementById('help').style.display=phase==='ready'&&!settings.open?'flex':'none';drawHUD();
}
function loop(now){
  Pad.update(); // Exactly one shared update per frame, before reading either pad.
  requestAnimationFrame(loop);
  const dt=Math.min(.05,Math.max(.001,(now-last)/1000));last=now;
  const blocked=settings.update(keys,pressed);
  const start=Pads.some(p=>p.justPressed('start'));
  const accept=Pads.some(p=>p.justPressed('a'))||pressed.has('Space')||pressed.has('Enter');
  if(!blocked){
    if(phase==='ready'){
      if(pressed.has('ArrowUp')||pressed.has('ArrowDown')||Pads.some(p=>(p.dir.up||p.dir.down)&&!p._menuVertical))readySelection=1-readySelection;
      if(pressed.has('KeyK')||Pads.some(p=>p.justPressed('y'))||readySelection===1&&accept)settings.show(keys);
      else if(start||accept)resetRace();
    }else if(phase==='finished'&&(start||accept))resetRace();
    else if((phase==='racing'||phase==='countdown')&&(start||[0,1].some(i=>settings.action(i,'pause',pressed))))paused=!paused;
    const restartHeld=[0,1].some(i=>settings.action(i,'restart',keys)||Pads[i].held('b'));
    if(!restartHeld){restartHold=0;restartLatched=false;}
    else if(!restartLatched)restartHold+=dt;
    if(restartHold>=.7){resetRace();restartLatched=true;}
  }
  Pads.forEach(p=>p._menuVertical=p.dir.up||p.dir.down);
  if(!paused&&!blocked&&!settings.open){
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
