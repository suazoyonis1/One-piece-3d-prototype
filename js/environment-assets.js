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
  root.traverse((object)=>{
    if(object===root || !pattern.test(object.name||"")) return;
    root.updateWorldMatrix(true, true);
    const clone=object.clone(true);
    const worldPosition=new THREE.Vector3(), worldQuaternion=new THREE.Quaternion(), worldScale=new THREE.Vector3();
    object.matrixWorld.decompose(worldPosition,worldQuaternion,worldScale);
    clone.position.copy(worldPosition);
    clone.quaternion.copy(worldQuaternion);
    clone.scale.copy(worldScale);
    clone.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(clone);
    const center=bounds.getCenter(new THREE.Vector3());
    clone.position.x-=center.x;
    clone.position.z-=center.z;
    clone.position.y-=bounds.min.y;
    clone.updateMatrixWorld(true);
    found.push(clone);
  });
  return found;
}
function seeded(index,salt=1) { const v=Math.sin(index*127.1+salt*311.7)*43758.5453; return v-Math.floor(v); }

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
      for (let i=0;i<34;i++) {
        const angle=i*2.399963, radius=34+seeded(i,7)*116;
        const x=Math.cos(angle)*radius, z=-190-Math.abs(Math.sin(angle))*125-seeded(i,9)*28;
        const plant=prepareModel(plantSource.clone(true),{castShadow:false,receiveShadow:true});
        fitToHeight(plant,1.1*(0.55+seeded(i,13)*1.15));
        const wx=anchor.x+x, wz=anchor.z+z+75;
        const gy=world.getGroundHeightAt?.(new THREE.Vector3(wx,0,wz),dawn)??anchorY;
        plant.position.x+=wx; plant.position.y+=gy; plant.position.z+=wz;
        plant.rotation.y=seeded(i,21)*Math.PI*2; world.scene.add(plant); report.plants++;
      }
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

  if (forestResult.status === 'fulfilled') {
    // Each Background_Tree_Atlas node is an isolated tree; never clone RootNode.
    const treeSources=extractNamedObjects(forestResult.value.scene,/^Background_Tree_Atlas(?:\.\d+)?$/);
    for(let i=0;i<46;i++){
      const angle=i*2.399963,radius=52+seeded(i,41)*142;
      const x=Math.cos(angle)*radius,z=-164-Math.abs(Math.sin(angle))*166-seeded(i,43)*32;
      // Preserve open village/trail clearings.
      if((Math.abs(x)<30&&z>-245)||(Math.abs(x+92)<22&&z>-218)||!treeSources.length)continue;
      const tree=prepareModel(treeSources[i%treeSources.length].clone(true),{castShadow:true,receiveShadow:true});
      const tier=i%13===0?1.85:i%5===0?1.38:i%3===0?0.98:0.68;
      fitToHeight(tree,13.5*tier*(0.88+seeded(i,47)*0.24));
      const wx=anchor.x+x,wz=anchor.z+z+75,gy=world.getGroundHeightAt?.(new THREE.Vector3(wx,0,wz),dawn)??anchorY;
      tree.position.x+=wx;tree.position.y+=gy;tree.position.z+=wz;tree.rotation.y=seeded(i,53)*Math.PI*2;
      world.scene.add(tree);report.trees++;
    }
  } else console.warn('Optional forest tree pack could not load.',forestResult.reason);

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
