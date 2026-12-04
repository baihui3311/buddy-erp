#!/usr/bin/env node
// buddy-erp MCP Server（stdio，零依赖）
// ---------------------------------------------------------------
// 将本地进销存 ERP 引擎包装为 MCP（Model Context Protocol）工具服务：
// - 协议：JSON-RPC 2.0，按行分隔的 JSON 消息（MCP stdio 传输）
// - 引擎：复用 server/app.mjs 的 createEngine + engine.handle，业务零改动
// - 会话：启动即自动解锁（口令取环境变量 DSH_ERP_PASSCODE，默认空），
//         会话过期（30 分钟 TTL）时自动重新解锁并重试一次
// - 数据：落 ~/.m10-erp/data/（可用环境变量 ERP_DATA_DIR 覆盖；旧 ~/.dsh-erp 数据自动迁移）
// - 日志：仅写 stderr，stdout 保留给协议
// 注意：引擎为单文件库设计，请勿与 launcher.mjs serve 同时写同一数据目录。
// ---------------------------------------------------------------
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import readline from 'node:readline'
import { createEngine } from '../server/app.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SERVER_NAME = 'buddy-erp'
// 版本号单一来源：跟随仓库根 package.json，不再硬编码（避免版本漂移）
const SERVER_VERSION = JSON.parse(
  readFileSync(path.join(HERE, '..', 'package.json'), 'utf8')
).version
const PROTOCOL_VERSION = '2024-11-05'

// ---------------------------------------------------------------- 引擎与会话
const engine = createEngine({})
let sessionToken = null

function log(...args) {
  process.stderr.write(`[${new Date().toISOString()}] ${args.join(' ')}\n`)
}

function apiCall(method, apiPath, { body = undefined, query = {} } = {}, { retried = false } = {}) {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v))
  }
  const headers = { 'accept-language': 'zh-CN' }
  if (sessionToken) headers.authorization = `Bearer ${sessionToken}`
  if (body !== undefined) headers['content-type'] = 'application/json'
  const res = engine.handle(method, apiPath, {
    headers,
    body: body === undefined ? null : body,
    rawBody: null,
    query: qs
  })
  // 会话过期：自动重新解锁并重试一次
  if (res.status === 401 && !retried) {
    log('session expired, re-unlocking')
    sessionToken = null
    unlock()
    return apiCall(method, apiPath, { body, query }, { retried: true })
  }
  return res
}

function unlock() {
  const passcode = process.env.ERP_PASSCODE ?? process.env.DSH_ERP_PASSCODE ?? ''
  const res = engine.handle('POST', '/session/unlock', {
    headers: { 'content-type': 'application/json', 'accept-language': 'zh-CN' },
    body: { passcode },
    rawBody: null,
    query: new URLSearchParams()
  })
  if (res.status === 200 && res.json?.token) {
    sessionToken = res.json.token
    log('session unlocked')
    return true
  }
  log(`unlock failed: ${res.status} ${JSON.stringify(res.json ?? {})}`)
  return false
}

// ---------------------------------------------------------------- 工具目录
// 每个工具：name / description（写清业务用途与适用场景，Agent 靠它判断何时调用）
//          inputSchema（JSON Schema）/ handler(args) -> { ok, status, data }
const N = { type: 'number' }
const S = { type: 'string' }

