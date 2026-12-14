import * as THREE from 'three';
import { GLTFLoader } from './GLTFLoader.js';

// Optional licensed environment models load after the procedural world. If an
// external file fails, the existing procedural vegetation remains untouched.
const ASSET_ROOT = './assets/external/';

function prepareModel(root, { castShadow = false, receiveShadow = true } = {}) {
  root.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = castShadow; object.receiveShadow = receiveShadow; object.frustumCulled = true;
    if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach((m) => { m.side = THREE.DoubleSide; m.needsUpdate = true; });
  });
  return root;
}
function fitToHeight(root, height) {
  root.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  root.scale.multiplyScalar(height / Math.max(size.x,size.y,size.z,0.001));
  root.updateMatrixWorld(true);
  root.position.y -= new THREE.Box3().setFromObject(root).min.y;
  return root;
}
function load(loader,path) { return new Promise((resolve,reject)=>loader.load(path,resolve,undefined,reject)); }
function extractNamedObjects(root, pattern) {
  const found=[];
  root.updateWorldMatrix(true,true);
  root.traverse((object)=>{
    if(object===root || !pattern.test(object.name||"")) return;
    // Keep child/mesh-local transforms and materials, but discard the source
    // pack's inherited world rotation. Vegetation must be Y-up in the game.
    const clone=object.clone(true);
    clone.position.set(0,0,0);
    clone.rotation.set(0,0,0);
    clone.quaternion.identity();
    clone.scale.set(1,1,1);
    clone.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(clone);
    if(!Number.isFinite(bounds.min.y)||!Number.isFinite(bounds.max.y)) return;
    const center=bounds.getCenter(new THREE.Vector3());
    clone.position.set(-center.x,-bounds.min.y,-center.z);
    clone.updateMatrixWorld(true);
    found.push(clone);
  });
  return found;
}
function seeded(index,salt=1) { const v=Math.sin(index*127.1+salt*311.7)*43758.5453; return v-Math.floor(v); }
function pointInPolygon(x,z,polygon) {
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const [xi,zi]=polygon[i],[xj,zj]=polygon[j];
    if(((zi>z)!==(zj>z)) && x<(xj-xi)*(z-zi)/((zj-zi)||1e-6)+xi) inside=!inside;
  }
  return inside;
}
function isVegetationClearance(x,z) {
  // Keep Foosha, Gray Terminal, Goa, roads and dock approaches readable.
  if(Math.hypot(x,z+75)<67) return false;
  if(x>-48&&x<48&&z>-55&&z<48) return false;
  if(x>-16&&x<16&&z>35&&z<92) return false;
  if(x>82&&x<183&&z>-220&&z<-88) return false;
  if(x<-180&&x<-95&&z>-145&&z<-60) return false;
  if(Math.abs(x)<8&&z>-390&&z<-300) return false;
  return true;
}
function sampleIslandSites(dawn,count,salt) {
  const polygon=dawn?.polygon;
  if(!polygon?.length) return [];
  const sites=[];
  for(let i=0;i<count*30 && sites.length<count;i++){
    const x=-222+seeded(i,salt)*444;
    const z=-382+seeded(i,salt+17)*430;
    if(!pointInPolygon(x,z,polygon)||!isVegetationClearance(x,z)) continue;
    sites.push({x,z,scale:seeded(i,salt+29),yaw:seeded(i,salt+43)*Math.PI*2});
  }
  return sites;
}

