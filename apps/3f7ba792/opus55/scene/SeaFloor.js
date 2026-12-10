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

export const trenchLimits =
{
    centerX: { min: -halfSize, max: halfSize },
    centerZ: { min: -halfSize, max: halfSize },
    length: { min: 2, max: worldSize },
    width: { min: 2, max: worldSize },
    depth: { min: 1, max: 400 },
    heading: { min: -360, max: 360 },
};

let baseHeights;
let baseNormals;
let heights;
let normals;
let trenchRegion = null;
export let currentTrench = null;

export function Start()
{   
    heights = new Float32Array(worldSize1 * worldSize1);

    let worldVertices = new Float32Array(heights.length * 3);
    let worldIndices = new Array(worldSize * worldSize * 6);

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

    let worldGeometry = new BufferGeometry();
    worldGeometry.setAttribute("position", new BufferAttribute(worldVertices, 3));
    worldGeometry.setIndex(worldIndices);
    worldGeometry.computeVertexNormals();
    let worldNormals = worldGeometry.getAttribute("normal").array;
    baseHeights = heights.slice();
    baseNormals = worldNormals.slice();
    normals = worldNormals.slice();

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

            tiles[tileZ * tilesPerAxis + tileX] = mesh;
        }
    }
}

function HeightAt(heightArray, x, z)
{
    const gx = MathUtils.clamp(x / scale + halfSize / scale, 0, worldSize);
    const gz = MathUtils.clamp(z / scale + halfSize / scale, 0, worldSize);
    const x0 = Math.min(Math.floor(gx), worldSize - 1);
    const z0 = Math.min(Math.floor(gz), worldSize - 1);
    const fx = gx - x0;
    const fz = gz - z0;
    const h00 = heightArray[z0 * worldSize1 + x0];
    const h10 = heightArray[z0 * worldSize1 + x0 + 1];
    const h01 = heightArray[(z0 + 1) * worldSize1 + x0];
    const h11 = heightArray[(z0 + 1) * worldSize1 + x0 + 1];
    return ((h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz) * scale;
}

function TrenchFootprint(trench)
{
    const angle = MathUtils.degToRad(trench.heading);
    // Heading is a compass bearing: 0 points the length axis toward -Z, 90 toward +X.
    const lengthDir = new Vector2(Math.sin(angle), -Math.cos(angle));
    const widthDir = new Vector2(Math.cos(angle), Math.sin(angle));
    const halfLength = trench.length * 0.5;
    const halfWidth = trench.width * 0.5;

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const sl of [-1, 1])
    {
        for (const sw of [-1, 1])
        {
            const cx = trench.centerX + lengthDir.x * halfLength * sl + widthDir.x * halfWidth * sw;
            const cz = trench.centerZ + lengthDir.y * halfLength * sl + widthDir.y * halfWidth * sw;
            minX = Math.min(minX, cx);
            maxX = Math.max(maxX, cx);
            minZ = Math.min(minZ, cz);
            maxZ = Math.max(maxZ, cz);
        }
    }

    const toGrid = (value) => value / scale + halfSize / scale;
    const region =
    {
        x0: MathUtils.clamp(Math.floor(toGrid(minX)), 0, worldSize),
        x1: MathUtils.clamp(Math.ceil(toGrid(maxX)), 0, worldSize),
        z0: MathUtils.clamp(Math.floor(toGrid(minZ)), 0, worldSize),
        z1: MathUtils.clamp(Math.ceil(toGrid(maxZ)), 0, worldSize),
    };

    const contains = (worldX, worldZ) =>
    {
        const dx = worldX - trench.centerX;
        const dz = worldZ - trench.centerZ;
        const u = dx * lengthDir.x + dz * lengthDir.y;
        const v = dx * widthDir.x + dz * widthDir.y;
        return Math.abs(u) <= halfLength + 1e-6 && Math.abs(v) <= halfWidth + 1e-6;
    };

    return { region, contains };
}

