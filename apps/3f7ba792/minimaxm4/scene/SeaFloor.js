import { BufferAttribute, BufferGeometry, MathUtils, Mesh, Vector2, Vector3 } from "three";
import * as oceanMaterials from "../materials/OceanMaterial.js";
import { Random } from "../scripts/Random.js";
import { camera } from "../scripts/Scene.js";
import { GetTrenchBounds, GetTrenchFrame, IsInsideTrench } from "../scripts/Trench.js";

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

// Half of the sea floor size in world units, used to validate trench parameters.
export const worldHalfSize = halfSize;

export const tiles = new Array(tilesPerAxis * tilesPerAxis);

// Pristine procedural terrain, never modified once generated.
let baseHeights = null;
let baseNormals = null;

// Working copies the tiles are filled from, modified by the current trench.
let heights = null;
let worldNormals = null;

// Inclusive range of grid vertices the current trench modified, normals included.
let dirtyRange = null;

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
    worldNormals = worldGeometry.getAttribute("normal").array;

    baseHeights = heights.slice();
    baseNormals = worldNormals.slice();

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

function ClampRange(range)
{
    return {
        x0: MathUtils.clamp(range.x0, 0, worldSize1 - 1),
        z0: MathUtils.clamp(range.z0, 0, worldSize1 - 1),
        x1: MathUtils.clamp(range.x1, 0, worldSize1 - 1),
        z1: MathUtils.clamp(range.z1, 0, worldSize1 - 1)
    };
}

function UnionRange(a, b)
{
    if (!a)
    {
        return b;
    }

    if (!b)
    {
        return a;
    }

    return {
        x0: Math.min(a.x0, b.x0),
        z0: Math.min(a.z0, b.z0),
        x1: Math.max(a.x1, b.x1),
        z1: Math.max(a.z1, b.z1)
    };
}

// Grid vertex range that can contain the trench footprint, or null when it misses the sea floor.
function GetCarveRange(parameters, frame)
{
    const bounds = GetTrenchBounds(parameters, frame);
    const range = ClampRange(
    {
        x0: Math.ceil(bounds.minX + halfSize),
        z0: Math.ceil(bounds.minZ + halfSize),
        x1: Math.floor(bounds.maxX + halfSize),
        z1: Math.floor(bounds.maxZ + halfSize)
    });

    if (range.x0 > range.x1 || range.z0 > range.z1)
    {
        return null;
    }

    return range;
}

// Puts the pristine heights and normals back for a vertex range.
function RestoreRange(range)
{
    for (let z = range.z0; z <= range.z1; z++)
    {
        for (let x = range.x0; x <= range.x1; x++)
        {
            const j = z * worldSize1 + x;

            heights[j] = baseHeights[j];
            worldNormals[j * 3] = baseNormals[j * 3];
            worldNormals[j * 3 + 1] = baseNormals[j * 3 + 1];
            worldNormals[j * 3 + 2] = baseNormals[j * 3 + 2];
        }
    }
}

// Accumulates the area weighted normal of a world triangle the same way
// BufferGeometry.computeVertexNormals does, so recomputed normals match the generated ones.
function AddTriangleNormal(accumulator, width, offsetX, offsetZ, ax, az, bx, bz, cx, cz)
{
    const ay = heights[az * worldSize1 + ax];
    const by = heights[bz * worldSize1 + bx];
    const cy = heights[cz * worldSize1 + cx];

    const cbx = cx - bx;
    const cby = cy - by;
    const cbz = cz - bz;

    const abx = ax - bx;
    const aby = ay - by;
    const abz = az - bz;

    const nx = cby * abz - cbz * aby;
    const ny = cbz * abx - cbx * abz;
    const nz = cbx * aby - cby * abx;

    const ia = ((az - offsetZ) * width + (ax - offsetX)) * 3;
    const ib = ((bz - offsetZ) * width + (bx - offsetX)) * 3;
    const ic = ((cz - offsetZ) * width + (cx - offsetX)) * 3;

    accumulator[ia] += nx;
    accumulator[ia + 1] += ny;
    accumulator[ia + 2] += nz;

    accumulator[ib] += nx;
    accumulator[ib + 1] += ny;
    accumulator[ib + 2] += nz;

    accumulator[ic] += nx;
    accumulator[ic + 1] += ny;
    accumulator[ic + 2] += nz;
}

