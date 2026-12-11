import { TerrainBuilder } from './core/TerrainBuilder.js';
import { UIController } from './ui/UIController.js';
class App {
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
        this.terrainBuilder.resize();
        console.log('Weltbuilder initialized');
    }
}
// Initialize the application when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    new App();
});
