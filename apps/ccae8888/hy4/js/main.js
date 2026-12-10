import { initScene } from './scene.js';
import { initUI } from './ui.js';
import { initLoader } from './loader.js';

let sceneApi = null;
const sceneProxy = {
  setReady() { sceneApi?.setReady(); },
  scrollToStory(step) { sceneApi?.scrollToStory(step); }
};

initUI(sceneProxy);

document
  .querySelectorAll(".loader, .hero__eyebrow, .hero__lower, .title-line > span, .title-line--second sup")
  .forEach((element) => {
    void getComputedStyle(element).opacity;
    element.getAnimations();
  });

requestAnimationFrame(() => requestAnimationFrame(() => {
  window.setTimeout(() => {
    sceneApi = initScene();
    initLoader(sceneApi);
  }, 0);
}));

window.setTimeout(() => {
  if (!document.body.classList.contains("is-ready")) {
    document.body.classList.add("is-ready");
    document.body.classList.remove("is-loading");
    document.getElementById("loader")?.classList.add("is-exiting");
    sceneProxy.setReady();
  }
}, 3000);
