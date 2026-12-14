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

function createUprightTree(seed) {
  // Build the trunk and canopy directly in Three.js Y-up coordinates.
  // This avoids inherited GLTF node rotations that caused sideways trees.
  const tree = new THREE.Group();
  const height = 7.2 + seeded(seed, 71) * 5.4;
  const crownRadius = 2.0 + seeded(seed, 73) * 1.8;
  const trunkHeight = height * (0.48 + seeded(seed, 79) * 0.12);
  const trunkRadius = 0.24 + seeded(seed, 83) * 0.18;
  const bark = new THREE.MeshStandardMaterial({ color: [0x65432d,0x765039,0x5b3c2b][seed%3], roughness: 1 });
  const leaves = [
    new THREE.MeshStandardMaterial({ color: 0x315d35, roughness: 1 }),
    new THREE.MeshStandardMaterial({ color: 0x426f3c, roughness: 1 }),
    new THREE.MeshStandardMaterial({ color: 0x597d43, roughness: 1 }),
    new THREE.MeshStandardMaterial({ color: 0x284c31, roughness: 1 })
  ];
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(trunkRadius*.72,trunkRadius,trunkHeight,7),bark);
  trunk.position.y=trunkHeight/2;
  trunk.castShadow=true; trunk.receiveShadow=true; tree.add(trunk);
  const canopyBase=trunkHeight*.72;
  const broadleaf=seeded(seed,89)>.36;
  if (broadleaf) {
    const layers=2+(seed%3);
    for(let j=0;j<layers;j++){
      const radius=crownRadius*(1-j*.13);
      const crown=new THREE.Mesh(new THREE.IcosahedronGeometry(radius*(.82+seeded(seed+j,97)*.22),1),leaves[(seed+j)%leaves.length]);
      crown.position.set((seeded(seed+j,101)-.5)*.7,canopyBase+j*height*.105,(seeded(seed+j,103)-.5)*.7);
      crown.scale.set(1,0.82+seeded(seed+j,107)*.25,1);
      crown.castShadow=true;crown.receiveShadow=true;tree.add(crown);
    }
  } else {
    for(let j=0;j<3;j++){
      const cone=new THREE.Mesh(new THREE.ConeGeometry(crownRadius*(1-j*.25),height*.43,7),leaves[(seed+j)%leaves.length]);
      cone.position.y=canopyBase+j*height*.16;
      cone.castShadow=true;cone.receiveShadow=true;tree.add(cone);
    }
  }
  tree.userData.forestHeight=height;
  return tree;
}
function sampleForestSites(dawn) {
  // Several overlapping groves create a continuous forest mass, not evenly
  // scattered decorative trees across the entire island.
  const groves=[[-164,-245,38,34],[-112,-292,42,38],[-48,-316,45,34],[28,-300,48,40],[104,-275,42,38],[166,-232,34,32],[-8,-224,34,26]];
  const sites=[];
  let index=0;
  groves.forEach(([cx,cz,rx,rz],grove)=>{
    const target=grove===3?32:grove===1||grove===4?27:22;
    let added=0;
    for(let attempt=0;attempt<target*18&&added<target;attempt++,index++){
      const angle=seeded(index,131)*Math.PI*2;
      const radius=Math.sqrt(seeded(index,137));
      const x=cx+Math.cos(angle)*rx*radius;
      const z=cz+Math.sin(angle)*rz*radius;
      if(!dawn?.polygon?.length||!pointInPolygon(x,z,dawn.polygon)||!isVegetationClearance(x,z))continue;
      sites.push({x,z,scale:.78+seeded(index,139)*.62,yaw:seeded(index,149)*Math.PI*2});
      added++;
    }
  });
  return sites;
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

  // Use procedural Y-up trees for the main forest. The imported pack's
  // internal mesh axes are inconsistent, so rotating its roots alone cannot
  // guarantee upright trunks. Keep the GLTF loaded for future asset review.
  if (forestResult.status === 'fulfilled') {
    const sites=sampleForestSites(dawn);
    sites.forEach((site,index)=>{
      const tree=createUprightTree(index+1);
      const size=site.scale*(index%23===0?1.55:index%7===0?1.22:1);
      tree.scale.setScalar(size);
      tree.rotation.y=site.yaw;
      const groundY=world.getGroundHeightAt?.(new THREE.Vector3(site.x,0,site.z),dawn)??anchorY;
      tree.position.set(site.x,groundY,site.z);
      world.scene.add(tree);
      report.trees++;
    });
  } else {
    // Procedural fallback still creates the forest if the optional pack fails.
    sampleForestSites(dawn).forEach((site,index)=>{
      const tree=createUprightTree(index+1);
      tree.scale.setScalar(site.scale);
      tree.rotation.y=site.yaw;
      const groundY=world.getGroundHeightAt?.(new THREE.Vector3(site.x,0,site.z),dawn)??anchorY;
      tree.position.set(site.x,groundY,site.z);
      world.scene.add(tree);
      report.trees++;
    });
  }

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
