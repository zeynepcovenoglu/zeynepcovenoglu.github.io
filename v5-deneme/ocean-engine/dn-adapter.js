// DENIZIN NEFESI adaptation of mrdoob's Kelp scene. Original renderer and physics are retained.
import * as THREE from 'three/webgpu';
import { attribute, positionLocal, positionWorld, vec3 } from 'three/tsl';
import { applyCausticLighting } from './caustic-lighting.js';
import { SURFACE } from './water-optics.js';
import { randomSeed } from './random.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
// Start just beneath the interface: the original ocean shader looks at water from below.
// The user controls vertical progress; camera stays on one continuous route.
const keys=[
  [0,0,16,0,31,-8], [2,0,15,0,28,-9], [5,1,13,0,24,-10],
  [10,3,11,0,20,-5], [16,5,7,0,10,-5], [24,5,3,0,-1,-6],
  [27,3,0,-1,-2,-8], [30,0,-3,-3,-2,-10]
];
function route(depth){
  let i=0;while(i<keys.length-2&&depth>keys[i+1][0])i++;
  const a=keys[i],b=keys[i+1],u=clamp((depth-a[0])/(b[0]-a[0]),0,1),t=u*u*(3-2*u);
  return a.slice(1).map((n,j)=>n+(b[j+1]-n)*t);
}
export function createSiteJourney(camera,ground){
  let depth=0, mx=0,my=0,x=0,y=0;
  const look=v(0,0,0), euler=new THREE.Euler(0,0,0,'YXZ');
  window.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'){mx=(e.clientX/innerWidth-.5)*.13;my=(e.clientY/innerHeight-.5)*.10;}},{passive:true});
  document.documentElement.addEventListener('pointerleave',()=>{mx=my=0;});
  function update(dt,fly,wall=dt){
    const reduced=document.documentElement.classList.contains('paused');
    const target=clamp(Number(window.DN_DIVE_DEPTH)||0,0,30), blend=reduced||wall===0?1:1-Math.exp(-Math.max(wall,.001)*5.5);
    depth+=(target-depth)*blend;if(Math.abs(depth-target)<.008)depth=target;
    const [px,pz,lx,ly,lz]=route(depth);
    camera.position.set(px,Math.max(ground(px,pz)+.75,SURFACE-Math.max(.28,depth)),pz);
    look.set(lx,ly,lz);camera.lookAt(look);
    x+=( (reduced?0:mx)-x)*blend;y+=( (reduced?0:my)-y)*blend;
    euler.setFromQuaternion(camera.quaternion,'YXZ');euler.y+=x;euler.x-=y;camera.quaternion.setFromEuler(euler);camera.updateMatrixWorld();
  }
  return {update,reset(){depth=0;update(0,false,0);},get mode(){return 'guided';},get depth(){return depth;},get elapsed(){return depth;}};
}