const TOOLS = [
  // —— 主数据（读）——
  {
    name: 'list_materials',
    description: '查询物料档案列表。按编码/名称关键字搜索，返回物料编码、名称、规格、单位、批次管理标记、分类等。适用：建单前查物料 ID、核对物料信息。',
    inputSchema: {
      type: 'object', properties: {
        keyword: { ...S, description: '关键字，匹配编码/名称/规格' },
        page: { ...N, description: '页码，从 1 开始，默认 1' },
        size: { ...N, description: '每页条数，默认 20' }
      }
    },
    handler: a => apiCall('GET', '/materials', { query: a })
  },
  {
    name: 'list_partners',
    description: '查询往来单位（客户/供应商）列表。type：1=供应商、2=客户、3=既供又销。适用：建单前查往来单位 ID、核对联系方式与应收应付。',
    inputSchema: {
      type: 'object', properties: {
        keyword: { ...S, description: '关键字，匹配编码/名称' },
        type: { ...N, description: '类型筛选：1 供应商 / 2 客户 / 3 两者' },
        page: { ...N }, size: { ...N }
      }
    },
    handler: a => apiCall('GET', '/partners', { query: a })
  },
  {
    name: 'list_warehouses',
    description: '查询仓库列表（编码、名称、启用状态）。适用：建单前查仓库 ID。',
    inputSchema: { type: 'object', properties: { keyword: S } },
    handler: a => apiCall('GET', '/warehouses', { query: a })
  },
  {
    name: 'list_accounts',
    description: '查询结算账户列表（现金、银行账户等，含默认账户标记）。适用：创建收款/付款/转账单前查账户 ID。',
    inputSchema: { type: 'object', properties: {} },
    handler: () => apiCall('GET', '/accounts')
  },
  {
    name: 'list_uoms',
    description: '查询计量单位列表（编码、名称）。适用：创建物料前确认单位。',
    inputSchema: { type: 'object', properties: {} },
    handler: () => apiCall('GET', '/uoms')
  },

  // —— 单据 ——
  {
    name: 'list_bills',
    description: '查询业务单据列表。type：9=采购订单、1=采购入库、5=采购退货、2=销售出库、6=销售退货、3=库存调拨、4=库存盘点；state：0=草稿、1=已提交、2=已审核、3=已执行、4=已关闭。适用：查单进度、找单号、核对单据状态。',
    inputSchema: {
      type: 'object', properties: {
        type: { ...N, description: '单据类型，见描述' },
        state: { ...N, description: '状态：0 草稿 / 1 已提交 / 2 已审核 / 3 已执行 / 4 已关闭' },
        keyword: { ...S, description: '关键字，匹配单号/往来单位' },
        dateFrom: { ...S, description: '起始日期 YYYY-MM-DD' },
        dateTo: { ...S, description: '截止日期 YYYY-MM-DD' },
        page: { ...N }, size: { ...N }
      }
    },
    handler: a => apiCall('GET', '/bills', { query: a })
  },
  {
    name: 'get_bill',
    description: '查询单张业务单据详情：表头 + 全部分录（物料、数量、单价、批次、金额）与状态流转记录。适用：审核前核对明细、查询下推来源。',
    inputSchema: { type: 'object', properties: { id: { ...N, description: '单据 ID' } }, required: ['id'] },
    handler: a => apiCall('GET', `/bills/${a.id}`)
  },
  {
    name: 'create_bill',
    description: '创建业务单据（草稿）。type：1=采购入库（需 warehouseId+partnerId，入库类单价必须>0，批次管理物料必须给 batchNo）、2=销售出库、3=库存调拨（还需 toWarehouseId 且不等于调出仓）、4=库存盘点（qty 可为负表示盘亏）、5=采购退货、6=销售退货、9=采购订单。采购入库可传 sourceBillId 关联已审核采购订单下推收货。创建后为草稿，需依次 bill_action 提交→审核→执行入账。',
    inputSchema: {
      type: 'object', properties: {
        type: { ...N, description: '单据类型：9 采购订单 / 1 采购入库 / 2 销售出库 / 5 采购退货 / 6 销售退货 / 3 库存调拨 / 4 库存盘点' },
        billDate: { ...S, description: '单据日期 YYYY-MM-DD，默认今天' },
        warehouseId: { ...N, description: '仓库 ID（调拨为调出仓）' },
        toWarehouseId: { ...N, description: '调入仓库 ID，仅库存调拨(type=3)必填' },
        partnerId: { ...N, description: '往来单位 ID（采购类=供应商，销售类=客户）' },
        sourceBillId: { ...N, description: '来源采购订单 ID，仅采购入库下推收货时传' },
        remark: { ...S, description: '备注' },
        lines: {
          type: 'array', description: '分录列表', items: {
            type: 'object', properties: {
              materialId: { ...N, description: '物料 ID' },
              qty: { ...N, description: '数量（盘点可为负）' },
              price: { ...N, description: '单价（入库类必填且>0）' },
              batchNo: { ...S, description: '批次号（批次管理物料必填）' },
              remark: S
            }, required: ['materialId', 'qty']
          }
        }
      }, required: ['type', 'warehouseId', 'lines']
    },
    handler: a => apiCall('POST', '/bills', { body: a })
  },
  {
    name: 'bill_action',
    description: '对业务单据执行状态流转动作。action：submit=提交（草稿→已提交）、approve=审核（→已审核）、execute=执行入账（→已执行，库存/应收应付随之变动）、reverse=反审核冲回（已执行→已审核，冲销入账）、close=关闭、reopen=重新打开。执行与冲回直接改动库存与账务，操作前务必向用户确认单号与明细。',
    inputSchema: {
      type: 'object', properties: {
        id: { ...N, description: '单据 ID' },
        action: { type: 'string', enum: ['submit', 'approve', 'execute', 'reverse', 'close', 'reopen'], description: '动作' }
      }, required: ['id', 'action']
    },
    handler: a => apiCall('POST', `/bills/${a.id}/${a.action}`, { body: {} })
  },

  // —— 库存 ——
  {
    name: 'stock_balances',
    description: '查询库存结存（移动加权平均）：物料、仓库、结存数量、加权单价、结存金额。适用：「现在还有多少货」类问题。',
    inputSchema: {
      type: 'object', properties: {
        warehouseId: { ...N, description: '仓库 ID，不传查全部仓库' },
        keyword: { ...S, description: '物料编码/名称关键字' },
        onlyPositive: { type: 'boolean', description: '仅看有结存的物料' }
      }
    },
    handler: a => apiCall('GET', '/stock/balances', { query: a })
  },
  {
    name: 'stock_batches',
    description: '查询批次余额（批次先进先出）：按批次号的库存分布与批次成本。适用：批次管理物料的有效期/批次追溯。',
    inputSchema: {
      type: 'object', properties: {
        warehouseId: N, keyword: S
      }
    },
    handler: a => apiCall('GET', '/stock/batches', { query: a })
  },
  {
    name: 'stock_ledger',
    description: '查询收发流水：逐笔出入库记录（单号、物料、数量、方向、时间）。适用：追溯某物料/批次的进出历史、勾稽核对。',
    inputSchema: {
      type: 'object', properties: {
        warehouseId: N, keyword: S,
        dateFrom: S, dateTo: S,
        take: { ...N, description: '返回条数上限，默认 50' }
      }
    },
    handler: a => apiCall('GET', '/stock/ledger', { query: a })
  },

  // —— 财务 ——
  {
    name: 'list_finance_bills',
    description: '查询财务单据（收款/付款/转账）。kind：1=收款（关联销售出库）、2=付款（关联采购入库）、3=转账；state：0=草稿、1=已提交、2=已审核、3=已执行。适用：查收付款进度、找待核销单。',
    inputSchema: {
      type: 'object', properties: {
        kind: { ...N, description: '1 收款 / 2 付款 / 3 转账' },
        state: N, keyword: S, page: N, size: N
      }
    },
    handler: a => apiCall('GET', '/finance-bills', { query: a })
  },
  {
    name: 'open_bills',
    description: '查询可核销的业务单据（已执行未结清的销售出库/采购入库，含余额）。适用：收款/付款前查该客户或供应商的未结清单据与金额。',
    inputSchema: {
      type: 'object', properties: {
        partnerId: { ...N, description: '往来单位 ID' }
      }, required: ['partnerId']
    },
    handler: a => apiCall('GET', '/finance-bills/open-bills', { query: a })
  },
  {
    name: 'create_finance_bill',
    description: '创建财务单据（草稿）。kind：1=收款、2=付款、3=转账。收款/付款需 settlementLines 关联业务单据核销（先调 open_bills 查可核销单），转账需转出/转入账户。创建后需依次 finance_bill_action 提交→审核→执行。',
    inputSchema: { type: 'object', description: '完整请求体透传：kind、billDate、accountId、settlementLines[{billId,amount}]、transferLines 等，字段与 ERP 财务单据接口一致', properties: {} },
    handler: a => apiCall('POST', '/finance-bills', { body: a })
  },
  {
    name: 'finance_bill_action',
    description: '对财务单据执行状态流转：submit=提交、approve=审核、execute=执行入账、reverse=冲回、close=关闭、reopen=重开。执行与冲回改动账户余额与应收应付，操作前务必向用户确认。',
    inputSchema: {
      type: 'object', properties: {
        id: N, action: { type: 'string', enum: ['submit', 'approve', 'execute', 'reverse', 'close', 'reopen'] }
      }, required: ['id', 'action']
    },
    handler: a => apiCall('POST', `/finance-bills/${a.id}/${a.action}`, { body: {} })
  },

  // —— 报表（R02–R14 十三张，统一入口）——
  {
    name: 'get_report',
    description: '获取经营报表数据（JSON）。report 可选 13 张：R02 inventory-summary 进销存汇总、R03 stock-status 库存状况、R04 stock-aging 库龄分析、R05 in-out-balance 收发存月报、R06 purchase-analysis 采购分析、R07 sales-analysis 销售分析、R08 ar-ap-aging 应收应付账龄、R09 gross-margin 毛利分析、R10 turnover 库存周转、R11 dashboard 经营看板、R12 batch-summary 批次进销存汇总、R13 batch-status 批次库存状况、R14 batch-io 批次收发存月报。R06/R07/R09 等期间报表建议传 dateFrom/dateTo。xlsx 导出走 erp_api_request 的 format=xlsx。',
    inputSchema: {
      type: 'object', properties: {
        report: { type: 'string', enum: ['inventory-summary', 'stock-status', 'stock-aging', 'in-out-balance', 'purchase-analysis', 'sales-analysis', 'ar-ap-aging', 'gross-margin', 'turnover', 'dashboard', 'batch-summary', 'batch-status', 'batch-io'], description: '报表标识' },
        dateFrom: { ...S, description: '期间起 YYYY-MM-DD' },
        dateTo: { ...S, description: '期间止 YYYY-MM-DD' },
        warehouseId: N, keyword: S
      }, required: ['report']
    },
    handler: a => apiCall('GET', `/reports/${a.report}`, { query: a })
  },

  // —— 系统 ——
  {
    name: 'erp_info',
    description: '查询 ERP 运行信息：数据库路径、数据目录、系统设置（语言/显示时区）、当前用户。适用：排查环境、确认连接的数据目录。',
    inputSchema: { type: 'object', properties: {} },
    handler: () => {
      const settings = apiCall('GET', '/system/settings')
      return {
        status: 200,
        json: {
          server: SERVER_NAME, version: SERVER_VERSION,
          dataDir: engine.dataDir, dbPath: engine.dbPath,
          settings: settings.json ?? null
        }
      }
    }
  },
  {
    name: 'erp_backup',
    description: '立即执行数据库备份（VACUUM INTO 生成带时间戳的完整备份文件，存于数据目录 backups/ 下）。安全操作，可随时执行。',
    inputSchema: { type: 'object', properties: {} },
    handler: () => apiCall('POST', '/system/backups', { body: {} })
  },
  {
    name: 'erp_api_request',
    description: '高级工具：直接调用 ERP 引擎的任意 REST 端点（如 xlsx 导出 format=xlsx、期初建账 /opening/*、导入 /import 等）。仅在其他工具覆盖不到时使用；调用前应已通过其他工具确认了端点与参数格式。path 以 / 开头，如 /reports/inventory-summary?format=xlsx。',
    inputSchema: {
      type: 'object', properties: {
        method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'DELETE'], description: 'HTTP 方法' },
        path: { ...S, description: 'API 路径，以 / 开头（不含 query 时可写在 path 上）' },
        query: { type: 'object', description: '查询参数键值对', additionalProperties: true },
        body: { type: 'object', description: '请求体（JSON），GET/DELETE 忽略', additionalProperties: true }
      }, required: ['method', 'path']
    },
    handler: a => apiCall(a.method, a.path, { query: a.query ?? {}, body: a.body })
  }
]

