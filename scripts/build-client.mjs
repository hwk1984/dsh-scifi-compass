// 把 core/*.js 与 src/glue.js 拼进单文件的 client.js。
//
// DSH 的客户端 bundle 必须是 `window.__ModuleLoader__.load({ id, factory })` 形式，
// 工厂里只有 require，不能 import 本地模块；所以源码分散、产物单文件。
// 每个源文件包进独立 IIFE（各模块都有 clamp 这类同名小工具，不能共用一个作用域）。
//
// 用法：node scripts/build-client.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

/** 去掉顶层 export：内容进 IIFE 后是局部变量 */
function inline(file) {
  const text = readFileSync(join(root, file), 'utf8')
  return text
    .replace(/^export\s+(?=(?:const|let|var|function|class|async\s+function)\b)/gm, '')
    .replace(/^export\s+\{[^}]*\}\s*;?\s*$/gm, '')
}

/** 一个源文件 → 一个 IIFE，return 指定的导出名 */
function region(name, file, exported) {
  const body = inline(file)
    .split('\n')
    .map((line) => (line ? '      ' + line : line))
    .join('\n')
  return `    const ${name} = (function () {
${body}
      return { ${exported.join(', ')} };
    })();
    const { ${exported.join(', ')} } = ${name};
`
}

/** 胶水层直接放在工厂作用域里（它要访问 react 与上面的导出） */
function glue() {
  return inline('src/glue.js')
    .split('\n')
    .map((line) => (line ? '    ' + line : line))
    .join('\n')
}

const banner = `/*!
 * dsh-scifi-compass —— client bundle（**生成物，请勿手改**）
 *
 * 由 scripts/build-client.mjs 从以下源码拼成：
 *   core/chord.js   弦图渲染核心
 *   core/drive.js   会话事件 → 弦的映射
 *   src/glue.js     DSH 集成（shell.overlay / rAF / 会话订阅）
 *
 * 改完源码后执行： node scripts/build-client.mjs
 */`

const out = `${banner}
window.__ModuleLoader__.load({
  id: "dsh-scifi-compass",
  factory: (require) => {
    const module = { exports: {} };
    const exports = module.exports;

    const react = require("react");

    // #region core/chord.js
${region('chordModule', 'core/chord.js', ['TYPES', 'TYPE_META', 'createChord'])}
    // #endregion

    // #region core/drive.js
${region('driveModule', 'core/drive.js', ['classifyTool', 'createDriver'])}
    // #endregion

    // #region core/sim.js
${region('simModule', 'core/sim.js', ['createSimulator'])}
    // #endregion

    // #region src/glue.js
${glue()}
    // #endregion

    exports.inject = ["slots", "sessions"];
    exports.apply = apply;
    return module.exports;
  },
});
`

writeFileSync(join(root, 'client.js'), out)
console.log(`client.js written: ${out.length} bytes`)
