// Deniz'in Nefesi — load only when supported; original photographic interface remains usable.
const status=document.querySelector('#status');
window.DNScene={ready:false,mode:'photo',points:{}};
window.DNSceneFail=error=>{console.warn('Canlı deniz:',error);window.DNScene.ready=false;window.DNScene.points={};document.documentElement.classList.remove('live-ready');status.textContent='Fotoğraflı görünüm · canlı 3B başlatılamadı';document.querySelector('#sound-toggle').disabled=true;document.querySelector('#scene-mode').hidden=true;window.dispatchEvent(new Event('dn:scene-frame'));};
if(!navigator.gpu){window.DNSceneFail(new Error('WebGPU yok'));}
else if(matchMedia('(prefers-reduced-motion: reduce)').matches){status.textContent='Fotoğraflı görünüm · azaltılmış hareket tercihi';}
else {try{const {startExperiment}=await import('./ocean-engine/main.js');await startExperiment();}catch(error){window.DNSceneFail(error);}}
