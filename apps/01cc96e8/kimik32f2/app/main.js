import { TerrainBuilder } from './core/TerrainBuilder.js';
import { UIController } from './ui/UIController.js';
class App {
    terrainBuilder;
    uiController;
    constructor() {
        const canvas = document.getElementById('canvas');
        if (!canvas) {
            throw new Error('Canvas element not found');
        }
        this.terrainBuilder = new TerrainBuilder(canvas);
        this.uiController = new UIController(this.terrainBuilder);
        this.init();
    }
    init() {
        window.addEventListener('resize', () => {
            this.terrainBuilder.resize();
        });
        this.terrainBuilder.generateTerrain();
        this.uiController.updateUI();
        this.terrainBuilder.resize();
    }
    getTerrainBuilder() {
        return this.terrainBuilder;
    }
    getUIController() {
        return this.uiController;
    }
}
function bootstrap() {
    const globalScope = window;
    if (globalScope.__weltbuilderApp)
        return;
    const app = new App();
    const terrainBuilder = app.getTerrainBuilder();
    const uiController = app.getUIController();
    globalScope.__weltbuilderApp = app;
    globalScope.app = app;
    globalScope.terrainBuilder = terrainBuilder;
    globalScope.uiController = uiController;
    globalScope.weltbuilder = { app, terrainBuilder, uiController };
    globalScope.__weltbuilderReady = true;
    console.log('Weltbuilder initialized');
}
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
}
else {
    bootstrap();
}
