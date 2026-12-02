// DSH 插件服务端契约：export apply(ctx, config)
// - 初始化本地引擎（node:sqlite，数据目录 ~/.dsh-erp/data，可用 config.dataDir / 环境变量 DSH_ERP_DATA_DIR 覆盖）
// - 经宿主 webServer 挂载 ${routePrefix}/client.js 与 ${routePrefix}/api/*
// - ctx.effect 登记清理；初始化失败如实上抛 { ok:false, message }
import { createEngine } from './app.mjs'

const PANEL_ID = 'dsh-erp.main'
const ROUTE_PREFIX_DEFAULT = '/dsh-erp'

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', c => chunks.push(c))
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

function engineResponseToNode(res, res2) {
  res2.statusCode = res.status
  const headers = { 'Cache-Control': 'no-store' }
  if (res.raw) {
    headers['Content-Type'] = res.contentType ?? 'application/octet-stream'
    if (res.filename) headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(res.filename)}`
    res2.writeHead(res.status, headers)
    res2.end(res.raw)
  } else {
    headers['Content-Type'] = 'application/json; charset=utf-8'
    res2.writeHead(res.status, headers)
    res2.end(res.json === undefined || res.json === null ? '' : JSON.stringify(res.json))
  }
}

// 兼容两种宿主回调形态：Node 风格 (req,res) 或契约风格 (request) -> response
function wrapHandler(handler) {
  return async (a, b) => {
    if (b && typeof b.end === 'function') {
      const req = a, res = b
      const url = new URL(req.url, 'http://127.0.0.1')
      const rawBody = ['POST', 'PUT', 'DELETE'].includes(req.method) ? await readBody(req) : null
      const result = handler({
        method: req.method,
        path: url.pathname,
        query: url.searchParams,
        headers: req.headers,
        rawBody
      })
      const r = await Promise.resolve(result)
      engineResponseToNode(r, res)
      return undefined
    }
    return handler(a)
  }
}

export async function apply(ctx, config = {}) {
  const routePrefix = String(config.routePrefix ?? ROUTE_PREFIX_DEFAULT)
  void routePrefix
  let engine
  try {
    engine = createEngine(config)
  } catch (e) {
    // cordis Effect 语义：apply 须 resolve 为 void|Disposable；失败以 Error 上抛（携带 ok/message）
    const err = new Error(`本地数据初始化失败：${e?.message ?? e}`)
    err.ok = false
    throw err
  }

  const API_PREFIX = '/api/m10-erp'

  function handleRequest(req) {
    const { method, path, query, headers, rawBody } = req
    if (method === 'OPTIONS') {
      return { status: 204, json: null }
    }
    if (!path.startsWith(`${API_PREFIX}/`)) {
      return { status: 404, json: { code: 'NOT_FOUND', message: 'Not found' } }
    }
    let apiPath
    if (path.startsWith(`${API_PREFIX}/v1/`)) apiPath = path.slice(`${API_PREFIX}/v1`.length)
    else if (path.startsWith(`${API_PREFIX}/api/v1/`)) apiPath = path.slice(`${API_PREFIX}/api/v1`.length)
    else apiPath = path.slice(API_PREFIX.length)
    // 宿主渲染层 fetch 走 BASE('/api/m10-erp') + '/api/v1' 双前缀，兼容两种形态
    if (apiPath.startsWith('/api/v1/')) apiPath = apiPath.slice('/api/v1'.length)
    return engine.handle(method, apiPath, { headers, body: null, rawBody, query })
  }

  const handler = wrapHandler(req => {
    const r = handleRequest(req)
    if (r.cors) return { ...r, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } }
    return r
  })

  const registerVia = (webServer) => {
    if (!webServer || typeof webServer.register !== 'function') return false
    // 只挂 handler：宿主分派规则是 route 有 resource 时一切请求走 serveResource
    // （仅 GET/HEAD，POST 得 405）；handler 形态则全部方法都进 Node (req,res)
    webServer.register({ kind: 'prefix', path: API_PREFIX, handler })
    return true
  }
  // cordis 服务解析：webServer 可能晚于本插件就绪，ctx.inject 会在可用时回调
  ctx.inject(['webServer'], scope => { registerVia(scope.webServer) })

  ctx.effect(() => () => {
    try { engine.close() } catch { /* 已关闭 */ }
  })

  // cordis Effect 语义：成功须 resolve 为 void（返回值会被当作 Disposable 校验）
}

export { PANEL_ID }
