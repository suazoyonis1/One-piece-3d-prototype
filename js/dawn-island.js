
import * as THREE from 'three';

const mat = (color, roughness = 0.9) =>
  new THREE.MeshStandardMaterial({ color, roughness });

function pointInPolygon(x, z, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i], [xj, zj] = polygon[j];
    if (((zi > z) !== (zj > z)) && x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-6) + xi) inside = !inside;
  }
  return inside;
}

function edgeDistance(x, z, polygon) {
  let best = Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const lengthSq = dx * dx + dz * dz;
    const t = lengthSq ? THREE.MathUtils.clamp(((x-a[0])*dx+(z-a[1])*dz)/lengthSq,0,1) : 0;
    best = Math.min(best, Math.hypot(x-(a[0]+dx*t),z-(a[1]+dz*t)));
  }
  return best;
}

function subdivideGeometry(source, levels = 4) {
  const geometry = source.toNonIndexed();
  let positions = Array.from(geometry.attributes.position.array);
  let uvs = geometry.attributes.uv ? Array.from(geometry.attributes.uv.array) : [];
  geometry.dispose();
  for (let level = 0; level < levels; level++) {
    const nextP = [], nextU = [];
    const midpoint = (a,b) => [(a[0]+b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5];
    for (let i = 0; i < positions.length; i += 9) {
      const a=[positions[i],positions[i+1],positions[i+2]], b=[positions[i+3],positions[i+4],positions[i+5]], c=[positions[i+6],positions[i+7],positions[i+8]];
      const ab=midpoint(a,b), bc=midpoint(b,c), ca=midpoint(c,a);
      nextP.push(...a,...ab,...ca, ...ab,...b,...bc, ...ca,...bc,...c, ...ab,...bc,...ca);
      if (uvs.length) {
        const ua=[uvs[(i/3)*2],uvs[(i/3)*2+1]], ub=[uvs[(i/3+1)*2],uvs[(i/3+1)*2+1]], uc=[uvs[(i/3+2)*2],uvs[(i/3+2)*2+1]];
        const mid=(p,q)=>[(p[0]+q[0])*.5,(p[1]+q[1])*.5], uab=mid(ua,ub), ubc=mid(ub,uc), uca=mid(uc,ua);
        nextU.push(...ua,...uab,...uca, ...uab,...ub,...ubc, ...uca,...ubc,...uc, ...uab,...ubc,...uca);
      }
    }
    positions=nextP; uvs=nextU;
  }
  const result = new THREE.BufferGeometry();
  result.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  if (uvs.length) result.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  return result;
}

function addTree(scene, x, z, scale = 1, groundY = 2) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.35, .55, 5, 8), mat(0x76502e));
  trunk.position.y = 2.5;
  g.add(trunk);
  for (let i = 0; i < 6; i++) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(2.1, 9, 7), mat([0x286c35,0x347e3d,0x438d45][i%3]));
    const a = i * Math.PI / 3;
    leaf.position.set(Math.cos(a)*1.2, 5.2 + (i%2)*.45, Math.sin(a)*1.2);
    leaf.scale.set(1.1,.75,1);
    g.add(leaf);
  }
  g.position.set(x, groundY, z);
  g.scale.setScalar(scale);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(g);
}

function addHouse(scene, x, z, width, height, color, roofColor, groundY = 2.2) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(width,height,width*.8), mat(color));
  body.position.y = height/2;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(width*.78, height*.65, 4), mat(roofColor));
  roof.position.y = height + height*.28;
  roof.rotation.y = Math.PI/4;
  const door = new THREE.Mesh(new THREE.BoxGeometry(width*.18,height*.52,.16), mat(0x49301f));
  door.position.set(0,height*.26,width*.405);
  g.add(body,roof,door);
  g.position.set(x,groundY,z);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(g);
}

function addLabel(scene, text, x, z, color = 0xffe08a) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 96;
  const c = canvas.getContext('2d');
  c.fillStyle = 'rgba(12,24,35,.72)';
  c.roundRect(4,4,504,88,18); c.fill();
  c.font = 'bold 42px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = `#${color.toString(16).padStart(6,'0')}`;
  c.fillText(text,256,48);
  const tex = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map:tex, transparent:true, depthTest:false}));
  sprite.position.set(x, 15, z);
  sprite.scale.set(34,6.4,1);
  scene.add(sprite);
}

