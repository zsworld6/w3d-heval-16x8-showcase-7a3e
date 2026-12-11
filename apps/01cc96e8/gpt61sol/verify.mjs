import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'

const browser = await chromium.launch({ args: ['--no-sandbox'] })
try {
  const page = await browser.newPage()
  await page.goto(process.env.TEST_URL || 'http://localhost:8000')
  const result = await page.evaluate(async () => {
    const { TerrainBuilder } = await import('/app/core/TerrainBuilder.js')
    const terrain = new TerrainBuilder(document.createElement('canvas'))
    terrain.generateTerrain()
    terrain.setMode('brush')
    const camera = terrain.getCamera().position.toArray().join(',')
    const project = JSON.parse(terrain.exportProject())
    project.heightData[12] = 123.123456789
    project.gridVisible = false
    terrain.importProject(JSON.stringify(project))
    terrain.importProject(JSON.stringify(project))
    const snapshot = terrain.exportProject()
    let rejected = 0
    const invalid = ['', '{', ...[
      d => { d.version = 'unknown' },
      d => { delete d.config.seed },
      d => { d.config.size = '5' },
      d => { d.heightData.pop() },
      d => { d.heightData[0] = null },
      d => { d.gridVisible = 1 }
    ].map(change => {
      const copy = structuredClone(project)
      change(copy)
      return JSON.stringify(copy)
    })]
    for (const file of invalid) {
      try { terrain.importProject(file) } catch { rejected++ }
    }
    const exported = JSON.parse(terrain.exportProject())
    const unchanged = JSON.parse(snapshot)
    delete exported.timestamp
    delete unchanged.timestamp
    return {
      exact: exported.heightData[12] === project.heightData[12],
      stable: JSON.stringify(exported) === JSON.stringify(unchanged),
      rejected,
      grid: terrain.isGridVisible(),
      camera: camera === terrain.getCamera().position.toArray().join(','),
      mode: terrain.getMode()
    }
  })
  assert.deepEqual(result, { exact: true, stable: true, rejected: 8, grid: false, camera: true, mode: 'brush' })
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  console.log('Project round-trip, validation, repeated import, camera, mode, and mobile checks passed.')
} finally {
  await browser.close()
}
