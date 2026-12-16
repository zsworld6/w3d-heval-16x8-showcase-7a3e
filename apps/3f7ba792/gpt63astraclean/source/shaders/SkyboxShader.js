export const vertex = `
    attribute vec3 coord;
    varying vec3 _worldPos;

    void main()
    {
        _worldPos = coord;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
`;

export const fragment = `
    #include <skybox>
    varying vec3 _worldPos;

    float hashPoint(vec2 point)
    {
        vec3 seed = fract(point.xyx * vec3(.1031, .1030, .0973));
        seed += dot(seed, seed.yzx + 33.33);
        return fract((seed.x + seed.y) * seed.z);
    }

    float cloudNoise(vec2 point)
    {
        vec2 cell = floor(point);
        vec2 blend = smoothstep(vec2(0.), vec2(1.), fract(point));
        return mix(mix(hashPoint(cell), hashPoint(cell + vec2(1,0)), blend.x),
                   mix(hashPoint(cell + vec2(0,1)), hashPoint(cell + vec2(1,1)), blend.x), blend.y);
    }

    void main()
    {
        vec3 direction = normalize(_worldPos);
        sampleDither(gl_FragCoord.xy);
        vec3 sky = sampleSkybox(direction);
        vec2 point = direction.xz / max(.035, direction.y) * vec2(.85, 1.25);
        float clouds = 0.0;
        float amplitude = .5;
        for (int octave = 0; octave < 6; octave++)
        {
            clouds += amplitude * cloudNoise(point);
            point = mat2(1.65, 1.21, -1.21, 1.65) * point;
            amplitude *= .52;
        }
        float cover = smoothstep(.49, .85, clouds) * smoothstep(.02, .12, direction.y);
        sky = mix(sky, max(sky, vec3(.99, .98, .96)), cover * .73 * _SunVisibility);
        gl_FragColor = vec4(sky, 1.0);
    }
`;