function UnionRegion(a, b)
{
    if (!a) return b;
    if (!b) return a;
    return { x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), z0: Math.min(a.z0, b.z0), z1: Math.max(a.z1, b.z1) };
}

function ExpandRegion(r, amount)
{
    return {
        x0: Math.max(r.x0 - amount, 0),
        x1: Math.min(r.x1 + amount, worldSize),
        z0: Math.max(r.z0 - amount, 0),
        z1: Math.min(r.z1 + amount, worldSize),
    };
}

function NeighborhoodUntouched(x, z)
{
    for (let nz = Math.max(z - 1, 0); nz <= Math.min(z + 1, worldSize); nz++)
    {
        for (let nx = Math.max(x - 1, 0); nx <= Math.min(x + 1, worldSize); nx++)
        {
            const k = nz * worldSize1 + nx;
            if (heights[k] !== baseHeights[k]) return false;
        }
    }
    return true;
}

// Mirrors BufferGeometry.computeVertexNormals over the world triangulation so tile seams stay shared.
function RecomputeNormals(r)
{
    const w = r.x1 - r.x0 + 1;
    const acc = new Float64Array(w * (r.z1 - r.z0 + 1) * 3);
    const px = [0, 0, 0], py = [0, 0, 0], pz = [0, 0, 0], ids = [0, 0, 0];

    const addFace = (a, b, c) =>
    {
        ids[0] = a; ids[1] = b; ids[2] = c;
        for (let n = 0; n < 3; n++)
        {
            const id = ids[n];
            const vx = id % worldSize1;
            const vz = (id - vx) / worldSize1;
            px[n] = vx * scale;
            py[n] = heights[id] * scale;
            pz[n] = vz * scale;
        }
        const cbx = px[2] - px[1], cby = py[2] - py[1], cbz = pz[2] - pz[1];
        const abx = px[0] - px[1], aby = py[0] - py[1], abz = pz[0] - pz[1];
        const nx = cby * abz - cbz * aby;
        const ny = cbz * abx - cbx * abz;
        const nz = cbx * aby - cby * abx;
        for (let n = 0; n < 3; n++)
        {
            const id = ids[n];
            const vx = id % worldSize1;
            const vz = (id - vx) / worldSize1;
            if (vx < r.x0 || vx > r.x1 || vz < r.z0 || vz > r.z1) continue;
            const k = ((vz - r.z0) * w + (vx - r.x0)) * 3;
            acc[k] += nx;
            acc[k + 1] += ny;
            acc[k + 2] += nz;
        }
    };

    for (let z = Math.max(r.z0 - 1, 0); z <= Math.min(r.z1, worldSize - 1); z++)
    {
        for (let x = Math.max(r.x0 - 1, 0); x <= Math.min(r.x1, worldSize - 1); x++)
        {
            const v = z * worldSize1 + x;
            if ((x % 2 == 0 && z % 2 == 0) || (x % 2 == 1 && z % 2 == 1))
            {
                addFace(v + worldSize1 + 1, v + 1, v);
                addFace(v, v + worldSize1, v + worldSize1 + 1);
            }
            else
            {
                addFace(v + worldSize1, v + 1, v);
                addFace(v + worldSize1, v + worldSize1 + 1, v + 1);
            }
        }
    }

    for (let z = r.z0; z <= r.z1; z++)
    {
        for (let x = r.x0; x <= r.x1; x++)
        {
            const j = (z * worldSize1 + x) * 3;
            if (NeighborhoodUntouched(x, z))
            {
                normals[j] = baseNormals[j];
                normals[j + 1] = baseNormals[j + 1];
                normals[j + 2] = baseNormals[j + 2];
                continue;
            }
            const k = ((z - r.z0) * w + (x - r.x0)) * 3;
            const len = Math.hypot(acc[k], acc[k + 1], acc[k + 2]) || 1;
            normals[j] = acc[k] / len;
            normals[j + 1] = acc[k + 1] / len;
            normals[j + 2] = acc[k + 2] / len;
        }
    }
}