// ---------------------------------------------------------------- JSON-RPC 处理
function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

function handleRequest(msg) {
  const { id, method, params } = msg
  switch (method) {
    case 'initialize':
      return {
        jsonrpc: '2.0', id,
        result: {
          protocolVersion: params?.protocolVersion ?? PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: SERVER_NAME, version: SERVER_VERSION }
        }
      }
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} }
    case 'tools/list':
      return {
        jsonrpc: '2.0', id,
        result: {
          tools: TOOLS.map(t => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema
          }))
        }
      }
    case 'tools/call': {
      const name = params?.name
      const args = params?.arguments ?? {}
      const tool = TOOLS.find(t => t.name === name)
      if (!tool) {
        return rpcError(id, -32602, `Unknown tool: ${name}`)
      }
      try {
        const res = tool.handler(args)
        const ok = res.status >= 200 && res.status < 300
        return {
          jsonrpc: '2.0', id,
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({ status: res.status, data: res.json ?? null })
            }],
            isError: !ok
          }
        }
      } catch (e) {
        log(`tool ${name} threw: ${e?.stack ?? e}`)
        return {
          jsonrpc: '2.0', id,
          result: {
            content: [{ type: 'text', text: `工具执行异常：${e?.message ?? e}` }],
            isError: true
          }
        }
      }
    }
    case 'resources/list':
      return { jsonrpc: '2.0', id, result: { resources: [] } }
    case 'prompts/list':
      return { jsonrpc: '2.0', id, result: { prompts: [] } }
    default:
      if (id === undefined || id === null) return null // 未知通知，忽略
      return rpcError(id, -32601, `Method not found: ${method}`)
  }
}

