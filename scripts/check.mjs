// 语法检查：只解析、不执行（支持 ESM）。用法：node --experimental-vm-modules scripts/check.mjs <file> [<file>...]
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

let bad = 0
for (const file of process.argv.slice(2)) {
  const src = readFileSync(file, 'utf8')
  try {
    new vm.SourceTextModule(src, { identifier: file })
    console.log(`OK   ${file}`)
  } catch (error) {
    bad++
    console.log(`FAIL ${file}\n     ${error.message}`)
  }
}
process.exit(bad === 0 ? 0 : 1)
