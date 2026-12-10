import { TerrainBuilder } from './core/TerrainBuilder.js';
import { UIController } from './ui/UIController.js';
import { PROJECT_VERSION } from './core/ProjectIO.js';

/**
 * Boots the editor: creates the terrain builder, wires the UI and generates the
 * first terrain. Everything runs locally – no network requests are made.
 */
class App {
    constructor() {
        const bootStart = performance.now();
        const canvas = document.getElementById('canvas');
        const viewport = document.getElementById('viewport');
        if (!canvas) throw new Error('Canvas element not found');

        const isCompact = window.matchMedia?.('(max-width: 860px)').matches ?? false;
        const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;

        this.terrainBuilder = new TerrainBuilder({
            canvas,
            container: viewport,
            texturePath: 'assets/textures/',
            // Photographic textures are streamed on roomy screens only; compact
            // devices keep the procedural textures to stay fast and light.
            loadPhotoTextures: !isCompact && !coarsePointer
        });

        const builderReady = performance.now();
        this.uiController = new UIController(this.terrainBuilder);
        const uiReady = performance.now();

        window.addEventListener('resize', () => this.terrainBuilder.resize());

        this.terrainBuilder.generateTerrain();
        const terrainReady = performance.now();

        // Handy for debugging and for automated checks.
        window.weltbuilder = {
            version: PROJECT_VERSION,
            builder: this.terrainBuilder,
            ui: this.uiController,
            timings: {
                builderMs: Math.round(builderReady - bootStart),
                uiMs: Math.round(uiReady - builderReady),
                terrainMs: Math.round(terrainReady - uiReady),
                totalMs: Math.round(terrainReady - bootStart)
            }
        };
    }
}

function showFatalError(message) {
    const element = document.getElementById('projectMessage');
    if (element) {
        element.textContent = message;
        element.dataset.state = 'error';
        element.setAttribute('role', 'alert');
    }
    console.error(message);
}

function start() {
    try {
        new App();
    } catch (error) {
        showFatalError(`Weltbuilder could not start: ${error.message}`);
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
} else {
    start();
}
