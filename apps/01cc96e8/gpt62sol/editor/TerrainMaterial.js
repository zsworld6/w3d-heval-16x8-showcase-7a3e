import * as THREE from 'three';

export function createTerrainMaterial() {
    return new THREE.ShaderMaterial({
        extensions: { derivatives: true },
        uniforms: { minHeight: { value: 0 }, maxHeight: { value: 1 } },
        vertexShader: `
            varying vec3 surface;
            varying vec3 terrainNormal;
            void main() {
                surface = position;
                terrainNormal = normalize(vec3(normal.x, normal.z / 1.55, -normal.y));
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: `
            uniform float minHeight;
            uniform float maxHeight;
            varying vec3 surface;
            varying vec3 terrainNormal;

            float hash(vec2 p) {
                vec3 q = fract(vec3(p.xyx) * 0.1031);
                q += dot(q, q.yzx + 33.33);
                return fract((q.x + q.y) * q.z);
            }

            float noise(vec2 p) {
                vec2 cell = floor(p);
                vec2 f = fract(p);
                f = f * f * (3.0 - 2.0 * f);
                return mix(mix(hash(cell), hash(cell + vec2(1, 0)), f.x),
                    mix(hash(cell + vec2(0, 1)), hash(cell + 1.0), f.x), f.y);
            }

            void main() {
                vec3 normal = normalize(terrainNormal);
                float height = (surface.z - minHeight) / max(0.001, maxHeight - minHeight);
                float detail = noise(surface.xy * 0.016) * 0.66 + noise(surface.xy * 0.09) * 0.34;
                float level = height + (detail - 0.5) * 0.13;
                vec3 color = mix(vec3(0.16, 0.25, 0.21), vec3(0.43, 0.50, 0.33), smoothstep(0.04, 0.53, level));
                color = mix(color, vec3(0.59, 0.55, 0.42), smoothstep(0.46, 0.76, level));
                float slope = 1.0 - normal.y;
                color = mix(color, vec3(0.51, 0.46, 0.39), smoothstep(0.14, 0.56, slope) * 0.7);
                color = mix(color, vec3(0.87, 0.87, 0.79), smoothstep(0.75, 0.94, level - 0.12 * slope));
                float light = 0.56 + 0.63 * max(0.0, dot(normal, normalize(vec3(-0.58, 0.72, -0.32))));
                float contourPosition = surface.z / 42.0;
                float contourWidth = fwidth(contourPosition);
                float contour = (1.0 - smoothstep(0.02, 0.12 + contourWidth, abs(fract(contourPosition) - 0.5)))
                    * (1.0 - smoothstep(0.15, 0.53, contourWidth));
                gl_FragColor = vec4(color * light * (0.87 + detail * 0.25 - contour * 0.09), 1.0);
            }
        `
    });
}