// Recomputes the shared world normals of every vertex in the inclusive range. All the
// triangles touching those vertices are visited, so the result is identical to a full
// world recomputation while only touching the modified area.
function RecomputeNormals(range)
{
    const offsetX = Math.max(0, range.x0 - 1);
    const offsetZ = Math.max(0, range.z0 - 1);
    const width = Math.min(worldSize1 - 1, range.x1 + 1) - offsetX + 1;
    const height = Math.min(worldSize1 - 1, range.z1 + 1) - offsetZ + 1;

    const accumulator = new Float32Array(width * height * 3);

    for (let z = Math.max(0, range.z0 - 1); z <= Math.min(worldSize - 1, range.z1); z++)
    {
        for (let x = Math.max(0, range.x0 - 1); x <= Math.min(worldSize - 1, range.x1); x++)
        {
            if ((x % 2 == 0 && z % 2 == 0) || (x % 2 == 1 && z % 2 == 1))
            {
                AddTriangleNormal(accumulator, width, offsetX, offsetZ, x + 1, z + 1, x + 1, z, x, z);
                AddTriangleNormal(accumulator, width, offsetX, offsetZ, x, z, x, z + 1, x + 1, z + 1);
            }
            else
            {
                AddTriangleNormal(accumulator, width, offsetX, offsetZ, x, z + 1, x + 1, z, x, z);
                AddTriangleNormal(accumulator, width, offsetX, offsetZ, x, z + 1, x + 1, z + 1, x + 1, z);
            }
        }
    }

    for (let z = range.z0; z <= range.z1; z++)
    {
        for (let x = range.x0; x <= range.x1; x++)
        {
            const i = ((z - offsetZ) * width + (x - offsetX)) * 3;
            const nx = accumulator[i];
            const ny = accumulator[i + 1];
            const nz = accumulator[i + 2];
            const length = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
            const j = (z * worldSize1 + x) * 3;

            worldNormals[j] = nx / length;
            worldNormals[j + 1] = ny / length;
            worldNormals[j + 2] = nz / length;
        }
    }
}

// Rewrites every tile that touches the range from the shared world arrays. Tiles overlap by
// one vertex on their borders, so a border vertex is written identically into both tiles and
// hidden tiles are updated too, which keeps the terrain consistent while tiles come and go.
function UpdateTiles(range)
{
    let updated = 0;

    for (let tileZ = 0; tileZ < tilesPerAxis; tileZ++)
    {
        const tileZ0 = tileZ * tileSize;

        if (tileZ0 + tileSize < range.z0 || tileZ0 > range.z1)
        {
            continue;
        }

        for (let tileX = 0; tileX < tilesPerAxis; tileX++)
        {
            const tileX0 = tileX * tileSize;

            if (tileX0 + tileSize < range.x0 || tileX0 > range.x1)
            {
                continue;
            }

            const mesh = tiles[tileZ * tilesPerAxis + tileX];
            const position = mesh.geometry.getAttribute("position");
            const normal = mesh.geometry.getAttribute("normal");
            const vertices = position.array;
            const normals = normal.array;

            for (let z = 0; z < tileSize1; z++)
            {
                const worldZ = tileZ0 + z;

                for (let x = 0; x < tileSize1; x++)
                {
                    const worldX = tileX0 + x;
                    const i = (z * tileSize1 + x) * 3;
                    const j = worldZ * worldSize1 + worldX;

                    vertices[i + 1] = heights[j] * scale;
                    normals[i] = worldNormals[j * 3];
                    normals[i + 1] = worldNormals[j * 3 + 1];
                    normals[i + 2] = worldNormals[j * 3 + 2];
                }
            }

            position.needsUpdate = true;
            normal.needsUpdate = true;
            mesh.geometry.computeBoundingBox();
            mesh.geometry.computeBoundingSphere();

            updated++;
        }
    }

    return updated;
}

