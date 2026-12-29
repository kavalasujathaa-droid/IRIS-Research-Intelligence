import React,{useEffect,useRef,useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {Network} from 'lucide-react';

const colors=[0x194633,0x284b60,0xb89b64,0x315b4c];
function colorFor(node){let h=0;for(const c of String(node.type||node.id)){h=(h*31+c.charCodeAt(0))>>>0;}return colors[h%colors.length];}
function layout(nodes,edges){
  const points=new Map();
  if(nodes.length===1){points.set(nodes[0].id,new THREE.Vector3());return points;}
  if(nodes.length===2){points.set(nodes[0].id,new THREE.Vector3(-1.55,0.1,0));points.set(nodes[1].id,new THREE.Vector3(1.55,0.1,0));return points;}
  const radius=Math.max(2,Math.sqrt(nodes.length)*0.65);
  nodes.forEach((n,i)=>{const y=1-2*(i+0.5)/nodes.length;const r=Math.sqrt(1-y*y),angle=i*2.399963;points.set(n.id,new THREE.Vector3(Math.cos(angle)*r*radius,y*radius,Math.sin(angle)*r*radius));});
  for(let step=0;step<55;step++){
    const f=nodes.map(()=>new THREE.Vector3());
    for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
      const d=points.get(nodes[i].id).clone().sub(points.get(nodes[j].id));const ds=Math.max(d.lengthSq(),0.1);d.normalize().multiplyScalar(0.28/ds);f[i].add(d);f[j].sub(d);
    }
    const index=new Map(nodes.map((n,i)=>[n.id,i]));
    for(const e of edges){const a=index.get(e.source),b=index.get(e.target);if(a===undefined||b===undefined||a===b)continue;const d=points.get(e.target).clone().sub(points.get(e.source));const len=d.length();d.normalize().multiplyScalar((len-1.7)*0.035);f[a].add(d);f[b].sub(d);}
    nodes.forEach((n,i)=>{const p=points.get(n.id);p.add(f[i].clampLength(0,0.16)).multiplyScalar(0.998);});
  }
  return points;
}
export default function Scene3D({hero=false,data,selectedId,onSelect,controlsRef}){
  const host=useRef(null),selected=useRef(selectedId),select=useRef(onSelect),[failed,setFailed]=useState(false);
  selected.current=selectedId;select.current=onSelect;
  useEffect(()=>{
    const el=host.current;if(!el)return;
    let renderer,envTarget,orbit,observer,frame,disposed=false;
    let clearContext=()=>{},clearPointer=()=>{};
    const scene=new THREE.Scene();
    const labels=[],meshes=[],geometries=new Set(),materials=new Set();
    let camera;
    function cleanup(){
      disposed=true;cancelAnimationFrame(frame);observer?.disconnect();orbit?.dispose();clearContext();clearPointer();
      scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material){for(const m of [].concat(o.material))materials.add(m);}});
      geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());envTarget?.dispose();renderer?.dispose();renderer?.domElement.remove();labels.forEach(l=>l.element.remove());if(controlsRef)controlsRef.current=null;
    }
    try{
      renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});
      renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));
      renderer.setClearColor(0x000000,0);renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=0.96;
      el.append(renderer.domElement);renderer.domElement.setAttribute('aria-hidden','true');
      const onLost=e=>{e.preventDefault();setFailed(true);cancelAnimationFrame(frame);};renderer.domElement.addEventListener('webglcontextlost',onLost);clearContext=()=>renderer.domElement.removeEventListener('webglcontextlost',onLost);
      const pmrem=new THREE.PMREMGenerator(renderer), room=new RoomEnvironment();
      envTarget=pmrem.fromScene(room,0.04);scene.environment=envTarget.texture;scene.environmentIntensity=0.60;room.dispose();pmrem.dispose();
      camera=new THREE.PerspectiveCamera(40,1,0.1,500);
      const key=new THREE.DirectionalLight(0xffe8bb,2.2);key.position.set(-4,5,5);scene.add(key,new THREE.AmbientLight(0xffffff,0.36));
      const fill=new THREE.PointLight(0x8fb9a5,6,15);fill.position.set(4,2,2);scene.add(fill);
      const group=new THREE.Group();scene.add(group);
      const gold=new THREE.MeshStandardMaterial({color:0xbda16a,metalness:0.82,roughness:0.28});
      const linkMat=new THREE.MeshStandardMaterial({color:0xbca270,metalness:0.56,roughness:0.35,transparent:!hero,opacity:hero?1:0.85});
      const sphereGeom=new THREE.SphereGeometry(1,36,24);
      function sphere(position,r,color,metalness=0.36){
        let material=color===0xbda16a?gold:new THREE.MeshPhysicalMaterial({color,metalness,roughness:0.23,clearcoat:0.45,clearcoatRoughness:0.16});
        const mesh=new THREE.Mesh(sphereGeom,material);mesh.scale.setScalar(r);mesh.position.copy(position);group.add(mesh);return mesh;
      }
      function link(a,b,r=0.025){const d=b.clone().sub(a);if(d.length()<0.0001)return;const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,d.length(),8),linkMat);m.position.copy(a).add(b).multiplyScalar(0.5);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());group.add(m);}
      function label(text,position,className,offset=0){const elLabel=window.document.createElement('span');elLabel.className='scene-label '+className;elLabel.textContent=text;el.append(elLabel);labels.push({element:elLabel,position:position.clone(),offset});}
      let initialDistance=7.8,center=new THREE.Vector3(0,0.35,0);
      if(hero){
        const a=new THREE.Vector3(-0.95,0.42,0.15),b=new THREE.Vector3(0.7,1.8,-0.18),c=new THREE.Vector3(1.3,-0.28,0.26);
        sphere(a,0.8,0x124b32,0.42);sphere(b,0.57,0xbda16a);sphere(c,0.58,0x284f62,0.5);link(a,b,0.034);link(b,c,0.034);link(a,c,0.034);
        const stone=new THREE.MeshStandardMaterial({color:0x12251b,roughness:0.78,metalness:0.12});
        const base=new THREE.Mesh(new THREE.CylinderGeometry(1.75,1.8,0.27,96),stone);base.position.y=-1.14;scene.add(base);
        const rim=new THREE.Mesh(new THREE.TorusGeometry(1.745,0.009,8,96),gold);rim.rotation.x=Math.PI/2;rim.position.y=-1.002;scene.add(rim);
        camera.position.set(0,1.45,7.8);camera.lookAt(center);
      }else{
        const nodes=data?.nodes||[],edges=data?.edges||[],positions=layout(nodes,edges),size=nodes.length<=2?0.83:nodes.length<=12?0.39:0.22;
        for(const n of nodes){const p=positions.get(n.id),mesh=sphere(p,size,colorFor(n));mesh.userData.node=n;meshes.push(mesh);if(nodes.length<=30)label(n.label||n.id,p,'node-label',0);}
        for(const e of edges){const a=positions.get(e.source),b=positions.get(e.target);if(!a||!b)continue;link(a,b,nodes.length<=2?0.035:0.016);if(edges.length<=12&&e.source!==e.target)label(e.label||e.kind||'',a.clone().add(b).multiplyScalar(0.5),'edge-label',0);}
        const maxRadius=Math.max(2,...[...positions.values()].map(p=>p.length()+size));initialDistance=Math.max(7.8,maxRadius*3.8);center=new THREE.Vector3();
        camera.position.set(0,maxRadius*0.32,initialDistance);
        const grid=new THREE.GridHelper(Math.max(14,maxRadius*5),36,0x37564a,0x233b32);grid.position.y=-maxRadius*0.75-0.25;grid.material.transparent=true;grid.material.opacity=0.45;scene.add(grid);
        orbit=new OrbitControls(camera,renderer.domElement);orbit.target.copy(center);orbit.enableDamping=true;orbit.dampingFactor=0.08;orbit.minDistance=0.8;orbit.maxDistance=initialDistance*4;orbit.update();orbit.saveState();
        if(controlsRef)controlsRef.current={zoomIn:()=>{camera.position.sub(orbit.target).multiplyScalar(.82).add(orbit.target);orbit.update();},zoomOut:()=>{camera.position.sub(orbit.target).multiplyScalar(1.22).add(orbit.target);orbit.update();},fit:()=>orbit.reset()};
        const pointer=new THREE.Vector2(),ray=new THREE.Raycaster();let start=null;
        const down=e=>{start=[e.clientX,e.clientY];};
        const up=e=>{if(!start||Math.hypot(e.clientX-start[0],e.clientY-start[1])>5){start=null;return;}start=null;const r=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(pointer,camera);const hits=ray.intersectObjects(meshes,false);if(hits.length)select.current?.(hits[0].object.userData.node.id);};
        renderer.domElement.addEventListener('pointerdown',down);renderer.domElement.addEventListener('pointerup',up);clearPointer=()=>{renderer.domElement.removeEventListener('pointerdown',down);renderer.domElement.removeEventListener('pointerup',up);};
      }
      const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
      function draw(){
        if(disposed)return;
        orbit?.update();
        for(const mesh of meshes){const active=mesh.userData.node.id===selected.current;mesh.material.emissive?.setHex(active?0x73572c:0x000000);mesh.material.emissiveIntensity=active?0.43:0;}
        renderer.render(scene,camera);
        for(const l of labels){const v=l.position.clone().project(camera);l.element.style.display=v.z>1||v.z<-1||Math.abs(v.x)>1||Math.abs(v.y)>1?'none':'';l.element.style.left=(v.x*0.5+0.5)*el.clientWidth+'px';l.element.style.top=(-v.y*0.5+0.5)*el.clientHeight+l.offset+'px';}
      }
      function resize(){if(!el.clientWidth||!el.clientHeight)return;camera.aspect=el.clientWidth/el.clientHeight;camera.updateProjectionMatrix();if(hero){camera.position.z=7.8*Math.max(1,1.05/camera.aspect);camera.lookAt(center);}renderer.setSize(el.clientWidth,el.clientHeight);draw();}
      observer=new ResizeObserver(resize);observer.observe(el);resize();
      function tick(t){if(hero&&!reduce)group.rotation.y=Math.sin(t*0.00048)*0.24;draw();frame=requestAnimationFrame(tick);}
      if(!hero||!reduce)frame=requestAnimationFrame(tick);
    }catch(e){cleanup();setFailed(true);return;}
    return cleanup;
  },[hero,data,controlsRef]);
  return <div className={hero?'scene hero-scene':'scene graph-scene'} ref={host} aria-label={hero?undefined:'Interactive 3D knowledge graph'} aria-hidden={hero||undefined}>{failed&&<div className="scene-fallback"><Network size={64} strokeWidth={1}/>{!hero&&<p>3D rendering unavailable. Use the node and relationship lists.</p>}</div>}</div>;
}