export function buildDawnIsland(scene, world) {
  // Broad connected mainland around Foosha: the earlier prototype's small islands remain playable.
  // The old shoreline was too tight around the northern districts: Mount
  // Colubo's ridge and the eastern walls/palace of Goa were visibly floating.
  // This wider, north-reaching outline encloses every Dawn Island landmark.
  const outline = new THREE.Shape();
  outline.moveTo(-190,-130);
  outline.bezierCurveTo(-230,-60,-230,170,-150,250);
  outline.bezierCurveTo(-70,310,70,315,155,260);
  outline.bezierCurveTo(225,215,245,130,235,50);
  outline.bezierCurveTo(230,-40,215,-115,165,-140);
  outline.bezierCurveTo(90,-135,-80,-135,-190,-130);

  // Foosha is a distinct starting island nested inside the Dawn mainland's
  // broad map footprint. Cut a real opening so the mainland surface cannot
  // cover Foosha's contoured beach and village terrain.
  const fooshaCutout = new THREE.Path();
  fooshaCutout.absarc(0, -75, 50, 0, Math.PI * 2, true);
  outline.holes.push(fooshaCutout);

  const polygon = [[-190,55],[-230,-15],[-230,-245],[-150,-325],[0,-390],[155,-335],[235,-125],[165,65]];
  const terrainHeight = (x, z) => {
    if (!pointInPolygon(x, z, polygon)) return 0.18;
    const edge = edgeDistance(x, z, polygon);
    const beach = THREE.MathUtils.smoothstep(edge, 0, 18);
    const base = THREE.MathUtils.lerp(0.28, 2.0, beach);
    const ridge = 18.5 * Math.exp(-(((x-22)*(x-22))/5200 + ((z+242)*(z+242))/3300));
    const shoulder = 7.2 * Math.exp(-(((x+78)*(x+78))/3100 + ((z+205)*(z+205))/5600));
    const rolling = (Math.sin(x*.035 + z*.012) * Math.cos(z*.027 - x*.018)) * 0.62 * beach;
    const foothill = 2.6 * Math.exp(-(((x-86)*(x-86))/7600 + ((z+190)*(z+190))/5200));
    return base + ridge + shoulder + foothill + rolling;
  };
  world.dawnTerrainHeight = terrainHeight;

  const geo = subdivideGeometry(new THREE.ShapeGeometry(outline, 96), 4);
  geo.rotateX(-Math.PI/2);
  const localPositions = geo.attributes.position;
  const terrainColors = new Float32Array(localPositions.count * 3);
  const sandColor = new THREE.Color(0xd6c49b);
  const grassColor = new THREE.Color(0x8da36b);
  const rockColor = new THREE.Color(0x929187);
  for (let i = 0; i < localPositions.count; i++) {
    const worldX = localPositions.getX(i);
    const worldZ = localPositions.getZ(i) - 75;
    const height = terrainHeight(worldX, worldZ);
    const edge = edgeDistance(worldX, worldZ, polygon);
    localPositions.setY(i, height - 1.95);
    const tint = grassColor.clone();
    if (height > 8) tint.lerp(rockColor, THREE.MathUtils.smoothstep(height, 8, 22) * .82);
    if (edge < 13) tint.lerp(sandColor, 1 - THREE.MathUtils.smoothstep(edge, 2, 13));
    terrainColors[i*3] = tint.r;
    terrainColors[i*3+1] = tint.g;
    terrainColors[i*3+2] = tint.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(terrainColors, 3));
  localPositions.needsUpdate = true;
  geo.computeVertexNormals();

  // The Dawn mainland previously used a single flat green material. Build a
  // lightweight tiled turf/scrub texture so the broad play space has visible
  // surface variation without downloading any additional files.
  const terrainCanvas = document.createElement('canvas');
  terrainCanvas.width = terrainCanvas.height = 512;
  const terrainContext = terrainCanvas.getContext('2d');
  const terrainGradient = terrainContext.createLinearGradient(0, 0, 512, 512);
  terrainGradient.addColorStop(0, '#b4aa87');
  terrainGradient.addColorStop(.52, '#89966d');
  terrainGradient.addColorStop(1, '#a39b79');
  terrainContext.fillStyle = terrainGradient;
  terrainContext.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 13500; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    const light = Math.random() > .52;
    terrainContext.fillStyle = light
      ? `rgba(190,190,126,${.035 + Math.random() * .12})`
      : `rgba(31,65,37,${.035 + Math.random() * .14})`;
    terrainContext.fillRect(x, y, .5 + Math.random() * 3.2, .5 + Math.random() * 2.1);
  }
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    terrainContext.strokeStyle = `rgba(204,210,145,${.04 + Math.random() * .08})`;
    terrainContext.lineWidth = .5 + Math.random() * .8;
    terrainContext.beginPath();
    terrainContext.moveTo(x, y);
    terrainContext.lineTo(x + 1 + Math.random() * 5, y - 1 - Math.random() * 3);
    terrainContext.stroke();
  }
  const terrainMap = new THREE.CanvasTexture(terrainCanvas);
  terrainMap.wrapS = terrainMap.wrapT = THREE.RepeatWrapping;
  terrainMap.repeat.set(.045, .045);
  terrainMap.colorSpace = THREE.SRGBColorSpace;
  terrainMap.anisotropy = 8;
  const terrainBump = terrainMap.clone();
  terrainBump.colorSpace = THREE.NoColorSpace;
  terrainBump.needsUpdate = true;
  const landMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: terrainMap, vertexColors: true, bumpMap: terrainBump,
    bumpScale: .13, roughness: .97, metalness: 0
  });
  const land = new THREE.Mesh(geo, landMaterial);
  land.position.set(0,1.95,-75);
  land.receiveShadow = true;
  land.castShadow = false;
  scene.add(land);

  // Fine, broken foam follows the real mainland outline instead of a circular ring.
  const shorelinePoints = outline.getPoints(220).map(p => new THREE.Vector3(p.x, .34, -p.y - 75));
  const shorelineGeometry = new THREE.BufferGeometry().setFromPoints(shorelinePoints);
  const shorelineFoam = new THREE.LineLoop(shorelineGeometry, new THREE.LineBasicMaterial({
    color: 0xd8f3e9, transparent: true, opacity: .34, depthWrite: false
  }));
  scene.add(shorelineFoam);
  world.mainlandFoam = shorelineFoam;
  world.islands.push({
    id:'dawn-mainland', name:'Dawn Island',
    center:new THREE.Vector3(0,0,-75), radius:330, groundY:2.0,
    polygon
  });

  // Mount Colubo ridgeline and wooded foothills
  const ridgeMat = mat(0x65745a);
  for (let i=0;i<9;i++) {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(17 + (i%3)*5, 42 + (i%4)*9, 7), ridgeMat);
    peak.position.set(-65 + i*19, 20 + (i%3)*3, -250 + Math.sin(i*.7)*13);
    peak.castShadow = true; scene.add(peak);
  }
  for (let i=0;i<62;i++) {
    const a = i*2.399, r = 28 + (i%9)*8;
    const x = 30 + Math.cos(a)*r, z = -174 + Math.sin(a)*r;
    addTree(scene, x, z, .75 + (i%4)*.12, terrainHeight(x,z));
  }
  addLabel(scene,'MOUNT COLUBO',30,-178,0xc5d8a0);

  // Gray Terminal: dense, rough shanty settlement
  for (let i=0;i<24;i++) {
    const x = -135 + (i%6)*12 + Math.sin(i*2)*3;
    const z = -108 + Math.floor(i/6)*13 + Math.cos(i)*3;
    addHouse(scene,x,z,6 + (i%3),3.5 + (i%2),[0x76604a,0x8a7358,0x6b6257][i%3],0x4b4037,terrainHeight(x,z));
  }
  for (let i=0;i<26;i++) {
    const a=i*2.4, r=8+(i%6)*5;
    const x=-132+Math.cos(a)*r, z=-105+Math.sin(a)*r;
    addTree(scene,x,z,.55,terrainHeight(x,z));
  }
  addLabel(scene,'GRAY TERMINAL',-130,-112,0xf0c58c);

  // Goa Kingdom: walled town, gate and palace silhouette
  const wallMat = mat(0xd8c8a3);
  for (const [x,z,rot] of [[94,-140,0],[164,-140,0],[129,-177,Math.PI/2],[129,-103,Math.PI/2]]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(3,10,38),wallMat);
    wall.position.set(x,terrainHeight(x,z)+5,z); wall.rotation.y=rot; wall.castShadow=true; scene.add(wall);
  }
  addHouse(scene,116,-130,12,9,0xe6d5b3,0x9d8d79,terrainHeight(116,-130));
  addHouse(scene,145,-130,12,9,0xe0cba5,0x8b806f,terrainHeight(145,-130));
  const palace = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(42,20,28),mat(0xe8dcc4));
  base.position.y=12;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(25,14,4),mat(0x7e7771));
  roof.position.y=29; roof.rotation.y=Math.PI/4;
  palace.add(base,roof); palace.position.set(130,2,-205);
  palace.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  scene.add(palace);
  addLabel(scene,'GOA KINGDOM',130,-210,0xffe6ae);

  // Trail markers and scattered wilderness trees make the route readable.
  for(let i=0;i<48;i++){
    const t=i/47;
    const x = -8 + t*118, z = -35 - t*86 + Math.sin(t*12)*8;
    addTree(scene,x,z,.65+(i%3)*.12,terrainHeight(x,z));
  }
  addLabel(scene,'FOOSHA VILLAGE',0,7,0xffe08a);
}