function loadTexture(loader, name, color = false, repeatX = 2, repeatY = 1) {
  return new Promise((resolve) => loader.load(ASSET_ROOT + 'low-poly-forest-tree-pack/textures/' + name, (texture) => {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.anisotropy = 4;
    if (color) texture.colorSpace = THREE.SRGBColorSpace;
    resolve(texture);
  }, undefined, (error) => { console.warn('Forest texture failed:', name, error); resolve(null); }));
}
function makeWindMaterial(material, strength) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uForestWindTime = { value: 0 };
    material.userData.windUniform = shader.uniforms.uForestWindTime;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uForestWindTime;');
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfloat forestWave = sin(uForestWindTime * 1.35 + position.y * 0.31 + position.x * 0.17);\ntransformed.x += forestWave * max(position.y, 0.0) * ' + strength.toFixed(4) + ';\ntransformed.z += cos(uForestWindTime * 0.92 + position.y * 0.23) * max(position.y, 0.0) * ' + (strength * 0.42).toFixed(4) + ';');
  };
  material.customProgramCacheKey = function(){ return 'forest-wind-' + strength; };
  return material;
}
function taperedSegment(a,b,rA,rB,material,radial) {
  const direction=new THREE.Vector3().subVectors(b,a), length=direction.length();
  const mesh=new THREE.Mesh(new THREE.CylinderGeometry(rB,rA,length,radial||7,1,false),material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize());
  return mesh;
}
function appendBranch(group,points,radius,material) {
  const curve=new THREE.CatmullRomCurve3(points),steps=9;
  let prev=curve.getPoint(0),prevR=radius;
  for(let i=1;i<=steps;i++){
    const t=i/steps,point=curve.getPoint(t),r=radius*Math.pow(1-t,.82)+radius*.045;
    const mesh=taperedSegment(prev,point,prevR,r,material,7);
    mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
    prev=point;prevR=r;
  }
}
function mergeMeshes(meshes) {
  const p=[],n=[],uv=[],idx=[];let offset=0;
  meshes.forEach(mesh=>{
    mesh.updateMatrix();const g=mesh.geometry.clone();g.applyMatrix4(mesh.matrix);
    const pa=g.getAttribute('position'),na=g.getAttribute('normal'),ua=g.getAttribute('uv');
    for(let i=0;i<pa.count;i++){
      p.push(pa.getX(i),pa.getY(i),pa.getZ(i));
      if(na)n.push(na.getX(i),na.getY(i),na.getZ(i));
      if(ua)uv.push(ua.getX(i),ua.getY(i));
    }
    if(g.index){for(let i=0;i<g.index.count;i++)idx.push(g.index.getX(i)+offset);}
    else{for(let i=0;i<pa.count;i++)idx.push(i+offset);}
    offset+=pa.count;g.dispose();
  });
  const out=new THREE.BufferGeometry();
  out.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  if(n.length)out.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
  if(uv.length)out.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  out.setIndex(idx);out.computeBoundingSphere();return out;
}
function createTreeVariant(v,materials) {
  const height=[8.2,10.4,9.3,12.2,15.5][v],width=[3.2,4.0,5.0,3.8,6.2][v],base=[.34,.43,.48,.52,.78][v];
  const trunk=[],branches=[],leaves=[];
  const trunkCurve=[new THREE.Vector3(0,0,0),new THREE.Vector3(.06,height*.24,-.035),new THREE.Vector3(-.1,height*.53,.07),new THREE.Vector3(.12,height*.78,.04),new THREE.Vector3(.08,height,.12)];
  const tg=new THREE.Group();appendBranch(tg,trunkCurve,base,materials.trunk);trunk.push(...tg.children);
  const bg=new THREE.Group();
  for(let r=0;r<5;r++){
    const angle=r/5*Math.PI*2+v*.37;
    const tip=new THREE.Vector3(Math.cos(angle)*base*3,.05,Math.sin(angle)*base*3);
    const root=new THREE.Vector3(Math.cos(angle)*base*1.2,base*.8,Math.sin(angle)*base*1.2);
    bg.add(taperedSegment(tip,root,base*.1,base*.48,materials.trunk,7));
  }
  const anchors=[];
  const primary=4+(v%2);
  for(let p=0;p<primary;p++){
    const angle=p/primary*Math.PI*2+v*.61;
    const y=height*(.42+(p%3)*.105),reach=width*(.72+((p+v)%3)*.13);
    const start=new THREE.Vector3(Math.sin(p*.8)*.1,y,Math.cos(p*.7)*.1);
    const mid=new THREE.Vector3(Math.cos(angle)*reach*.52,y+height*.13,Math.sin(angle)*reach*.52);
    const end=new THREE.Vector3(Math.cos(angle)*reach,y+height*(.19+(p%2)*.055),Math.sin(angle)*reach);
    appendBranch(bg,[start,mid,end],base*(.4-(p%2)*.045),materials.branchA);anchors.push(end);
    for(let q=0;q<2;q++){
      const fork=mid.clone().lerp(end,.38+q*.27),side=angle+(q===0?-.72:.72);
      const forkEnd=fork.clone().add(new THREE.Vector3(Math.cos(side)*reach*.34,height*.1,Math.sin(side)*reach*.34));
      appendBranch(bg,[fork,fork.clone().lerp(forkEnd,.5).add(new THREE.Vector3(0,height*.035,0)),forkEnd],base*.19,q?materials.branchB:materials.branchA);
      anchors.push(forkEnd);
    }
  }
  const lg=new THREE.Group();
  anchors.forEach((anchor,i)=>{
    const count=3+(i%3);
    for(let j=0;j<count;j++){
      const angle=j/count*Math.PI*2+i*1.73;
      const card=new THREE.Mesh(new THREE.PlaneGeometry(1.35+(j%2)*.42,.78+(i%2)*.28),materials.leaves);
      card.position.copy(anchor).add(new THREE.Vector3(Math.cos(angle)*.52,(j%2)*.18,Math.sin(angle)*.52));
      card.rotation.set(j%2?-.32:.28,angle,j%2?.18:-.18);
      card.scale.setScalar(.78+((i+j)%4)*.12);lg.add(card);
    }
  });
  return {trunk:mergeMeshes(trunk),branches:mergeMeshes(bg.children),leaves:mergeMeshes(lg.children)};
}
function pointInPolygon(x,z,polygon) {
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const [xi,zi]=polygon[i],[xj,zj]=polygon[j];
    if(((zi>z)!==(zj>z))&&x<(xj-xi)*(z-zi)/((zj-zi)||1e-6)+xi)inside=!inside;
  }
  return inside;
}
function isVegetationClearance(x,z) {
  if(Math.hypot(x,z)<62)return false;
  if(x>82&&x<183&&z>-220&&z<-88)return false;
  if(x<-180&&x<-95&&z>-145&&z<-60)return false;
  if(Math.abs(x)<9&&z>-390&&z<-300)return false;
  if(Math.abs(x+12)<8&&z>-210&&z<-70)return false;
  return true;
}
function sampleForestSites(dawn) {
  const polygon=dawn?.polygon||[],sites=[];let index=0;
  const groves=[[-164,-245,38,34,30],[-112,-292,42,38,34],[-48,-316,45,34,34],[28,-300,48,40,38],[104,-275,42,38,34],[166,-232,34,32,26],[-8,-224,34,26,26],[-184,-72,23,26,9],[190,-50,22,28,9],[-135,18,25,20,8],[142,20,25,22,8]];
  groves.forEach(([cx,cz,rx,rz,target])=>{
    let added=0;
    for(let attempt=0;attempt<target*24&&added<target;attempt++,index++){
      const angle=seeded(index,131)*Math.PI*2,radius=Math.sqrt(seeded(index,137));
      const x=cx+Math.cos(angle)*rx*radius,z=cz+Math.sin(angle)*rz*radius;
      if(!pointInPolygon(x,z,polygon)||!isVegetationClearance(x,z))continue;
      sites.push({x,z,scale:seeded(index,139),yaw:seeded(index,149)*Math.PI*2,variant:Math.floor(seeded(index,157)*5)});added++;
    }
  });
  for(let i=0;i<1800&&sites.length<235;i++){
    const x=-222+seeded(i,163)*444,z=-382+seeded(i,167)*430;
    if(!pointInPolygon(x,z,polygon)||!isVegetationClearance(x,z)||seeded(i,173)>.16)continue;
    sites.push({x,z,scale:seeded(i,179),yaw:seeded(i,181)*Math.PI*2,variant:Math.floor(seeded(i,191)*5)});
  }
  return sites;
}
async function buildForest(world,dawn) {
  const loader=new THREE.TextureLoader();
  const maps=await Promise.all([
    loadTexture(loader,'Tree_Trunk_01_baseColor.png',true,2,1),
    loadTexture(loader,'Tree_Trunk_01_normal.png',false,2,1),
    loadTexture(loader,'Tree_Trunk_01_metallicRoughness.png',false,2,1),
    loadTexture(loader,'Tree_Branches_01_baseColor.png',true,2,1),
    loadTexture(loader,'Tree_Branches_01_normal.png',false,2,1),
    loadTexture(loader,'Tree_Branches_02_baseColor.png',true,2,1),
    loadTexture(loader,'Tree_Branches_02_normal.png',false,2,1),
    loadTexture(loader,'Background_Tree_Atlas_baseColor.png',true,1,1)
  ]);
  const trunkMat=makeWindMaterial(new THREE.MeshStandardMaterial({map:maps[0],normalMap:maps[1],roughnessMap:maps[2],roughness:.92,metalness:0}),.0011);
  const branchA=makeWindMaterial(new THREE.MeshStandardMaterial({map:maps[3],normalMap:maps[4],roughness:.94,metalness:0}),.002);
  const branchB=makeWindMaterial(new THREE.MeshStandardMaterial({map:maps[5]||maps[3],normalMap:maps[6]||maps[4],roughness:.94,metalness:0}),.0021);
  const leafMat=makeWindMaterial(new THREE.MeshStandardMaterial({map:maps[7]||maps[3],alphaTest:.38,transparent:true,side:THREE.DoubleSide,roughness:.96,metalness:0,depthWrite:true}),.0048);
  const batches=[];
  for(let v=0;v<5;v++){
    const g=createTreeVariant(v,{trunk:trunkMat,branchA,branchB,leaves:leafMat});
    batches.push({
      trunk:new THREE.InstancedMesh(g.trunk,trunkMat,260),
      branches:new THREE.InstancedMesh(g.branches,branchA,260),
      leaves:new THREE.InstancedMesh(g.leaves,leafMat,260),
      count:0
    });
    g.trunk.dispose();g.branches.dispose();g.leaves.dispose();
  }
  const dummy=new THREE.Object3D(),sites=sampleForestSites(dawn);
  sites.forEach((site,index)=>{
    const batch=batches[site.variant];if(batch.count>=260)return;
    const pos=new THREE.Vector3(site.x,0,site.z),ground=world.getGroundHeightAt(pos,dawn)??dawn.groundY??2;
    let scale;
    if(index%97===0)scale=3.5+site.scale*2;
    else if(index%31===0)scale=1.8+site.scale*.7;
    else if(index%9===0)scale=.45+site.scale*.30;
    else scale=1+site.scale*.4;
    dummy.position.set(site.x,ground,site.z);
    dummy.rotation.set(0,site.yaw,0);
    dummy.scale.setScalar(scale);dummy.updateMatrix();
    [batch.trunk,batch.branches,batch.leaves].forEach(mesh=>{
      mesh.setMatrixAt(batch.count,dummy.matrix);
      const hue=0.27+(seeded(index,211)-0.5)*0.035;
      const saturation=0.22+seeded(index,223)*0.08;
      const lightness=0.34+seeded(index,227)*0.12;
      const tint=new THREE.Color().setHSL(hue,saturation,lightness);
      if(mesh===batch.trunk||mesh===batch.branches)tint.setHSL(0.075+seeded(index,229)*0.025,0.24,0.30+seeded(index,233)*0.10);
      mesh.setColorAt(batch.count,tint);
    });
    batch.count++;
  });
  batches.forEach(batch=>{
    [batch.trunk,batch.branches,batch.leaves].forEach(mesh=>{
      mesh.count=batch.count;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      mesh.castShadow=true;mesh.receiveShadow=true;world.scene.add(mesh);
    });
  });
  world.forestWindMaterials=[trunkMat,branchA,branchB,leafMat];
  world.forestTreeCount=sites.length;
  return sites.length;
}

