import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { buildOpenApiDocument } from '../packages/contracts/dist/openapi.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const output = resolve(root, 'docs/openapi.json')
writeFileSync(output, `${JSON.stringify(buildOpenApiDocument(), null, 2)}\n`)
console.log(`wrote ${output}`)