// ---------------------------------------------------------------- 主循环
if (!unlock()) {
  // 未设置口令时 unlock 不应失败；失败多为数据目录不可写，如实退出
  log('FATAL: initial unlock failed, exiting')
  process.exit(1)
}

const rl = readline.createInterface({ input: process.stdin, terminal: false })
rl.on('line', line => {
  const text = line.trim()
  if (!text) return
  let msg
  try { msg = JSON.parse(text) } catch {
    log(`invalid JSON line ignored`)
    return
  }
  const isNotification = msg.id === undefined || msg.id === null
  if (isNotification) {
    if (msg.method === 'notifications/initialized' || msg.method === 'notifications/cancelled') return
    handleRequest(msg) // 其余通知忽略响应
    return
  }
  const out = handleRequest(msg)
  if (out) {
    process.stdout.write(JSON.stringify(out) + '\n')
  }
})
rl.on('close', () => {
  log('stdin closed, shutting down')
  try { engine.close() } catch { /* 已关闭 */ }
  process.exit(0)
})
process.on('SIGINT', () => { try { engine.close() } catch { } process.exit(0) })
process.on('SIGTERM', () => { try { engine.close() } catch { } process.exit(0) })

log(`${SERVER_NAME} v${SERVER_VERSION} ready · dataDir=${engine.dataDir} · tools=${TOOLS.length}`)
