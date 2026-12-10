import { BufferAttribute, BufferGeometry, MathUtils, Mesh, Vector2, Vector3 } from "three";
import * as oceanMaterials from "../materials/OceanMaterial.js";
import { Random } from "../scripts/Random.js";
import { camera } from "../scripts/Scene.js";

const tilesPerAxis = 32;
const tileSize = 32;
const tilesRadius = MathUtils.clamp(8, 1, tilesPerAxis / 2);
const tileSize1 = tileSize + 1;
const worldSize = tilesPerAxis * tileSize;
const worldSize1 = worldSize + 1;
const scale = 1;
const halfSize = tilesPerAxis * tileSize * 0.5 * scale;

const base1 = new Vector2(0.003, 500);
const base2 = new Vector2(0.008, 0.2);
const base3 = new Vector2(0.02, 0.1);

const erosion = new Vector3(0.008, 0.02, 0.1);

const hill = new Vector2(0.03, 100);

const reliefPoints = 
[
    0, 0,
    0.12, 0,
    0.25, 0.5,
    0.35, 0.5,
    0.45, 0.75,
    0.5, 0.75,
    0.7, 1,
    1, 1,
];

const random = new Random();

const offsets = new Float64Array(12);
for (let i = 0; i < offsets.length; i++)
{
    offsets[i] = random.Next();
}

function CubicInterpolation(a, b, t)
{
    t = t * t * t * (t * (t * 6 - 15) + 10);
    return (1 - t) * a + t * b;
}

function SampleHeight(x, y)
{
    let h = reliefPoints[0] * base1.y - base1.y;

    x += offsets[0];
    y += offsets[1];
    let t = random.Perlin(x * base1.x, y * base1.x) * 0.5 + 0.5;

    x += offsets[2];
    y += offsets[3];
    t += (random.Perlin(x * base2.x, y * base2.x) * 0.5 + 0.5) * base2.y;

    x += offsets[4];
    y += offsets[5];
    t += (random.Perlin(x * base3.x, y * base3.x) * 0.5 + 0.5) * base3.y;

    t /= 1 + base2.y + base3.y;

    for (let i = 2; i < reliefPoints.length; i += 2)
    {
        if (t <= reliefPoints[i])
        {
            h = CubicInterpolation(reliefPoints[i - 1], reliefPoints[i + 1], MathUtils.mapLinear(t, reliefPoints[i - 2], reliefPoints[i], 0, 1)) * base1.y - base1.y;
            break;
        }
    }

    x += offsets[6];
    y += offsets[7];
    let e = random.Perlin(x * erosion.x, y * erosion.x) * 0.5;

    x += offsets[6];
    y += offsets[7];
    e = Math.max(e - (random.Perlin(x * erosion.y, y * erosion.y) * 0.5 + 0.5) * erosion.z, 0);

    x += offsets[10];
    y += offsets[11];
    h += (random.Perlin(x * hill.x, y * hill.x) * 0.5 + 0.5) * e * hill.y - hill.y * 0.3;
    
    return h;
}

export const borderRadius = halfSize - tilesRadius * tileSize;

export const tiles = new Array(tilesPerAxis * tilesPerAxis);

const tileVertexArrays = new Array(tiles.length);
const tileNormalArrays = new Array(tiles.length);

let baseHeights = new Float32Array(worldSize1 * worldSize1);
let baseNormals = new Float32Array(worldSize1 * worldSize1 * 3);
let worldGeometry = null;
let worldPositions = null;
let appliedTrench = null;
let visibleTileIndices = new Set();

export const trenchDefaults = Object.freeze(
{
    centerX: 0,
    centerZ: -60,
    length: 160,
    width: 64,
    depth: 40,
    heading: 0
});

export const trenchLimits = Object.freeze(
{
    centerX: Object.freeze({ min: -500, max: 500 }),
    centerZ: Object.freeze({ min: -500, max: 500 }),
    length: Object.freeze({ min: 8, max: 512 }),
    width: Object.freeze({ min: 8, max: 512 }),
    depth: Object.freeze({ min: 1, max: 400 }),
    heading: Object.freeze({ min: -180, max: 180 })
});

