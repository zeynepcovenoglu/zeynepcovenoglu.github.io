import { startExperiment } from './main.js';
startExperiment().catch(error => { console.error(error); window.DNSceneFail?.(error); });
