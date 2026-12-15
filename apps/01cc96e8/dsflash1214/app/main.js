import { TerrainBuilder } from './core/TerrainBuilder.js';
import { UIController } from './ui/UIController.js';
class App {
    terrainBuilder;
    uiController;
    constructor(){
        const canvas = document.getElementById('canvas');
        if (!canvas) {
            throw new Error('Canvas element not found');
        }
        this.terrainBuilder = new TerrainBuilder(canvas);
        this.uiController = new UIController(this.terrainBuilder);
        window.__weltbuilder = this;
        this.init();
    }
    init() {
        window.addEventListener('resize', ()=>{
            this.terrainBuilder.resize();
        });
        this.terrainBuilder.generateTerrain();
        console.log('Weltbuilder initialized');
    }
}
document.addEventListener('DOMContentLoaded', ()=>{
    new App();
});