function WriteTiles(r)
{
    const tx0 = MathUtils.clamp(Math.floor((r.x0 - 1) / tileSize), 0, tilesPerAxis - 1);
    const tx1 = MathUtils.clamp(Math.floor(r.x1 / tileSize), 0, tilesPerAxis - 1);
    const tz0 = MathUtils.clamp(Math.floor((r.z0 - 1) / tileSize), 0, tilesPerAxis - 1);
    const tz1 = MathUtils.clamp(Math.floor(r.z1 / tileSize), 0, tilesPerAxis - 1);

    for (let tileZ = tz0; tileZ <= tz1; tileZ++)
    {
        for (let tileX = tx0; tileX <= tx1; tileX++)
        {
            const geometry = tiles[tileZ * tilesPerAxis + tileX].geometry;
            const position = geometry.getAttribute("position");
            const normal = geometry.getAttribute("normal");
            const lx0 = Math.max(r.x0 - tileX * tileSize, 0);
            const lx1 = Math.min(r.x1 - tileX * tileSize, tileSize);
            const lz0 = Math.max(r.z0 - tileZ * tileSize, 0);
            const lz1 = Math.min(r.z1 - tileZ * tileSize, tileSize);
            if (lx0 > lx1 || lz0 > lz1) continue;

            for (let z = lz0; z <= lz1; z++)
            {
                for (let x = lx0; x <= lx1; x++)
                {
                    const i = (z * tileSize1 + x) * 3;
                    const k = (tileZ * tileSize + z) * worldSize1 + tileX * tileSize + x;
                    position.array[i + 1] = heights[k] * scale;
                    normal.array[i] = normals[k * 3];
                    normal.array[i + 1] = normals[k * 3 + 1];
                    normal.array[i + 2] = normals[k * 3 + 2];
                }
            }

            position.needsUpdate = true;
            normal.needsUpdate = true;
            geometry.computeBoundingBox();
            geometry.computeBoundingSphere();
        }
    }
}

function RestoreBase(r)
{
    for (let z = r.z0; z <= r.z1; z++)
    {
        for (let x = r.x0; x <= r.x1; x++)
        {
            heights[z * worldSize1 + x] = baseHeights[z * worldSize1 + x];
        }
    }
}

export function ApplyTrench(params)
{
    const trench = { ...params };
    const { region, contains } = TrenchFootprint(trench);
    trench.floorY = HeightAt(baseHeights, trench.centerX, trench.centerZ) - trench.depth;

    const dirty = UnionRegion(trenchRegion, region);
    RestoreBase(dirty);

    let carved = 0;
    for (let z = region.z0; z <= region.z1; z++)
    {
        for (let x = region.x0; x <= region.x1; x++)
        {
            if (!contains((x - halfSize / scale) * scale, (z - halfSize / scale) * scale)) continue;
            const k = z * worldSize1 + x;
            const floor = trench.floorY / scale;
            if (baseHeights[k] > floor)
            {
                heights[k] = floor;
                carved++;
            }
        }
    }
    trench.carvedVertices = carved;

    const normalRegion = ExpandRegion(dirty, 1);
    RecomputeNormals(normalRegion);
    WriteTiles(normalRegion);

    trenchRegion = region;
    currentTrench = trench;
    return trench;
}

export function ResetTerrain()
{
    if (trenchRegion)
    {
        const r = ExpandRegion(trenchRegion, 1);
        RestoreBase(r);
        for (let z = r.z0; z <= r.z1; z++)
        {
            for (let x = r.x0; x <= r.x1; x++)
            {
                const j = (z * worldSize1 + x) * 3;
                normals[j] = baseNormals[j];
                normals[j + 1] = baseNormals[j + 1];
                normals[j + 2] = baseNormals[j + 2];
            }
        }
        WriteTiles(r);
    }
    trenchRegion = null;
    currentTrench = null;
}

export function SampleTerrainHeight(x, z)
{
    return HeightAt(heights, x, z);
}

export function SampleBaseHeight(x, z)
{
    return HeightAt(baseHeights, x, z);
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