// Separate experimental short, ribbon-leaved meadow. Not a botanical or photographic reconstruction.
export function createMeadow(current,caustics,optics,ground){
  const random=randomSeed(51501),pos=[],colors=[],height=[],phase=[],indices=[],anchors=[];
  const cols=10, count=12500;
  for(let i=0;i<count;i++){
    const x=(random()-.5)*38,z=(random()-.5)*38;
    if(Math.sin(x*.55+Math.cos(z*.4)*2)*Math.cos(z*.35)>.74 && random()<.75)continue;
    const base=ground(x,z)-.025,L=.40+random()*.70,w=.008+random()*.012,a=random()*Math.PI*2;
    const sx=Math.cos(a),sz=Math.sin(a),bend=.12+random()*.48, p=random()*Math.PI*2, tint=random(),offset=pos.length/3;
    if(i%13===0)anchors.push(v(x,base+L*.6,z));
    for(let j=0;j<=cols;j++){
      const t=j/cols, u=t*t*bend, Y=base+L*(t-.19*t*t*t), edge=w*(.60+.40*Math.sin(Math.PI*t))*(1-.89*Math.pow(t,10));
      for(const side of [-1,1]){
        pos.push(x+sx*u-sz*edge*side,Y,z+sz*u+sx*edge*side);
        height.push(t*L);phase.push(p);colors.push(.027+.12*tint+.045*t,.15+.24*tint+.14*t,.027+.06*tint);
      }
      if(j<cols){const k=offset+j*2;indices.push(k,k+1,k+2,k+1,k+3,k+2);}
    }
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.setAttribute('ribbonHeight',new THREE.Float32BufferAttribute(height,1));geometry.setAttribute('ribbonPhase',new THREE.Float32BufferAttribute(phase,1));geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();
  const material=new THREE.MeshStandardNodeMaterial({side:THREE.DoubleSide,vertexColors:true,roughness:.68,metalness:0,color:0xffffff});
  const h=attribute('ribbonHeight','float'), ph=attribute('ribbonPhase','float');
  const motion=current.time.mul(1.1).add(positionLocal.x.mul(.48)).add(positionLocal.z.mul(.2)).add(ph.mul(.35));
  material.positionNode=positionLocal.add(vec3(motion.sin().mul(h.mul(h)).mul(.28),h.mul(h).mul(-.035).mul(motion.sin().abs()),motion.cos().mul(h.mul(h)).mul(.16)));
  applyCausticLighting(material,caustics,undefined,optics.sunlightAt(positionWorld.y));
  const mesh=new THREE.Mesh(geometry,material);mesh.name='Short ribbon meadow prototype';mesh.frustumCulled=false;mesh.receiveShadow=true;
  return {mesh,anchors};
}

// Use the actual GPU fish state (read at a limited rate), not a fixed overlay position.
// The marker is hidden if no real projected fish lies in the readable area.
export function createSiteTracking(camera,renderer,simulation,forest,meadow,seafloor){
  let fishData=null,fetching=false,lastRead=0,lastDraw=0,fishId=-1;
  const tmp=v(0,0,0),camSpace=v(0,0,0), result={};
  const kelpAnchors=forest.placements.map(p=>v(p.x,Math.max(p.y+2,0),p.z));
  const seabedAnchors=meadow.anchors.filter((_,i)=>i%5===0).map(p=>v(p.x,seafloor.surfaceHeight(p.x,p.z),p.z));
  function project(p){
    camSpace.copy(p).applyMatrix4(camera.matrixWorldInverse);const dist=-camSpace.z;
    if(dist<.7||dist>25)return null;
    tmp.copy(p).project(camera);if(tmp.z<-1||tmp.z>1)return null;
    const x=(tmp.x*.5+.5)*innerWidth,y=(.5-tmp.y*.5)*innerHeight;
    if(x<innerWidth*.32||x>innerWidth-95||y<Math.max(100,innerHeight*.27)||y>innerHeight-65)return null;
    return {x,y,dist};
  }
  function choose(points){let best=null,score=Infinity;for(const p of points){const q=project(p);if(!q)continue;const k=Math.abs(q.x-innerWidth*.68)/innerWidth+Math.abs(q.y-innerHeight*.59)/innerHeight+q.dist*.013;if(k<score){score=k;best=q;}}return best;}
  function fishPoint(){
    if(!fishData)return null;
    if(fishId>=0){const j=fishId*8,q=project(v(fishData[j],fishData[j+1],fishData[j+2]));if(q&&q.dist<16)return q;}
    let best=null,score=Infinity;fishId=-1;
    for(let j=0;j<fishData.length;j+=8){const q=project(v(fishData[j],fishData[j+1],fishData[j+2]));if(!q||q.dist>16)continue;const s=Math.abs(q.x-innerWidth*.67)/innerWidth+Math.abs(q.y-innerHeight*.48)/innerHeight+q.dist*.03;if(s<score){score=s;best=q;fishId=j/8;}}
    return best;
  }
  function update(mode,time,now){
    if(now-lastDraw<55)return;lastDraw=now;
    if(window.DNScene.depth>=6&&window.DNScene.depth<18&&!fetching&&now-lastRead>320){
      fetching=true;lastRead=now;
      renderer.getArrayBufferAsync(simulation.fish.attribute).then(b=>{fishData=new Float32Array(b);}).catch(()=>{fishData=null;}).finally(()=>{fetching=false;});
    }
    result.fish=fishPoint();
    // The original kelp is never labelled as a Posidonia specimen.
    if(mode==='kelp'){
      const pts=kelpAnchors.map(p=>v(p.x,clamp(camera.position.y-2,2,24),p.z));result.grass=choose(pts);
    }else result.grass=choose(meadow.anchors);
    result.bed=choose(seabedAnchors);
    window.DNScene.points={...result};
    window.dispatchEvent(new Event('dn:scene-frame'));
  }
  return {update,reset(){fishId=-1;window.DNScene.points={};}};
}
