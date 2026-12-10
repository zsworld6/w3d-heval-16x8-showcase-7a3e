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
const worldVertexCount = worldSize1 * worldSize1;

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

let baseHeights;
let currentHeights;
let baseNormals;
let worldGeometry;
let worldPositionAttribute;
let worldNormalAttribute;
let worldNormals;
let worldIndices;
let tileIndices;
let started = false;

function CreateWorldIndices()
{
    const indices = new Uint32Array(worldSize * worldSize * 6);

    for (let z = 0; z < worldSize; z++)
    {
        for (let x = 0; x < worldSize; x++)
        {
            const v = z * worldSize1 + x;
            const i = (z * worldSize + x) * 6;

            if ((x % 2 == 0 && z % 2 == 0) || (x % 2 == 1 && z % 2 == 1))
            {
                indices[i] = v + worldSize1 + 1;
                indices[i + 1] = v + 1;
                indices[i + 2] = v;

                indices[i + 3] = v;
                indices[i + 4] = v + worldSize1;
                indices[i + 5] = v + worldSize1 + 1;
            }
            else
            {
                indices[i] = v + worldSize1;
                indices[i + 1] = v + 1;
                indices[i + 2] = v;

                indices[i + 3] = v + worldSize1;
                indices[i + 4] = v + worldSize1 + 1;
                indices[i + 5] = v + 1;
            }
        }
    }

    return indices;
}

