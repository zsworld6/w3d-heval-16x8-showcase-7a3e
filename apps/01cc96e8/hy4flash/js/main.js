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
        // Handle window resize
        window.addEventListener('resize', () => {
            this.terrainBuilder.resize();
        });
        // Initial terrain generation
        this.terrainBuilder.generateTerrain();
        window.weltbuilder = {
            terrainBuilder: this.terrainBuilder,
            uiController: this.uiController
        };
        console.log('Weltbuilder initialized');
    }
}
// Initialize the application when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    new App();
});