// Replaces the current trench with a flat floored rectangular excavation. The cut always
// starts from the pristine terrain, so applying a trench never deepens a previous one.
export function ApplyTrench(parameters)
{
    if (!heights)
    {
        return null;
    }

    const previous = dirtyRange;

    if (previous)
    {
        RestoreRange(previous);
    }

    const frame = GetTrenchFrame(parameters.heading);
    const carveRange = GetCarveRange(parameters, frame);

    let vertices = 0;
    let ceiling = 0;
    let floor = 0;
    let normalRange = null;

    if (carveRange)
    {
        ceiling = Infinity;

        for (let z = carveRange.z0; z <= carveRange.z1; z++)
        {
            for (let x = carveRange.x0; x <= carveRange.x1; x++)
            {
                if (IsInsideTrench(x - halfSize, z - halfSize, parameters, frame))
                {
                    ceiling = Math.min(ceiling, heights[z * worldSize1 + x]);
                }
            }
        }

        if (ceiling !== Infinity)
        {
            // The excavation starts at a flat ceiling plane on the lowest sea floor elevation
            // it covers, so the cut only ever removes terrain, and ends on a flat floor below it.
            floor = ceiling - parameters.depth;

            for (let z = carveRange.z0; z <= carveRange.z1; z++)
            {
                for (let x = carveRange.x0; x <= carveRange.x1; x++)
                {
                    if (IsInsideTrench(x - halfSize, z - halfSize, parameters, frame))
                    {
                        heights[z * worldSize1 + x] = floor;
                        vertices++;
                    }
                }
            }

            normalRange = ClampRange(
            {
                x0: carveRange.x0 - 1,
                z0: carveRange.z0 - 1,
                x1: carveRange.x1 + 1,
                z1: carveRange.z1 + 1
            });

            RecomputeNormals(normalRange);
        }
        else
        {
            ceiling = 0;
        }
    }

    const updatedRange = UnionRange(previous, normalRange);
    const updated = updatedRange ? UpdateTiles(updatedRange) : 0;
    dirtyRange = normalRange;

    return { vertices: vertices, tiles: updated, ceilingElevation: ceiling, floorElevation: floor, range: normalRange };
}

// Puts the untouched procedural terrain and normals back.
export function ResetTerrain()
{
    if (!heights || !dirtyRange)
    {
        return { restored: false, tiles: 0 };
    }

    const range = dirtyRange;

    RestoreRange(range);
    const updated = UpdateTiles(range);
    dirtyRange = null;

    return { restored: true, tiles: updated };
}

// Height of the sea floor at a world position, used by the panel readout and for testing.
export function SampleTerrainHeight(worldX, worldZ)
{
    if (!heights)
    {
        return 0;
    }

    const x = MathUtils.clamp(Math.round(worldX + halfSize), 0, worldSize1 - 1);
    const z = MathUtils.clamp(Math.round(worldZ + halfSize), 0, worldSize1 - 1);

    return heights[z * worldSize1 + x];
}

// Normal of the sea floor at a world position, used for testing.
export function SampleTerrainNormal(worldX, worldZ)
{
    if (!worldNormals)
    {
        return [0, 1, 0];
    }

    const x = MathUtils.clamp(Math.round(worldX + halfSize), 0, worldSize1 - 1);
    const z = MathUtils.clamp(Math.round(worldZ + halfSize), 0, worldSize1 - 1);
    const j = (z * worldSize1 + x) * 3;

    return [worldNormals[j], worldNormals[j + 1], worldNormals[j + 2]];
}

export function GetTrenchState()
{
    return { applied: dirtyRange !== null, range: dirtyRange };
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