export function GetAppliedTrench()
{
    return appliedTrench;
}

function ValidateTrenchValue(key, rawValue, limits)
{
    if (rawValue === undefined || rawValue === null)
    {
        return "is empty";
    }

    const text = String(rawValue).trim();

    if (text.length === 0)
    {
        return "is empty";
    }

    const value = Number(text);

    if (!Number.isFinite(value))
    {
        return "must be a number";
    }

    if (value < limits.min || value > limits.max)
    {
        return "must be between " + limits.min + " and " + limits.max;
    }

    return { value: value };
}

function IsInsideTrench(x, z, centerX, centerZ, length, width, heading)
{
    const radians = heading * Math.PI / 180;
    const sin = Math.sin(radians);
    const cos = Math.cos(radians);
    const dx = x - centerX;
    const dz = z - centerZ;
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;

    return Math.abs(localX) <= width * 0.5 && Math.abs(localZ) <= length * 0.5;
}

export function ApplyTrench(parameters)
{
    if (!parameters || typeof parameters !== "object")
    {
        throw new Error("Trench parameters are required");
    }

    const values = new Map();

    for (const key of ["centerX", "centerZ", "length", "width", "depth", "heading"])
    {
        const result = ValidateTrenchValue(key, parameters[key], trenchLimits[key]);

        if (typeof result === "string")
        {
            throw new Error("Invalid " + key + ": " + result);
        }

        values.set(key, result.value);
    }

    const centerX = values.get("centerX");
    const centerZ = values.get("centerZ");
    const length = values.get("length");
    const width = values.get("width");
    const depth = values.get("depth");
    const heading = values.get("heading");

    const floorY = SampleHeight(centerX + halfSize, centerZ + halfSize) - depth;
    const heights = new Float32Array(baseHeights);
    const radians = heading * Math.PI / 180;
    const sin = Math.sin(radians);
    const cos = Math.cos(radians);
    const halfExtentX = (Math.abs(cos) * width + Math.abs(sin) * length) * 0.5;
    const halfExtentZ = (Math.abs(sin) * width + Math.abs(cos) * length) * 0.5;
    const minWorldX = Math.max(0, Math.ceil(centerX - halfExtentX + halfSize));
    const maxWorldX = Math.min(worldSize, Math.floor(centerX + halfExtentX + halfSize));
    const minWorldZ = Math.max(0, Math.ceil(centerZ - halfExtentZ + halfSize));
    const maxWorldZ = Math.min(worldSize, Math.floor(centerZ + halfExtentZ + halfSize));

    for (let z = minWorldZ; z <= maxWorldZ; z++)
    {
        for (let x = minWorldX; x <= maxWorldX; x++)
        {
            const worldX = x - halfSize;
            const worldZ = z - halfSize;

            if (IsInsideTrench(worldX, worldZ, centerX, centerZ, length, width, heading))
            {
                const index = z * worldSize1 + x;
                heights[index] = Math.min(baseHeights[index], floorY);
            }
        }
    }

    const positionArray = worldPositions.array;

    for (let i = 0; i < heights.length; i++)
    {
        positionArray[i * 3 + 1] = heights[i];
    }

    worldPositions.needsUpdate = true;
    worldGeometry.computeVertexNormals();

    const normals = worldGeometry.getAttribute("normal").array;

    for (let tileZ = 0; tileZ < tilesPerAxis; tileZ++)
    {
        for (let tileX = 0; tileX < tilesPerAxis; tileX++)
        {
            const tileIndex = tileZ * tilesPerAxis + tileX;
            const vertices = tileVertexArrays[tileIndex];
            const tileNormals = tileNormalArrays[tileIndex];

            for (let z = 0; z < tileSize1; z++)
            {
                for (let x = 0; x < tileSize1; x++)
                {
                    const i = (z * tileSize1 + x) * 3;
                    const heightIndex = (z + tileZ * tileSize) * worldSize1 + x + tileX * tileSize;
                    const normalIndex = heightIndex * 3;

                    vertices[i + 1] = heights[heightIndex];
                    tileNormals[i] = normals[normalIndex];
                    tileNormals[i + 1] = normals[normalIndex + 1];
                    tileNormals[i + 2] = normals[normalIndex + 2];
                }
            }

            const geometry = tiles[tileIndex].geometry;
            geometry.getAttribute("position").needsUpdate = true;
            geometry.getAttribute("normal").needsUpdate = true;
            geometry.computeBoundingSphere();
            geometry.computeBoundingBox();
        }
    }

    appliedTrench = Object.freeze({ centerX, centerZ, length, width, depth, heading, floorY });

    return appliedTrench;
}

