import * as THREE from 'three';
export class AdvancedErosionSystem {
    state;
    config;
    resolution;
    cellSize;
    drainage;
    flowAccumulation;
    knickpoints;
    riverNetwork;
    constructor(config){
        this.config = {
            streamPowerLaw: {
                incisionConstant: 1e-6,
                areaExponent: 0.5,
                slopeExponent: 1.0,
                criticalDrainage: 1000
            },
            diffusion: {
                soilDiffusivity: 0.01,
                thermalDiffusivity: 0.001,
                criticalSlope: 35 * Math.PI / 180
            },
            sedimentTransport: {
                grainSizes: [
                    0.1,
                    1.0,
                    10.0,
                    100.0
                ],
                transportCapacity: 1.0,
                depositionRate: 0.1,
                abrasionRate: 0.001
            },
            tectonics: {
                upliftRate: 0.1,
                upliftPattern: 'uniform',
                faultLines: []
            },
            climate: {
                precipitation: 1000,
                temperature: 15,
                vegetationCover: 0.5,
                seasonality: 0.2
            },
            advanced: {
                enableMeandering: true,
                enableMassWasting: true,
                enableGlacialErosion: false,
                enableChemicalWeathering: true,
                enableKnickpointMigration: true,
                timeStep: 100,
                totalTime: 10000
            },
            lithology: {
                hardness: [],
                jointSpacing: [],
                solubility: []
            },
            ...config
        };
        this.resolution = 0;
        this.cellSize = 0;
        this.drainage = [];
        this.knickpoints = [];
        this.riverNetwork = [];
        this.state = {
            elevation: new Float32Array(0),
            drainageArea: new Float32Array(0),
            flowDirection: new Float32Array(0),
            streamPower: new Float32Array(0),
            sedimentThickness: new Float32Array(0),
            rockHardness: new Float32Array(0),
            vegetationCover: new Float32Array(0),
            temperature: new Float32Array(0),
            timeEvolved: 0
        };
        this.flowAccumulation = new Float32Array(0);
    }
    setHeightData(heightData, resolution, realWorldSize) {
        this.resolution = resolution;
        this.cellSize = realWorldSize / resolution;
        const numCells = resolution * resolution;
        this.state.elevation = heightData.slice();
        this.state.drainageArea = new Float32Array(numCells);
        this.state.flowDirection = new Float32Array(numCells);
        this.state.streamPower = new Float32Array(numCells);
        this.state.sedimentThickness = new Float32Array(numCells);
        this.state.timeEvolved = 0;
        this.initializeLithology();
        this.drainage = new Array(numCells);
        for(let i = 0; i < numCells; i++){
            this.drainage[i] = {
                elevation: this.state.elevation[i],
                drainageArea: 0,
                discharge: 0,
                velocity: 0,
                sedimentLoad: new Array(this.config.sedimentTransport.grainSizes.length).fill(0),
                flowDirection: {
                    x: 0,
                    y: 0
                },
                streamPower: 0,
                isChannel: false,
                bankHeight: 0,
                meanderAge: 0
            };
        }
        this.flowAccumulation = new Float32Array(numCells);
        this.calculateFlowAccumulation();
        this.identifyChannels();
    }
    initializeLithology() {
        const numCells = this.resolution * this.resolution;
        if (this.config.lithology.hardness.length === 0) {
            this.state.rockHardness = new Float32Array(numCells);
            for(let i = 0; i < numCells; i++){
                const y = Math.floor(i / this.resolution);
                const x = i % this.resolution;
                const noise1 = this.perlinNoise(x * 0.01, y * 0.01, 42);
                const noise2 = this.perlinNoise(x * 0.05, y * 0.05, 123);
                this.state.rockHardness[i] = 0.3 + 0.4 * noise1 + 0.3 * noise2;
            }
        }
        this.state.vegetationCover = new Float32Array(numCells);
        for(let i = 0; i < numCells; i++){
            const elevation = this.state.elevation[i];
            const slope = this.calculateLocalSlope(i);
            let vegCover = this.config.climate.vegetationCover;
            vegCover *= Math.max(0, 1 - elevation / 1000);
            vegCover *= Math.max(0.1, 1 - slope / (45 * Math.PI / 180));
            this.state.vegetationCover[i] = Math.max(0, Math.min(1, vegCover));
        }
        this.state.temperature = new Float32Array(numCells);
        for(let i = 0; i < numCells; i++){
            const elevation = this.state.elevation[i];
            this.state.temperature[i] = this.config.climate.temperature - elevation * 6.5 / 1000;
        }
    }
    applyAdvancedErosion() {
        console.log('Starting advanced geomorphological simulation...');
        const iterations = Math.floor(this.config.advanced.totalTime / this.config.advanced.timeStep);
        for(let iter = 0; iter < iterations; iter++){
            this.applyTectonicUplift();
            this.calculateFlowAccumulation();
            this.identifyChannels();
            this.applyStreamPowerErosion();
            this.applyHillslopeDiffusion();
            if (this.config.advanced.enableChemicalWeathering) {
                this.applyChemicalWeathering();
            }
            if (this.config.advanced.enableMassWasting) {
                this.applyMassWasting();
            }
            if (this.config.advanced.enableMeandering) {
                this.applyRiverMeandering();
            }
            if (this.config.advanced.enableKnickpointMigration) {
                this.migrateKnickpoints();
            }
            this.simulateSedimentTransport();
            this.state.timeEvolved += this.config.advanced.timeStep;
            if (iter % 10 === 0) {
                const progress = Math.round(iter / iterations * 100);
                console.log(`Geomorphological evolution: ${progress}% (${this.state.timeEvolved} years)`);
            }
        }
        console.log(`Simulation complete: ${this.state.timeEvolved} years of evolution`);
        return this.state.elevation;
    }
    calculateFlowAccumulation() {
        const dirs = [
            [
                -1,
                -1
            ],
            [
                0,
                -1
            ],
            [
                1,
                -1
            ],
            [
                -1,
                0
            ],
            [
                1,
                0
            ],
            [
                -1,
                1
            ],
            [
                0,
                1
            ],
            [
                1,
                1
            ]
        ];
        this.flowAccumulation.fill(1);
        this.state.drainageArea.fill(this.cellSize * this.cellSize);
        const cellsWithElevation = [];
        for(let i = 0; i < this.state.elevation.length; i++){
            cellsWithElevation.push({
                index: i,
                elevation: this.state.elevation[i]
            });
        }
        cellsWithElevation.sort((a, b)=>b.elevation - a.elevation);
        for (const cell of cellsWithElevation){
            const idx = cell.index;
            const y = Math.floor(idx / this.resolution);
            const x = idx % this.resolution;
            let steepestSlope = 0;
            let steepestDir = -1;
            for(let d = 0; d < dirs.length; d++){
                const nx = x + dirs[d][0];
                const ny = y + dirs[d][1];
                if (nx >= 0 && nx < this.resolution && ny >= 0 && ny < this.resolution) {
                    const nIdx = ny * this.resolution + nx;
                    const slope = (this.state.elevation[idx] - this.state.elevation[nIdx]) / (this.cellSize * Math.sqrt(dirs[d][0] * dirs[d][0] + dirs[d][1] * dirs[d][1]));
                    if (slope > steepestSlope) {
                        steepestSlope = slope;
                        steepestDir = d;
                    }
                }
            }
            if (steepestDir >= 0) {
                const nx = x + dirs[steepestDir][0];
                const ny = y + dirs[steepestDir][1];
                const nIdx = ny * this.resolution + nx;
                this.flowAccumulation[nIdx] += this.flowAccumulation[idx];
                this.state.drainageArea[nIdx] += this.state.drainageArea[idx];
                this.state.flowDirection[idx] = steepestDir;
                this.drainage[idx].flowDirection = {
                    x: dirs[steepestDir][0],
                    y: dirs[steepestDir][1]
                };
            }
        }
    }
    identifyChannels() {
        for(let i = 0; i < this.drainage.length; i++){
            this.drainage[i].isChannel = this.state.drainageArea[i] > this.config.streamPowerLaw.criticalDrainage;
            if (this.drainage[i].isChannel) {
                const precipitationRate = this.config.climate.precipitation / (365 * 24 * 3600);
                this.drainage[i].discharge = this.state.drainageArea[i] * precipitationRate;
            }
        }
    }
    applyStreamPowerErosion() {
        for(let i = 0; i < this.state.elevation.length; i++){
            if (!this.drainage[i].isChannel) continue;
            const area = this.state.drainageArea[i];
            const slope = this.calculateLocalSlope(i);
            if (slope <= 0) continue;
            const K = this.config.streamPowerLaw.incisionConstant * this.state.rockHardness[i];
            const m = this.config.streamPowerLaw.areaExponent;
            const n = this.config.streamPowerLaw.slopeExponent;
            const streamPower = K * Math.pow(area, m) * Math.pow(slope, n);
            this.state.streamPower[i] = streamPower;
            const climateMultiplier = this.config.climate.precipitation / 1000;
            const vegetationProtection = 1 - this.state.vegetationCover[i] * 0.8;
            const erosionRate = streamPower * climateMultiplier * vegetationProtection * this.config.advanced.timeStep;
            this.state.elevation[i] -= erosionRate;
            this.drainage[i].elevation = this.state.elevation[i];
        }
    }
    applyHillslopeDiffusion() {
        const newElevation = this.state.elevation.slice();
        for(let y = 1; y < this.resolution - 1; y++){
            for(let x = 1; x < this.resolution - 1; x++){
                const idx = y * this.resolution + x;
                const slope = this.calculateLocalSlope(idx);
                let diffusivity = this.config.diffusion.soilDiffusivity;
                diffusivity *= 1 - this.state.vegetationCover[idx] * 0.5;
                if (this.state.temperature[idx] < 5) {
                    diffusivity *= 1.5;
                }
                if (slope > this.config.diffusion.criticalSlope) {
                    diffusivity += this.config.diffusion.thermalDiffusivity * (slope - this.config.diffusion.criticalSlope);
                }
                const neighbors = [
                    this.state.elevation[idx - this.resolution],
                    this.state.elevation[idx + this.resolution],
                    this.state.elevation[idx - 1],
                    this.state.elevation[idx + 1]
                ];
                const laplacian = neighbors.reduce((sum, h)=>sum + h, 0) - 4 * this.state.elevation[idx];
                newElevation[idx] += diffusivity * laplacian * this.config.advanced.timeStep / (this.cellSize * this.cellSize);
            }
        }
        this.state.elevation = newElevation;
    }
    applyChemicalWeathering() {
        for(let i = 0; i < this.state.elevation.length; i++){
            const temperature = this.state.temperature[i];
            const precipitation = this.config.climate.precipitation;
            const temperatureEffect = Math.exp((temperature - 15) / 10);
            const precipitationEffect = Math.min(2.0, precipitation / 1000);
            const rockSolubility = this.state.rockHardness[i] < 0.5 ? 2.0 : 0.5;
            const weatheringRate = 1e-8 * temperatureEffect * precipitationEffect * rockSolubility * this.config.advanced.timeStep;
            this.state.elevation[i] -= weatheringRate;
            if (weatheringRate > 0) {
                this.state.vegetationCover[i] = Math.min(1.0, this.state.vegetationCover[i] + weatheringRate * 1000);
            }
        }
    }
    applyMassWasting() {
        const criticalSlope = 35 * Math.PI / 180;
        for(let i = 0; i < this.state.elevation.length; i++){
            const slope = this.calculateLocalSlope(i);
            if (slope > criticalSlope) {
                const y = Math.floor(i / this.resolution);
                const x = i % this.resolution;
                const flowDir = this.drainage[i].flowDirection;
                const targetX = x + flowDir.x;
                const targetY = y + flowDir.y;
                if (targetX >= 0 && targetX < this.resolution && targetY >= 0 && targetY < this.resolution) {
                    const targetIdx = targetY * this.resolution + targetX;
                    const slopeExcess = slope - criticalSlope;
                    const landslideVolume = slopeExcess * this.cellSize * this.cellSize * 0.1;
                    this.state.vegetationCover[i] *= 0.5;
                    this.state.elevation[i] -= landslideVolume / (this.cellSize * this.cellSize);
                    this.state.elevation[targetIdx] += landslideVolume / (this.cellSize * this.cellSize) * 0.8;
                }
            }
        }
    }
    applyTectonicUplift() {
        const upliftRate = this.config.tectonics.upliftRate * this.config.advanced.timeStep / 1000;
        for(let i = 0; i < this.state.elevation.length; i++){
            let uplift = upliftRate;
            switch(this.config.tectonics.upliftPattern){
                case 'dome':
                    const centerX = this.resolution / 2;
                    const centerY = this.resolution / 2;
                    const x = i % this.resolution;
                    const y = Math.floor(i / this.resolution);
                    const distFromCenter = Math.sqrt((x - centerX) ** 2 + (y - centerY) ** 2) / (this.resolution / 2);
                    uplift *= Math.max(0, 1 - distFromCenter);
                    break;
                case 'ridge':
                    const ridgeY = this.resolution / 2;
                    const currentY = Math.floor(i / this.resolution);
                    const distFromRidge = Math.abs(currentY - ridgeY) / (this.resolution / 2);
                    uplift *= Math.max(0, 1 - distFromRidge);
                    break;
                case 'random':
                    uplift *= 0.5 + Math.random();
                    break;
            }
            this.state.elevation[i] += uplift;
        }
        for (const fault of this.config.tectonics.faultLines){
            this.applyFaultOffset(fault);
        }
    }
    applyFaultOffset(fault) {
        const dx = fault.x2 - fault.x1;
        const dy = fault.y2 - fault.y1;
        const length = Math.sqrt(dx * dx + dy * dy);
        for(let i = 0; i < this.state.elevation.length; i++){
            const x = i % this.resolution;
            const y = Math.floor(i / this.resolution);
            const distToFault = Math.abs(dy * x - dx * y + fault.x2 * fault.y1 - fault.y2 * fault.x1) / length;
            if (distToFault < 5) {
                const crossProduct = (x - fault.x1) * dy - (y - fault.y1) * dx;
                const offset = crossProduct > 0 ? fault.offset : -fault.offset;
                this.state.elevation[i] += offset * this.config.advanced.timeStep / 1000;
            }
        }
    }
    applyRiverMeandering() {
        for(let i = 0; i < this.drainage.length; i++){
            if (!this.drainage[i].isChannel) continue;
            const discharge = this.drainage[i].discharge;
            if (discharge < 1.0) continue;
            this.drainage[i].meanderAge += this.config.advanced.timeStep;
            if (this.drainage[i].meanderAge > 1000) {
                const y = Math.floor(i / this.resolution);
                const x = i % this.resolution;
                const lateralDir = Math.random() > 0.5 ? 1 : -1;
                const perpX = -this.drainage[i].flowDirection.y * lateralDir;
                const perpY = this.drainage[i].flowDirection.x * lateralDir;
                const targetX = x + perpX;
                const targetY = y + perpY;
                if (targetX >= 0 && targetX < this.resolution && targetY >= 0 && targetY < this.resolution) {
                    const targetIdx = targetY * this.resolution + targetX;
                    const erosionAmount = discharge * 1e-8 * this.config.advanced.timeStep;
                    this.state.elevation[targetIdx] -= erosionAmount;
                    this.drainage[i].bankHeight += erosionAmount * 0.5;
                }
            }
        }
    }
    migrateKnickpoints() {
        for(let i = 0; i < this.drainage.length; i++){
            if (!this.drainage[i].isChannel) continue;
            const slope = this.calculateLocalSlope(i);
            if (slope > 0.1) {
                const migrationRate = this.state.streamPower[i] * 1e-6 * this.config.advanced.timeStep;
                for(let j = 0; j < this.drainage.length; j++){
                    const flowDir = this.state.flowDirection[j];
                    const y = Math.floor(j / this.resolution);
                    const x = j % this.resolution;
                    const dirs = [
                        [
                            -1,
                            -1
                        ],
                        [
                            0,
                            -1
                        ],
                        [
                            1,
                            -1
                        ],
                        [
                            -1,
                            0
                        ],
                        [
                            1,
                            0
                        ],
                        [
                            -1,
                            1
                        ],
                        [
                            0,
                            1
                        ],
                        [
                            1,
                            1
                        ]
                    ];
                    if (flowDir >= 0 && flowDir < dirs.length) {
                        const targetX = x + dirs[flowDir][0];
                        const targetY = y + dirs[flowDir][1];
                        const targetIdx = targetY * this.resolution + targetX;
                        if (targetIdx === i) {
                            this.state.elevation[j] -= migrationRate;
                        }
                    }
                }
            }
        }
    }
    simulateSedimentTransport() {
        for(let i = 0; i < this.drainage.length; i++){
            if (!this.drainage[i].isChannel) continue;
            const velocity = Math.sqrt(this.drainage[i].discharge / (this.cellSize * 1.0));
            for(let grainIdx = 0; grainIdx < this.config.sedimentTransport.grainSizes.length; grainIdx++){
                const grainSize = this.config.sedimentTransport.grainSizes[grainIdx];
                const criticalVelocity = this.calculateCriticalVelocity(grainSize);
                if (velocity > criticalVelocity) {
                    const entrainmentRate = (velocity - criticalVelocity) * 0.001 * this.config.advanced.timeStep;
                    this.drainage[i].sedimentLoad[grainIdx] += entrainmentRate;
                    this.state.elevation[i] -= entrainmentRate / 10;
                } else if (velocity < criticalVelocity * 0.5) {
                    const depositionAmount = this.drainage[i].sedimentLoad[grainIdx] * this.config.sedimentTransport.depositionRate;
                    this.drainage[i].sedimentLoad[grainIdx] -= depositionAmount;
                    this.state.elevation[i] += depositionAmount / 10;
                    this.state.sedimentThickness[i] += depositionAmount / 10;
                }
                this.drainage[i].sedimentLoad[grainIdx] *= 1 - this.config.sedimentTransport.abrasionRate;
            }
        }
    }
    calculateCriticalVelocity(grainSize) {
        if (grainSize < 0.1) return 0.1;
        return 0.01 * Math.sqrt(grainSize);
    }
    calculateLocalSlope(index) {
        const y = Math.floor(index / this.resolution);
        const x = index % this.resolution;
        if (x === 0 || x === this.resolution - 1 || y === 0 || y === this.resolution - 1) {
            return 0;
        }
        const dzdx = (this.state.elevation[index + 1] - this.state.elevation[index - 1]) / (2 * this.cellSize);
        const dzdy = (this.state.elevation[index + this.resolution] - this.state.elevation[index - this.resolution]) / (2 * this.cellSize);
        return Math.sqrt(dzdx * dzdx + dzdy * dzdy);
    }
    perlinNoise(x, y, seed) {
        let value = 0;
        let amplitude = 1;
        let frequency = 1;
        for(let i = 0; i < 4; i++){
            value += amplitude * Math.sin(frequency * x + seed) * Math.cos(frequency * y + seed * 2);
            amplitude *= 0.5;
            frequency *= 2;
        }
        return (value + 1) / 2;
    }
    updateConfig(newConfig) {
        this.config = {
            ...this.config,
            ...newConfig
        };
    }
    getConfig() {
        return {
            ...this.config
        };
    }
    getErosionResults() {
        return {
            elevation: this.state.elevation,
            drainageArea: this.state.drainageArea,
            streamPower: this.state.streamPower,
            sedimentThickness: this.state.sedimentThickness,
            vegetationCover: this.state.vegetationCover,
            timeEvolved: this.state.timeEvolved,
            riverNetwork: this.riverNetwork,
            knickpoints: this.knickpoints
        };
    }
    simulateGlacialErosion() {
        console.log('Glacial erosion simulation not yet implemented');
    }
    createRealisticRiverNetwork() {
        this.riverNetwork = [];
        for(let i = 0; i < this.drainage.length; i++){
            if (this.drainage[i].isChannel && this.state.drainageArea[i] > this.config.streamPowerLaw.criticalDrainage * 2) {
                const river = this.traceRiverPath(i);
                if (river.length > 10) {
                    this.riverNetwork.push(river);
                }
            }
        }
    }
    traceRiverPath(startIndex) {
        const path = [];
        let currentIndex = startIndex;
        while(currentIndex >= 0 && currentIndex < this.drainage.length){
            const y = Math.floor(currentIndex / this.resolution);
            const x = currentIndex % this.resolution;
            path.push({
                x,
                y
            });
            const flowDir = this.state.flowDirection[currentIndex];
            if (flowDir < 0) break;
            const dirs = [
                [
                    -1,
                    -1
                ],
                [
                    0,
                    -1
                ],
                [
                    1,
                    -1
                ],
                [
                    -1,
                    0
                ],
                [
                    1,
                    0
                ],
                [
                    -1,
                    1
                ],
                [
                    0,
                    1
                ],
                [
                    1,
                    1
                ]
            ];
            const nextX = x + dirs[flowDir][0];
            const nextY = y + dirs[flowDir][1];
            if (nextX < 0 || nextX >= this.resolution || nextY < 0 || nextY >= this.resolution) break;
            currentIndex = nextY * this.resolution + nextX;
            if (path.length > 1000) break;
        }
        return path;
    }
}