function CreateTileIndices()
{
    const indices = new Uint16Array(tileSize * tileSize * 6);

    for (let z = 0; z < tileSize; z++)
    {
        for (let x = 0; x < tileSize; x++)
        {
            const v = z * tileSize1 + x;
            const i = (z * tileSize + x) * 6;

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

    return indices;
}

function RefreshWorldPositions()
{
    const positions = worldPositionAttribute.array;

    for (let i = 0; i < currentHeights.length; i++)
    {
        positions[i * 3 + 1] = currentHeights[i] * scale;
    }

    worldPositionAttribute.needsUpdate = true;
}

function RefreshTiles()
{
    const positions = worldPositionAttribute.array;
    const normals = worldNormalAttribute.array;

    for (let tileZ = 0; tileZ < tilesPerAxis; tileZ++)
    {
        for (let tileX = 0; tileX < tilesPerAxis; tileX++)
        {
            const tile = tiles[tileZ * tilesPerAxis + tileX];
            const tilePosition = tile.geometry.getAttribute("position");
            const tileNormal = tile.geometry.getAttribute("normal");
            const vertices = tilePosition.array;
            const tileNormals = tileNormal.array;

            for (let z = 0; z < tileSize1; z++)
            {
                for (let x = 0; x < tileSize1; x++)
                {
                    const i = (z * tileSize1 + x) * 3;
                    const worldX = x + tileX * tileSize;
                    const worldZ = z + tileZ * tileSize;
                    const j = (worldZ * worldSize1 + worldX) * 3;

                    vertices[i] = (worldX - halfSize) * scale;
                    vertices[i + 1] = positions[j + 1];
                    vertices[i + 2] = (worldZ - halfSize) * scale;

                    tileNormals[i] = normals[j];
                    tileNormals[i + 1] = normals[j + 1];
                    tileNormals[i + 2] = normals[j + 2];
                }
            }

            tilePosition.needsUpdate = true;
            tileNormal.needsUpdate = true;
            tile.geometry.computeBoundingSphere();
        }
    }
}

function RecomputeWorldNormals()
{
    worldGeometry.computeVertexNormals();
    worldNormalAttribute.needsUpdate = true;
    RefreshTiles();
}

export function Start()
{
    baseHeights = new Float32Array(worldVertexCount);
    currentHeights = new Float32Array(worldVertexCount);
    worldIndices = CreateWorldIndices();
    tileIndices = CreateTileIndices();

    const worldVertices = new Float32Array(worldVertexCount * 3);

    for (let z = 0; z < worldSize1; z++)
    {
        for (let x = 0; x < worldSize1; x++)
        {
            const index = z * worldSize1 + x;
            const i = index * 3;
            const height = SampleHeight(x, z);

            worldVertices[i] = x;
            worldVertices[i + 1] = height * scale;
            worldVertices[i + 2] = z;

            baseHeights[index] = height;
            currentHeights[index] = height;
        }
    }

    worldGeometry = new BufferGeometry();
    worldPositionAttribute = new BufferAttribute(worldVertices, 3);
    worldGeometry.setAttribute("position", worldPositionAttribute);
    worldGeometry.setIndex(worldIndices);
    worldGeometry.computeVertexNormals();
    worldNormalAttribute = worldGeometry.getAttribute("normal");
    worldNormals = worldNormalAttribute.array;
    baseNormals = new Float32Array(worldNormals);

    for (let tileZ = 0; tileZ < tilesPerAxis; tileZ++)
    {
        for (let tileX = 0; tileX < tilesPerAxis; tileX++)
        {
            const vertices = new Float32Array(tileSize1 * tileSize1 * 3);
            const normals = new Float32Array(vertices.length);

            for (let z = 0; z < tileSize1; z++)
            {
                for (let x = 0; x < tileSize1; x++)
                {
                    const i = (z * tileSize1 + x) * 3;
                    const worldX = x + tileX * tileSize;
                    const worldZ = z + tileZ * tileSize;
                    const j = (worldZ * worldSize1 + worldX) * 3;

                    vertices[i] = (worldX - halfSize) * scale;
                    vertices[i + 1] = worldVertices[j + 1];
                    vertices[i + 2] = (worldZ - halfSize) * scale;

                    normals[i] = worldNormals[j];
                    normals[i + 1] = worldNormals[j + 1];
                    normals[i + 2] = worldNormals[j + 2];
                }
            }

            const geometry = new BufferGeometry();
            geometry.setAttribute("position", new BufferAttribute(vertices, 3));
            geometry.setIndex(tileIndices);
            geometry.setAttribute("normal", new BufferAttribute(normals, 3));

            const mesh = new Mesh();
            mesh.geometry = geometry;
            mesh.material = oceanMaterials.triplanar;
            mesh.visible = false;

            tiles[tileZ * tilesPerAxis + tileX] = mesh;
        }
    }

    started = true;
}

export function ApplyTrench(parameters)
{
    if (!started)
    {
        throw new Error("Terrain is not ready");
    }

    const centerX = parameters.centerX;
    const centerZ = parameters.centerZ;
    const halfLength = parameters.length * 0.5;
    const halfWidth = parameters.width * 0.5;
    const heading = MathUtils.degToRad(parameters.heading);
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);

    const gridCenterX = centerX + halfSize;
    const gridCenterZ = centerZ + halfSize;
    const searchRadius = Math.hypot(halfLength, halfWidth);
    const minGridX = Math.max(0, Math.floor(gridCenterX - searchRadius));
    const maxGridX = Math.min(worldSize, Math.ceil(gridCenterX + searchRadius));
    const minGridZ = Math.max(0, Math.floor(gridCenterZ - searchRadius));
    const maxGridZ = Math.min(worldSize, Math.ceil(gridCenterZ + searchRadius));
    const inside = new Uint8Array(worldVertexCount);
    let minimumOriginalHeight = Infinity;

    for (let z = minGridZ; z <= maxGridZ; z++)
    {
        for (let x = minGridX; x <= maxGridX; x++)
        {
            const dx = x - gridCenterX;
            const dz = z - gridCenterZ;
            const localX = dx * cos - dz * sin;
            const localZ = dx * sin + dz * cos;

            if (Math.abs(localX) <= halfLength && Math.abs(localZ) <= halfWidth)
            {
                const index = z * worldSize1 + x;
                inside[index] = 1;
                minimumOriginalHeight = Math.min(minimumOriginalHeight, baseHeights[index]);
            }
        }
    }

    if (!Number.isFinite(minimumOriginalHeight))
    {
        const nearestX = MathUtils.clamp(Math.round(gridCenterX), 0, worldSize);
        const nearestZ = MathUtils.clamp(Math.round(gridCenterZ), 0, worldSize);
        const nearestIndex = nearestZ * worldSize1 + nearestX;
        inside[nearestIndex] = 1;
        minimumOriginalHeight = baseHeights[nearestIndex];
    }

    const floorHeight = minimumOriginalHeight - parameters.depth;
    currentHeights.set(baseHeights);

    for (let i = 0; i < inside.length; i++)
    {
        if (inside[i])
        {
            currentHeights[i] = floorHeight;
        }
    }

    RefreshWorldPositions();
    RecomputeWorldNormals();

    return { floorHeight };
}

export function ResetTerrain()
{
    if (!started)
    {
        return;
    }

    currentHeights.set(baseHeights);
    RefreshWorldPositions();
    worldNormalAttribute.array.set(baseNormals);
    worldNormalAttribute.needsUpdate = true;
    RefreshTiles();
}

let lastTilesIndices = new Array();

export function Update()
{
    let playerTile = MathUtils.clamp(Math.round((camera.position.z + halfSize) / tileSize), tilesRadius, tilesPerAxis - tilesRadius) * tilesPerAxis + MathUtils.clamp(Math.round((camera.position.x + halfSize) / tileSize), tilesRadius, tilesPerAxis - tilesRadius);

    for (let i = 0; i < lastTilesIndices.length; i++)
    {
        tiles[lastTilesIndices[i]].visible = false;
    }

    lastTilesIndices = new Array();

    for (let z = -tilesRadius; z < tilesRadius; z++)
    {
        for (let x = -tilesRadius; x < tilesRadius; x++)
        {
            let i = playerTile + z * tilesPerAxis + x;
            lastTilesIndices.push(i);
            tiles[i].visible = true;
        }
    }
}
