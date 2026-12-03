// 前端构建：Vite lib(IIFE) + React 内联打包 → 独立单文件 client.js（无宿主依赖）
// 产物可直接被任意静态页面 <script src="client.js"> 加载，页面需含 <div id="root">
import { readFile, writeFile, rm, readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url)) // 仓库根/scripts
const webRoot = path.join(root, '..', 'web')
const requireFromWeb = createRequire(path.join(webRoot, 'package.json'))
const viteMod = requireFromWeb('vite')
const build = viteMod.build ?? viteMod.default?.build
const reactMod = requireFromWeb('@vitejs/plugin-react')
const react = reactMod.default ?? reactMod
const pkg = requireFromWeb(path.join(root, '..', 'package.json'))

const outFile = path.join(root, '..', 'client.js')

await build({
  root: webRoot,
  base: './',
  plugins: [react()],
  define: {
    'process.env.NODE_ENV': JSON.stringify('production')
  },
  build: {
    outDir: 'dist-standalone',
    emptyOutDir: true,
    lib: {
      entry: path.join(webRoot, 'src', 'main.tsx'),
      formats: ['iife'],
      name: 'M10ErpClient',
      fileName: () => 'client.js'
    },
    minify: false
  },
  logLevel: 'info',
  buildExtra: null
})

const code = await readFile(path.join(webRoot, 'dist-standalone', 'client.js'), 'utf8')
let css = ''
try {
  const cssName = (await readdir(path.join(webRoot, 'dist-standalone'))).find(f => f.endsWith('.css'))
  if (cssName) css = await readFile(path.join(webRoot, 'dist-standalone', cssName), 'utf8')
} catch { /* 构建未产出样式 */ }

// 壳：注入样式 + 按 script.src 推断 API 基址（部署在子路径时自动适配）
// 页面可先行设置 globalThis.__ERP_API_BASE__ 覆盖默认值（默认 ''，同源 /api/v1）
const shell = `/*! m10-erp client v${pkg.version} - standalone (React bundled) */
(function () {
  try {
    if (${String(css.length > 0)}) {
      const st = document.createElement('style')
      st.textContent = ${JSON.stringify(css)}
      document.head.appendChild(st)
    }
  } catch (e) { /* 样式注入失败不影响逻辑 */ }
  try {
    var s = document.currentScript
    if (s && s.src) {
      var base = s.src.replace(/client\\.js.*$/, '').replace(/\\/$/, '')
      if (typeof globalThis.__ERP_API_BASE__ === 'undefined' || globalThis.__ERP_API_BASE__ === '') {
        globalThis.__ERP_API_BASE__ = base
      }
    }
  } catch (e) { /* 非浏览器环境忽略 */ }
})();
${code}
`

await writeFile(outFile, shell, 'utf8')
await rm(path.join(webRoot, 'dist-standalone'), { recursive: true, force: true })
console.log('client.js written:', outFile)
