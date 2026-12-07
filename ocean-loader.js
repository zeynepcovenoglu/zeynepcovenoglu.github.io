// Denizin Nefesi — single meadow scene, with photographic fallback.
window.DNScene={ready:false,points:{}};
window.DNSceneFail=error=>{console.warn('Deniz ortamı:',error);window.DNScene.ready=false;window.DNScene.points={};document.documentElement.classList.remove('live-ready');document.querySelector('#sound-toggle').disabled=true;window.dispatchEvent(new Event('dn:scene-frame'));};
if(!navigator.gpu){window.DNSceneFail(new Error('WebGPU yok'));}
else if(!matchMedia('(prefers-reduced-motion: reduce)').matches){try{const {startExperiment}=await import('./ocean-engine/main.js?v=53');await startExperiment();}catch(error){window.DNSceneFail(error);}}