export function ResetTerrain()
{
    if (appliedTrench === null)
    {
        return;
    }

    for (let tileZ = 0; tileZ < tilesPerAxis; tileZ++)
    {
        for (let tileX = 0; tileX < tilesPerAxis; tileX++)
        {
            const tileIndex = tileZ * tilesPerAxis + tileX;
            const vertices = tileVertexArrays[tileIndex];
            const tileNormals = tileNormalArrays[tileIndex];

            for (let z = 0; z < tileSize1; z++)
            {
                for (let x = 0; x < tileSize1; x++)
                {
                    const i = (z * tileSize1 + x) * 3;
                    const heightIndex = (z + tileZ * tileSize) * worldSize1 + x + tileX * tileSize;
                    const normalIndex = heightIndex * 3;

                    vertices[i + 1] = baseHeights[heightIndex];
                    tileNormals[i] = baseNormals[normalIndex];
                    tileNormals[i + 1] = baseNormals[normalIndex + 1];
                    tileNormals[i + 2] = baseNormals[normalIndex + 2];
                }
            }

            const geometry = tiles[tileIndex].geometry;
            geometry.getAttribute("position").needsUpdate = true;
            geometry.getAttribute("normal").needsUpdate = true;
            geometry.computeBoundingSphere();
            geometry.computeBoundingBox();
        }
    }

    const positionArray = worldPositions.array;

    for (let i = 0; i < baseHeights.length; i++)
    {
        positionArray[i * 3 + 1] = baseHeights[i];
    }

    worldPositions.needsUpdate = true;
    worldGeometry.getAttribute("normal").array.set(baseNormals);
    worldGeometry.getAttribute("normal").needsUpdate = true;
    appliedTrench = null;
}

