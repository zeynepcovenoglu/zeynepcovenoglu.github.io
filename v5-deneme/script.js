'use strict';
// DENİZİN NEFESİ V4.0. Gerçek video gelene kadar yüklenen fotoğrafı gösterir.
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const clamp = (n,a=0,b=1) => Math.max(a,Math.min(b,n));
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let paused = reduced.matches, queued = false, openPoint = null;
const stages = $$('[data-stage]'), mediaStages = stages.filter(s=>s.dataset.media);
const layers = $$('.ocean-layer').map(el=>({el,name:el.dataset.scene,img:el.querySelector('img'),video:el.querySelector('video'),loaded:false,failed:false,weight:0}));
const motion = $('.motion-toggle'), menu = $('.menu-toggle'), nav = $('#nav'), panel = $('#nature-info');
const info = {
 fish:{title:'Su altındaki yaşam',body:'Deniz çayırı ekosistemi, birçok balık ve başka deniz canlısı için barınma ve beslenme alanı sağlar. Ayrıntılı tür bilgileri araştırmalarımızla eklenecek.'},
 grass:{title:'Denizin görünmeyen ormanı',body:'Deniz çayırları, deniz tabanında köklenen çiçekli bitkilerdir. Türlere ve ekosistem işlevlerine ilişkin akademik içerikler daha sonra eklenecek.'},
 bed:{title:'Deniz tabanı',body:'Deniz çayırlarının kök ve gövde sistemleri deniz tabanıyla etkileşim içindedir. Bu alan, araştırma sonuçlarımız için hazırlanıyor.'}
};
function schedule(){if(!queued){queued=true;requestAnimationFrame(update);}}
function loadVideo(layer){
 if(layer.loaded)return;
 layer.loaded=true;
 const v=layer.video;
 v.muted=true;v.defaultMuted=true;v.src=v.dataset.src;v.preload='auto';
 // A missing file or unsupported codec leaves the original photo visible.
 v.load();
}
function syncVideo(layer, shouldPlay){
 const v=layer.video;
 if(shouldPlay&&!layer.failed){
   loadVideo(layer);
   if(v.paused && !layer.playPending){
     layer.playPending=true;
     const promise=v.play();
     if(promise)promise.catch(()=>{}).finally(()=>{layer.playPending=false;if(paused||document.hidden||layer.weight<=.025)v.pause();});
     else layer.playPending=false;
   }
 }else if(!v.paused){v.pause();}
}
for(const layer of layers){
 const v=layer.video;
 v.addEventListener('playing',()=>{layer.el.classList.add('video-ready');schedule();});
 v.addEventListener('error',()=>{
   if(v.dataset.fallback&&!layer.localURL&&!layer.fallbackTried){layer.fallbackTried=true;v.src=v.dataset.fallback;v.load();schedule();return;}
   layer.failed=true;layer.el.classList.remove('video-ready');schedule();
 });
 v.addEventListener('timeupdate',schedule);
 if('requestVideoFrameCallback' in v){const onFrame=()=>{if(layer.weight>.025 && window.DN_HOTSPOTS && Object.keys(window.DN_HOTSPOTS).length)schedule();v.requestVideoFrameCallback(onFrame);};v.requestVideoFrameCallback(onFrame);}
 v.addEventListener('loadedmetadata',schedule);
 layer.img.addEventListener('load',schedule);
}
function anchors(){return stages.map((s,i)=>i===0?0:s.offsetTop);}
function update(){
 queued=false;
 const y=window.scrollY,h=innerHeight,w=innerWidth, max=Math.max(1,document.documentElement.scrollHeight-h);
 const a=anchors();
 // Interpolate by stage: 0, 5, 10, 16, 22, 26, 30 m. These are narrative depths, not measurements.
 let depth=30;
 for(let i=0;i<a.length-1;i++)if(y<a[i+1]){const t=clamp((y-a[i])/(a[i+1]-a[i]||1));depth=Number(stages[i].dataset.depth)+(Number(stages[i+1].dataset.depth)-Number(stages[i].dataset.depth))*t;break;}
 if(y>=max-2)depth=30;
 window.DN_DIVE_DEPTH=depth;
 if(window.DNScene?.ready && Number.isFinite(window.DNScene.depth)) depth=window.DNScene.depth;
 $('#meter-value').textContent=depth.toFixed(1);
 $('#meter-fill').style.height=`${depth/30*100}%`;$('#meter-needle').style.top=`${depth/30*100}%`;
 $('.water-grade').style.setProperty('--depth-shade',String(.22*depth/30));
 // Two overlapping real scenes crossfade with scroll; the rear layer remains opaque.
 const blendSpan=Math.max(140,h*.72);
 let base=0, next=-1, mix=0;
 for(let i=1;i<mediaStages.length;i++){
   const at=a[i];const start=at-blendSpan,end=at+blendSpan*.2;
   if(y>=end)base=i;
   else if(y>start){next=i;const t=clamp((y-start)/(end-start));mix=t*t*(3-2*t);break;}
   else break;
 }
 layers.forEach((l,i)=>{
   // Prepare the next shot before the transition begins.
   if(!window.DNScene?.ready && !paused && !document.hidden && i===base+1 && y>=a[i]-h*1.4 && !l.failed)loadVideo(l);
   l.weight=i===base?1-mix:i===next?mix:0;
   l.el.style.opacity=i===base?'1':i===next?String(mix):'0';
   l.el.style.zIndex=i===base?'1':i===next?'2':'0';
   syncVideo(l,!window.DNScene?.ready&&!paused&&!document.hidden&&l.weight>.025);
 });
 const sceneIndex=next>=0&&mix>.5?next:base;
 const activeLayer=layers[sceneIndex];
 for(const group of $$('.scene-hotspots')){
   const section=group.closest('section'),r=section.getBoundingClientRect();
   const active=(window.DNScene?.ready || (group.dataset.for===activeLayer.name&&activeLayer.weight>.90))&&r.top<=h*.34&&r.bottom>=h*.66;
   group.classList.toggle('active',active);group.inert=!active;
   if(active)for(const point of group.querySelectorAll('.nature-point'))positionPoint(point,activeLayer,w,h);
 }
 if(openPoint){if(window.DNScene?.ready&&openPoint.hidden)closeInfo(false);else if(!openPoint.closest('.scene-hotspots').classList.contains('active')){const forest=$('#kesfet').getBoundingClientRect();if(openPoint.dataset.info!=='grass'||forest.top>h*.7||forest.bottom<h*.3)closeInfo(false);}else if(!openPoint.hidden)positionInfo();}
 let activeStage=0;for(let i=1;i<a.length;i++)if(y+h*.28>=a[i])activeStage=i;
 const id=stages[activeStage].id;const navId=['suya-giris','ilk-dalis','canlilar','kesfet'].includes(id)?'kesfet':id;
 $$('.nav-link').forEach(link=>{const yes=link.hash==='#'+navId;link.classList.toggle('is-current',yes);if(yes)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');});
 $('.header').classList.toggle('scrolled',y>32);
}
// Optional hand-annotated video coordinates; interpolate between actual frame times.
function framePosition(frames,t){
 if(t<frames[0].t)return frames[0];
 for(let i=1;i<frames.length;i++){if(t<=frames[i].t){const a=frames[i-1],b=frames[i],f=clamp((t-a.t)/(b.t-a.t||1));return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f};}}
 return frames[frames.length-1];
}
function positionPoint(point,layer,w,h){
 if(window.DNScene?.ready){
   const live=window.DNScene.points?.[point.dataset.info];
   if(point.dataset.info==='grass'){const label=point.querySelector('.point-name span');if(label){const kelp=window.DNScene.mode==='kelp';const title=kelp?'Kelp (referans)':'Deniz çayırı', sub=kelp?'Posidonia değil':'Model denemesi';if(label.childNodes[0].textContent!==title)label.childNodes[0].textContent=title;const small=label.querySelector('small');if(small&&small.textContent!==sub)small.textContent=sub;}}
   point.hidden=!live;
   if(!live)return;
   point.style.left=`${live.x}px`;point.style.top=`${live.y}px`;
   point.classList.toggle('flip',live.x>w*.65);return;
 }
 const useVideo=layer.el.classList.contains('video-ready');
 const iw=useVideo?layer.video.videoWidth:layer.img.naturalWidth,ih=useVideo?layer.video.videoHeight:layer.img.naturalHeight;
 if(point.dataset.info==='grass'){const label=point.querySelector('.point-name span');if(label&&label.childNodes[0].textContent!=='Deniz çayırı'){label.childNodes[0].textContent='Deniz çayırı';label.querySelector('small').textContent='Suyun altındaki orman';}}
 if(!iw||!ih){point.hidden=true;return;}
 const scale=Math.max(w/iw,h/ih),rw=iw*scale,rh=ih*scale;
 const fy=useVideo?.5:parseFloat(layer.el.style.getPropertyValue('--focus-y'))/100;
 const keyframes=window.DN_HOTSPOTS?.[point.dataset.info];
 const tracked=useVideo&&keyframes?.length ? framePosition(keyframes,layer.video.currentTime) : null;
 const x=(w-rw)*.5+rw*(tracked?.x ?? Number(useVideo?point.dataset.videoX:point.dataset.x));
 const y=(h-rh)*fy+rh*(tracked?.y ?? Number(useVideo?point.dataset.videoY:point.dataset.y));
 // Coordinates belong to the actual media, so a marker is hidden if the target is cropped out.
 point.hidden=x<23||x>w-56||y<$('.header').offsetHeight+16||y>h-26;
 if(point.hidden)return;
 point.style.left=`${x}px`;point.style.top=`${y}px`;
 point.classList.toggle('flip',x>w*.65);
}
function positionInfo(){if(!openPoint)return;const dot=openPoint.querySelector('.point-dot').getBoundingClientRect(),r=panel.getBoundingClientRect(),w=innerWidth,h=innerHeight;
 let x=dot.right+12;if(x+r.width>w-16)x=dot.left-r.width-12;
 x=clamp(x,13,Math.max(13,w-r.width-13));let y=dot.top-12;
 if(w<560){x=clamp(dot.left-45,13,Math.max(13,w-r.width-13));y=dot.bottom+12;if(y+r.height>h-12)y=dot.top-r.height-12;}
 y=clamp(y,$('.header').offsetHeight+10,Math.max($('.header').offsetHeight+10,h-r.height-12));
 panel.style.left=`${x}px`;panel.style.top=`${y}px`;
}
function closeInfo(focus=true){const p=openPoint;if(p)p.setAttribute('aria-expanded','false');openPoint=null;panel.hidden=true;if(focus&&p&&!p.hidden&&p.closest('.scene-hotspots').classList.contains('active'))p.focus({preventScroll:true});}
for(const point of $$('.nature-point'))point.addEventListener('click',()=>{
 if(openPoint===point){closeInfo();return;}
 closeInfo(false);openPoint=point;point.setAttribute('aria-expanded','true');
 const isReference=window.DNScene?.ready&&window.DNScene.mode==='kelp'&&point.dataset.info==='grass'; $('#nature-title').textContent=isReference?'Kelp — referans sahnesi':info[point.dataset.info].title;$('#nature-body').textContent=isReference?'Bu model büyük deniz yosununu (kelp) gösterir; Posidonia oceanica değildir. Çayır denemesi düğmesiyle kısa şerit yapraklı bitki prototipini görebilirsin.':info[point.dataset.info].body;panel.hidden=false;positionInfo();$('.nature-close').focus({preventScroll:true});
});
$('#forest-discover').addEventListener('click',()=>{const p=$('[data-info=grass]');if(!p.hidden&&p.closest('.scene-hotspots').classList.contains('active')){p.click();}else{closeInfo(false);openPoint=p;p.setAttribute('aria-expanded','true');$('#nature-title').textContent=info.grass.title;$('#nature-body').textContent=info.grass.body+(window.DNScene?.ready&&window.DNScene.mode==='kelp'?' Arka plandaki referans bitkileri kelp yosunudur, Posidonia değildir.':'');panel.hidden=false;panel.style.left='20px';panel.style.top='calc(var(--header) + 20px)';$('.nature-close').focus({preventScroll:true});}});
$('.nature-close').addEventListener('click',()=>closeInfo());
function toggleMenu(show){nav.classList.toggle('open',show);menu.setAttribute('aria-expanded',String(show));menu.setAttribute('aria-label',show?'Menüyü kapat':'Menüyü aç');menu.querySelector('use').setAttribute('href',show?'#i-close':'#i-menu');}
menu.addEventListener('click',()=>toggleMenu(!nav.classList.contains('open')));
$$('.nav-link').forEach(a=>a.addEventListener('click',()=>toggleMenu(false)));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(openPoint)closeInfo();else if(nav.classList.contains('open')){toggleMenu(false);menu.focus();}}});
function applyMotion(){document.documentElement.classList.toggle('paused',paused);motion.setAttribute('aria-pressed',String(paused));motion.setAttribute('aria-label',paused?'Hareketi başlat':'Hareketi durdur');motion.title=paused?'Hareketi başlat':'Hareketi durdur';motion.querySelector('use').setAttribute('href',paused?'#i-resume':'#i-pause');schedule();}
motion.addEventListener('click',()=>{paused=!paused;applyMotion();});
reduced.addEventListener('change',e=>{paused=e.matches;applyMotion();});
window.addEventListener('dn:scene-frame',schedule);window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule,{passive:true});window.addEventListener('load',schedule);document.addEventListener('visibilitychange',schedule);
applyMotion();update();

window.dnPreviewVideo = function(name,file){
 const layer=layers.find(l=>l.name===name); if(!layer||!file)return;
 const v=layer.video; v.pause(); if(layer.localURL)URL.revokeObjectURL(layer.localURL);
 layer.localURL=URL.createObjectURL(file);v.dataset.src=layer.localURL;
 layer.loaded=false;layer.failed=false;layer.fallbackTried=false;layer.el.classList.remove('video-ready');
 loadVideo(layer);schedule();
};
