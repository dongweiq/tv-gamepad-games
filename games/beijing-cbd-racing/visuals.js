import * as THREE from './lib/three.module.min.js';

// All art is generated locally. The visual clock never changes the sunset lighting.
export function createVisuals(scene, renderer) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = false;
  scene.fog = new THREE.Fog(0x9a929d, 350, 2400);
  scene.add(new THREE.HemisphereLight(0x8d9ee8, 0x26202c, 2.1));
  const sun = new THREE.DirectionalLight(0xffb16d, 3.2);
  sun.position.set(-900, 230, -500); scene.add(sun);
  function texture(w, h, paint, repeat = false, color = true) {
    const c = document.createElement('canvas'); c.width=w; c.height=h;
    paint(c.getContext('2d'),w,h);
    const t=new THREE.CanvasTexture(c);
    if(color)t.colorSpace=THREE.SRGBColorSpace;
    if(repeat){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;}
    return t;
  }
  const hash=n=>{const v=Math.sin(n*127.1+311.7)*43758.5453;return v-Math.floor(v);};
  const glow=texture(128,128,(c,w,h)=>{const g=c.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'#fff');g.addColorStop(.16,'#fff9');g.addColorStop(1,'#fff0');c.fillStyle=g;c.fillRect(0,0,w,h);});
  const shadow=texture(128,128,(c,w,h)=>{const g=c.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'#000b');g.addColorStop(.5,'#0007');g.addColorStop(1,'#0000');c.fillStyle=g;c.fillRect(0,0,w,h);});
  const headlight=texture(128,256,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#fff8dcaa');g.addColorStop(.2,'#ffe8b866');g.addColorStop(1,'#fff0');c.fillStyle=g;
    c.beginPath();c.moveTo(w*.4,0);c.lineTo(w*.6,0);c.lineTo(w,h);c.lineTo(0,h);c.closePath();c.fill();
  });
  function sprite(parent,x,y,z,size,color=0xffc280,opacity=.6){
    const m=new THREE.SpriteMaterial({map:glow,color,transparent:true,opacity,depthWrite:false,blending:THREE.AdditiveBlending});
    const s=new THREE.Sprite(m);s.position.set(x,y,z);s.scale.set(size,size,1);parent.add(s);return s;
  }
  function patch(parent,x,y,z,w,d,map,color=0xffffff,opacity=1){
    const m=new THREE.Mesh(new THREE.PlaneGeometry(w,d),new THREE.MeshBasicMaterial({map,color,transparent:true,opacity,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));
    m.rotation.x=-Math.PI/2;m.position.set(x,y,z);parent.add(m);return m;
  }
  const sky=new THREE.Mesh(new THREE.SphereGeometry(4800,40,20),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,uniforms:{},
    vertexShader:'varying vec3 vDir; void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:`varying vec3 vDir; void main(){vec3 d=normalize(vDir);float h=max(d.y,0.0);vec3 col=mix(vec3(.95,.42,.29),vec3(.11,.16,.35),smoothstep(0.,.72,h));col=mix(vec3(.61,.57,.63),col,smoothstep(-.09,.08,d.y));float s=max(dot(d,normalize(vec3(-.87,.16,-.48))),0.);col+=vec3(1.,.53,.20)*pow(s,32.)*.6+vec3(1.,.83,.5)*pow(s,1800.)*2.;gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`
  }));sky.frustumCulled=false;scene.add(sky);
  // A broad westward sunset halo remains visible from both the title and
  // split race cameras, while the shader keeps the actual sun disk subtle.
  const sunHalo=sprite(scene,-2900,720,-1650,520,0xffb06e,.18);
  // A small local cubemap gives glass and metallic paint something to reflect.
  const envFaces=Array.from({length:6},(_,i)=>texture(128,128,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#8799c4');g.addColorStop(.55,'#dfab89');g.addColorStop(1,'#282936');c.fillStyle=g;c.fillRect(0,0,w,h);
    if(i===1||i===4){c.fillStyle='#fff0ce';c.fillRect(18,20,16,72);}
  }).image);
  const environment=new THREE.CubeTexture(envFaces);environment.colorSpace=THREE.SRGBColorSpace;environment.needsUpdate=true;scene.environment=environment;
  const ridge=[];
  for(let i=0;i<64;i++){
    const a=i/64*Math.PI*2,b=(i+1)/64*Math.PI*2,r=3300;
    const p=[Math.cos(a)*r,-20,Math.sin(a)*r],q=[Math.cos(b)*r,-20,Math.sin(b)*r];
    const top=[q[0],75+hash(i+80)*110,q[2]],prev=[p[0],75+hash(i+79)*110,p[2]];
    ridge.push(...p,...q,...top,...p,...top,...prev);
  }
  const ridgeGeometry=new THREE.BufferGeometry();ridgeGeometry.setAttribute('position',new THREE.Float32BufferAttribute(ridge,3));
  scene.add(new THREE.Mesh(ridgeGeometry,new THREE.MeshBasicMaterial({color:0x777d91,side:THREE.DoubleSide,fog:false})));
  const cloudMap=texture(512,128,(c,w,h)=>{c.clearRect(0,0,w,h);for(let i=0;i<70;i++){const x=hash(i)*w,y=35+hash(i+80)*60,r=12+hash(i+170)*55;const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'#ffd1b331');g.addColorStop(1,'#b8b5d000');c.fillStyle=g;c.fillRect(0,0,w,h);}});
  const clouds=[];
  for(let i=0;i<3;i++){const m=new THREE.Mesh(new THREE.PlaneGeometry(3600,600),new THREE.MeshBasicMaterial({map:cloudMap,transparent:true,opacity:.6,depthWrite:false,side:THREE.DoubleSide,fog:false}));m.position.set(-600+i*350,550+i*230,-1700-i*350);m.rotation.x=-.18;scene.add(m);clouds.push(m);}
  const facades=[];
  for(let type=0;type<4;type++){
    const paint=(lit)=>(c,w,h)=>{
      c.fillStyle=lit?'#000':['#172936','#35404a','#343c48','#182937'][type];c.fillRect(0,0,w,h);
      for(let row=0;row<16;row++)for(let col=0;col<8;col++){
        const on=hash(row*19+col+type*277)>.56;
        c.fillStyle=lit?(on?(hash(row+col*17)>.4?'#f3bf75':'#b6d9ed'):'#000'):(on?'#53616a':'#233844');
        const gap=type===1?5:2;c.fillRect(col*32+gap,row*32+3,32-gap*2,25);
        if(!lit){c.fillStyle=type===2?'#78818a':'#62727b';c.fillRect(col*32,row*32,type===2?3:1,32);c.fillStyle='#111e2a';c.fillRect(col*32,row*32+29,32,3);}
      }
      if(type===3&&!lit){c.strokeStyle='#9aa7aa';c.lineWidth=3;for(let y=-256;y<512;y+=128){c.beginPath();c.moveTo(0,y);c.lineTo(256,y+256);c.moveTo(256,y);c.lineTo(0,y+256);c.stroke();}}
    };
    facades.push(new THREE.MeshStandardMaterial({map:texture(256,512,paint(false),true),emissiveMap:texture(256,512,paint(true),true),emissive:0xffffff,emissiveIntensity:.65,roughness:type===1?.78:.32,metalness:type===1?.15:.6,vertexColors:true,side:THREE.DoubleSide}));
  }
  function noise(base,blocks=false){return texture(256,256,(c,w,h)=>{c.fillStyle=base;c.fillRect(0,0,w,h);for(let i=0;i<9500;i++){const v=hash(i)*80;c.fillStyle=`rgba(${v+90},${v+96},${v+108},.09)`;c.fillRect(hash(i+91)*w,hash(i+900)*h,1,1);}if(blocks){c.strokeStyle='#626b7520';c.lineWidth=3;for(let x=0;x<256;x+=64)c.strokeRect(x,0,62,256);}},true);}
  const asphalt=new THREE.MeshStandardMaterial({map:noise('#252b34'),roughness:.96,side:THREE.DoubleSide});
  // Keep the city ground dark and lightly noisy; block outlines read as a
  // parking-lot grid on a large TV.
  const ground=new THREE.MeshStandardMaterial({map:noise('#242b30'),roughness:1});ground.map.repeat.set(180,180);
  const roof=new THREE.MeshStandardMaterial({color:0x202937,roughness:.88,side:THREE.DoubleSide});
  const labels=[],beacons=[];
  function label(text,x,y,z,width=18){
    const map=texture(512,96,c=>{c.fillStyle='#0b1927e8';c.beginPath();c.roundRect(2,2,508,92,22);c.fill();c.strokeStyle='#bdd8df88';c.lineWidth=2;c.stroke();c.fillStyle='#ffcc83';c.beginPath();c.arc(32,48,8,0,Math.PI*2);c.fill();c.fillStyle='#fff';c.font='bold 40px "Microsoft YaHei",sans-serif';c.textAlign='center';c.fillText(text,274,63);});
    const s=new THREE.Sprite(new THREE.SpriteMaterial({map,transparent:true,depthWrite:false}));s.position.set(x,y,z);s.scale.set(width,width*96/512,1);scene.add(s);labels.push(s);return s;
  }
  function beacon(x,y,z){const s=sprite(scene,x,y,z,7,0xff252a,.8);beacons.push(s);}
  function mappedMesh(positions,uv,colors,mat){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));if(colors)g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.computeVertexNormals();g.computeBoundingSphere();const m=new THREE.Mesh(g,mat);scene.add(m);return m;}
  function uvFor(positions,wall=false){const uv=[];for(let i=0;i<positions.length;i+=9){const dx=positions[i+3]-positions[i],dz=positions[i+5]-positions[i+2];const alongX=Math.abs(dx)>Math.abs(dz);for(let j=0;j<9;j+=3)uv.push((wall?(alongX?positions[i+j]:positions[i+j+2]):positions[i+j])/24,(wall?positions[i+j+1]:positions[i+j+2])/(wall?48:24));}return uv;}
  function banner(text,parent,w,h){const map=texture(1024,128,c=>{c.fillStyle='#12314a';c.fillRect(0,0,1024,128);c.fillStyle='#d7a96d';c.fillRect(0,0,12,128);c.fillRect(1012,0,12,128);c.font='bold 68px "Microsoft YaHei",sans-serif';c.textAlign='center';c.fillStyle='#ffe2ad';c.fillText(text,512,88);});const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshStandardMaterial({map,roughness:.72,metalness:.05,side:THREE.FrontSide}));m.rotation.y=Math.PI;m.position.z=-.05;parent.add(m);const back=new THREE.Mesh(new THREE.PlaneGeometry(w,h),m.material);back.position.z=.05;parent.add(back);return m;}
  function trees(points){
    const trunk=new THREE.InstancedMesh(new THREE.CylinderGeometry(.35,.5,5,5),new THREE.MeshStandardMaterial({color:0x453b35}),points.length);
    const leaves=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshStandardMaterial({color:0x284b38,roughness:1}),points.length*3);const d=new THREE.Object3D();
    points.forEach((p,i)=>{const size=.78+hash(i*3+7)*.5;d.position.set(p.x,2.5,p.z);d.scale.set(.85+hash(i+41)*.25,.9+hash(i+53)*.2,.85+hash(i+67)*.25);d.updateMatrix();trunk.setMatrixAt(i,d.matrix);for(let j=0;j<3;j++){const layer=size*(1-j*.16);d.position.set(p.x+(hash(i*11+j)-.5)*1.4,5+j*1.8+hash(i+j)*.45,p.z+(hash(i*13+j)-.5)*1.4);d.scale.set(3*layer,2.5*layer,3*layer);d.updateMatrix();leaves.setMatrixAt(i*3+j,d.matrix);leaves.setColorAt(i*3+j,new THREE.Color().setHSL(.30+hash(i*5)*.09,.28,.12+hash(i*19)*.12));}});scene.add(trunk,leaves);
  }
  return {facades,asphalt,ground,roof,glow,shadow,headlight,sprite,patch,label,beacon,mappedMesh,uvFor,banner,trees,texture,
    update(time,camera){sky.position.copy(camera.position);sunHalo.position.set(camera.position.x-2900,720,camera.position.z-1650);sunHalo.material.opacity=.14+.04*Math.sin(time*.3);clouds.forEach((m,i)=>m.position.x=-600+i*350+Math.sin(time*.009+i)*100);beacons.forEach((s,i)=>s.material.opacity=.2+.8*Math.pow(Math.max(0,Math.sin(time*2.5+i)),4));labels.forEach(s=>s.material.opacity=1-THREE.MathUtils.smoothstep(s.position.distanceTo(camera.position),220,750));}
  };
}