export function Start()
{   
    let heights = new Float32Array(worldSize1 * worldSize1);

    let worldVertices = new Float32Array(heights.length * 3);

    for (let z = 0; z < worldSize1; z++)
    {
        for (let x = 0; x < worldSize1; x++)
        {
            let i = (z * worldSize1 + x) * 3;
            worldVertices[i] = x;
            worldVertices[i + 1] = SampleHeight(x, z);
            worldVertices[i + 2] = z;

            heights[z * worldSize1 + x] = worldVertices[i + 1];
        }
    }

    baseHeights = new Float32Array(heights);

    worldGeometry = new BufferGeometry();
    worldPositions = new BufferAttribute(worldVertices, 3);
    worldGeometry.setAttribute("position", worldPositions);

    let worldIndices = new Array(worldSize * worldSize * 6);

    for (let z = 0; z < worldSize; z++)
    {
        for (let x = 0; x < worldSize; x++)
        {
            let v = z * worldSize1 + x;
            let i = (z * worldSize + x) * 6;

            if ((x % 2 == 0 && z % 2 == 0) || (x % 2 == 1 && z % 2 == 1))
            {
                worldIndices[i] = v + worldSize1 + 1;
                worldIndices[i + 1] = v + 1;
                worldIndices[i + 2] = v;

                worldIndices[i + 3] = v;
                worldIndices[i + 4] = v + worldSize1;
                worldIndices[i + 5] = v + worldSize1 + 1;
            }
            else
            {
                worldIndices[i] = v + worldSize1;
                worldIndices[i + 1] = v + 1;
                worldIndices[i + 2] = v;

                worldIndices[i + 3] = v + worldSize1;
                worldIndices[i + 4] = v + worldSize1 + 1;
                worldIndices[i + 5] = v + 1;
            }
        }
    }

    worldGeometry.setIndex(worldIndices);
    worldGeometry.computeVertexNormals();
    baseNormals = new Float32Array(worldGeometry.getAttribute("normal").array);

    let indices = new Array(tileSize * tileSize * 6);

    for (let z = 0; z < tileSize; z++)
    {
        for (let x = 0; x < tileSize; x++)
        {
            let v = z * tileSize1 + x;
            let i = (z * tileSize + x) * 6;

            if ((x % 2 == 0 && z % 2 == 0) || (x % 2 == 1 && z % 2 == 1))
            {
                indices[i] = v + tileSize1 + 1;
                indices[i + 1] = v + 1;
                indices[i + 2] = v;

                indices[i + 3] = v;
                indices[i + 4] = v + tileSize1;
                indices[i + 5] = v + tileSize1 + 1;
            }
            else
            {
                indices[i] = v + tileSize1;
                indices[i + 1] = v + 1;
                indices[i + 2] = v;

                indices[i + 3] = v + tileSize1;
                indices[i + 4] = v + tileSize1 + 1;
                indices[i + 5] = v + 1;
            }
        }
    }

    let worldNormals = worldGeometry.getAttribute("normal").array;

    for (let tileZ = 0; tileZ < tilesPerAxis; tileZ++)
    {
        for (let tileX = 0; tileX < tilesPerAxis; tileX++)
        {
            let vertices = new Float32Array(tileSize1 * tileSize1 * 3);
            let normals = new Float32Array(vertices.length);

            for (let z = 0; z < tileSize1; z++)
            {
                for (let x = 0; x < tileSize1; x++)
                {
                    let i = (z * tileSize1 + x) * 3;
                    let worldX = x + tileX * tileSize;
                    let worldZ = z + tileZ * tileSize;

                    vertices[i] = (worldX - halfSize) * scale;
                    vertices[i + 1] = heights[worldZ * worldSize1 + worldX] * scale;
                    vertices[i + 2] = (worldZ - halfSize) * scale;

                    let j = ((tileZ * tileSize + z) * worldSize1 + tileX * tileSize + x) * 3;

                    normals[i] = worldNormals[j];
                    normals[i + 1] = worldNormals[j + 1];
                    normals[i + 2] = worldNormals[j + 2];
                }
            }

            let geometry = new BufferGeometry();
            geometry.setAttribute("position", new BufferAttribute(vertices, 3));
            geometry.setIndex(indices);
            geometry.setAttribute("normal", new BufferAttribute(normals, 3));

            let mesh = new Mesh();
            mesh.geometry = geometry;
            mesh.material = oceanMaterials.triplanar;
            mesh.visible = false;

            let tileIndex = tileZ * tilesPerAxis + tileX;
            tileVertexArrays[tileIndex] = vertices;
            tileNormalArrays[tileIndex] = normals;
            tiles[tileIndex] = mesh;
        }
    }
}

export function Update()
{
    const cameraTileX = MathUtils.clamp(Math.floor((camera.position.x + halfSize) / tileSize), 0, tilesPerAxis - 1);
    const cameraTileZ = MathUtils.clamp(Math.floor((camera.position.z + halfSize) / tileSize), 0, tilesPerAxis - 1);
    const nextVisible = new Set();

    for (let z = -tilesRadius; z < tilesRadius; z++)
    {
        for (let x = -tilesRadius; x < tilesRadius; x++)
        {
            const tileX = MathUtils.clamp(cameraTileX + x, 0, tilesPerAxis - 1);
            const tileZ = MathUtils.clamp(cameraTileZ + z, 0, tilesPerAxis - 1);
            nextVisible.add(tileZ * tilesPerAxis + tileX);
        }
    }

    for (const index of visibleTileIndices)
    {
        if (!nextVisible.has(index))
        {
            tiles[index].visible = false;
        }
    }

    for (const index of nextVisible)
    {
        tiles[index].visible = true;
    }

    visibleTileIndices = nextVisible;
}