export async function loadEnvironmentAssets(world) {
  const loader = new GLTFLoader();
  const report = { grass: 0, rocks: 0, trees: 0, plants: 0, waveMeshes: 0, fishReady: false };

  const jobs = await Promise.allSettled([
    load(loader, `${ASSET_ROOT}grass/scene.gltf`),
    load(loader, `${ASSET_ROOT}rock-game-assets/scene.gltf`),
    load(loader, `${ASSET_ROOT}low-poly-forest-tree-pack/scene.gltf`),
    load(loader, `${ASSET_ROOT}freshwater-grouper/scene.gltf`),
    load(loader, `${ASSET_ROOT}ocean-wave/scene.gltf`),
    load(loader, `${ASSET_ROOT}ocean-wave-maya/scene.gltf`),
    load(loader, `${ASSET_ROOT}psx-houses/scene.gltf`)
  ]);

  const [grassResult, rockResult, forestResult, fishResult, waveResult, mayaWaveResult, psxHousesResult] = jobs;
  const dawn = world.islands.find((island) => island.id === 'dawn-mainland');
  const anchor = dawn?.center || new THREE.Vector3(0, 0, -75);
  const anchorY = dawn?.groundY ?? 2.0;

  if (grassResult.status === 'fulfilled') {
    // One plant source consists of reeds + base meshes; clone only that plant.
    const plantSource = extractNamedObjects(grassResult.value.scene, /^Grass_Reeds_LOD0$/)[0];
    if (plantSource) {
      const sites=sampleIslandSites(dawn,110,7);
      sites.forEach((site)=>{
        const plant=prepareModel(plantSource.clone(true),{castShadow:false,receiveShadow:true});
        fitToHeight(plant,0.45+site.scale*2.15);
        plant.rotation.set(0,site.yaw,0);
        const groundY=world.getGroundHeightAt?.(new THREE.Vector3(site.x,0,site.z),dawn)??anchorY;
        plant.position.set(site.x,groundY+plant.position.y,site.z);
        world.scene.add(plant); report.plants++;
      });
    } else console.warn('Single grass plant node Grass_Reeds_LOD0 not found.');
  } else console.warn('Optional grass model could not load.',grassResult.reason);

  if (rockResult.status === 'fulfilled') {
    const rockSources=extractNamedObjects(rockResult.value.scene,/^Rock(?:s)?(?:[._ ]|$)/i);
    const sites=[[-174,-155],[-154,-92],[178,-128],[196,-58],[-185,28],[180,65],[-118,-320],[126,-330],[-136,-260],[148,-246],[-202,-205],[205,-180]];
    sites.forEach(([x,z],i)=>{
      if(!rockSources.length)return;
      const rock=prepareModel(rockSources[i%rockSources.length].clone(true),{castShadow:true,receiveShadow:true});
      fitToHeight(rock,2.8+seeded(i,31)*2.6);
      const wx=anchor.x+x,wz=anchor.z+z+75,gy=world.getGroundHeightAt?.(new THREE.Vector3(wx,0,wz),dawn)??anchorY;
      rock.position.x+=wx;rock.position.y+=gy;rock.position.z+=wz;rock.rotation.y=seeded(i,37)*Math.PI*2;
      world.scene.add(rock);report.rocks++;
    });
  } else console.warn('Optional rock model could not load.',rockResult.reason);

  // Instanced, branched trees with PBR bark and alpha-cutout leaf cards.
  if (dawn) report.trees = await buildForest(world, dawn);


  // One animated crest mesh adds a readable breaking-wave accent offshore.
  // The base ocean remains the primary water surface and continues its existing
  // procedural animation; this optional GLTF is deliberately kept to one copy.
  if (waveResult.status === 'fulfilled') {
    const waveScene = prepareModel(waveResult.value.scene, { castShadow: false, receiveShadow: false });
    waveScene.scale.setScalar(0.58);
    waveScene.position.set(720, 0.7, 520);
    waveScene.rotation.y = -0.42;
    waveScene.traverse((object) => {
      if (!object.isMesh) return;
      object.castShadow = false;
      object.receiveShadow = false;
      if (object.material) {
        object.material.transparent = true;
        object.material.depthWrite = false;
        object.material.side = THREE.DoubleSide;
      }
    });
    world.scene.add(waveScene);
    if (waveResult.value.animations?.length) {
      const mixer = new THREE.AnimationMixer(waveScene);
      const action = mixer.clipAction(waveResult.value.animations[0]);
      action.play();
      world.environmentMixers ||= [];
      world.environmentMixers.push(mixer);
    }
    report.waveMeshes++;
  } else {
    console.warn('Optional ocean-wave model could not load; procedural ocean waves remain active.', waveResult.reason);
  }

  // A second, larger animated breaker from the Maya wave pack. It is placed
  // farther offshore as a single accent; the procedural ocean remains primary.
  if (mayaWaveResult.status === 'fulfilled') {
    const mayaWave = prepareModel(mayaWaveResult.value.scene, { castShadow: false, receiveShadow: false });
    mayaWave.scale.setScalar(1.18);
    // Source mesh is authored in a Z-up orientation; rotate into Three.js Y-up.
    mayaWave.rotation.x = -Math.PI / 2;
    mayaWave.position.set(-760, 1.05, 500);
    mayaWave.rotation.z = 0.24;
    mayaWave.traverse((object) => {
      if (!object.isMesh) return;
      object.castShadow = false;
      object.receiveShadow = false;
      if (object.material) {
        object.material.transparent = true;
        object.material.depthWrite = false;
        object.material.side = THREE.DoubleSide;
      }
    });
    world.scene.add(mayaWave);
    if (mayaWaveResult.value.animations?.length) {
      const mixer = new THREE.AnimationMixer(mayaWave);
      mayaWaveResult.value.animations.forEach((clip) => mixer.clipAction(clip).play());
      world.environmentMixers ||= [];
      world.environmentMixers.push(mixer);
    }
    report.waveMeshes++;
  } else {
    console.warn('Optional Maya ocean-wave model could not load; existing ocean effects remain active.', mayaWaveResult.reason);
  }

  // The forest-mountain GLTF is a pre-composed scene with hundreds of duplicated
  // objects, not a single mountain mesh. The island terrain is authoritative.
  report.mountainLandscapes = 0;

  // Low-poly PSX-style buildings add a compact architectural cluster to
  // Shells Town. Keep this as visual set dressing so existing paths, NPCs,
  // collisions, and quest interactions remain unchanged.
  if (psxHousesResult.status === 'fulfilled') {
    const houseCluster = prepareModel(psxHousesResult.value.scene, {
      castShadow: true,
      receiveShadow: true
    });
    fitToHeight(houseCluster, 19);
    houseCluster.position.set(240 + 13, 2.25, 210 + 10);
    houseCluster.rotation.y = -0.38;
    houseCluster.traverse((object) => {
      if (!object.isMesh) return;
      object.castShadow = true;
      object.receiveShadow = true;
    });
    world.scene.add(houseCluster);
    report.psxHouseClusters = 1;
  } else {
    console.warn('Optional PSX houses could not load; keeping existing Shells Town buildings.', psxHousesResult.reason);
  }

  // The grouper is retained in the project with its license, but is not placed
  // in open water yet: the current ocean is opaque and has no underwater view.
  report.fishReady = fishResult.status === 'fulfilled';
  if (fishResult.status === 'rejected') {
    console.warn('Optional fish model could not load.', fishResult.reason);
  }

  world.environmentAssetReport = report;
  console.info('Environment asset pass loaded:', report);
  return report;
}
