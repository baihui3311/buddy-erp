import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ApiError, asList, http, qs } from '../api'
import { useI18n } from '../i18n'
import { fmtDateTime, todayISO } from '../tz'
import { DshBanner, DshButton, DshDataTable, DshInput, DshPage, DshSelect, DshStatusTag } from '../dsh'
import { printSheet, printList } from '../print'

type Col = { key: string; title: string; num?: boolean; render?: (row: Record<string, unknown>) => React.ReactNode }
type ReportDef = {
  title: { zh: string; en: string }; caliber: string; live?: boolean
  endpoint: (f: Filters) => string
  columns: Col[]
  selectRows?: (data: Record<string, unknown>) => Record<string, unknown>[]
  banner?: (data: Record<string, unknown>) => React.ReactNode | null
  kpis?: (data: Record<string, unknown>) => { label: string; value: string }[]
}
type Filters = { from: string; to: string; asOf: string; period: string; warehouseId: string; categoryId: string; keyword: string; partnerId: string; dimension: string; kind: string; target: string; dashboardPeriod: string; alertsOnly: boolean }

const num = (v: unknown) => v === null || v === undefined ? <span className="faint">—</span> : <span className="num">{String(v)}</span>
const pct = (v: unknown) => v === null || v === undefined ? <span className="faint">—</span> : <span className="num">{Math.round(Number(v) * 10000) / 100}%</span>

export function ReportsView() {
  const { report = 'summary' } = useParams()
  const { lang, t } = useI18n()
  const zh = lang === 'zh-CN'
  const month = todayISO().slice(0, 7)
  const today = todayISO()

  const [filters, setFilters] = useState<Filters>({
    from: `${month}-01`, to: today, asOf: today, period: month,
    warehouseId: '', categoryId: '', keyword: '', partnerId: '',
    dimension: 'partner', kind: 'ar', target: '5', dashboardPeriod: 'month', alertsOnly: false
  })
  const [data, setData] = useState<Record<string, unknown> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [opts, setOpts] = useState<{ warehouses: { id: number; name: string }[]; categories: { id: number; name: string }[]; partners: { id: number; name: string }[] }>({ warehouses: [], categories: [], partners: [] })

  useEffect(() => {
    void (async () => {
      const safe = <T,>(p: Promise<T>) => p.catch(() => null)
      const [w, c, ps] = await Promise.all([
        safe(http.get<{ items?: { id: number; name: string }[] }>('/warehouses')),
        safe(http.get<{ id: number; name: string }[]>('/material-categories')),
        safe(http.get<{ items?: { id: number; name: string }[] }>('/partners?size=200'))
      ])
      setOpts({
        warehouses: w && 'items' in (w as object) ? (w as { items: { id: number; name: string }[] }).items ?? [] : [],
        categories: Array.isArray(c) ? c as { id: number; name: string }[] : [],
        partners: ps && 'items' in (ps as object) ? (ps as { items: { id: number; name: string }[] }).items ?? [] : []
      })
    })()
  }, [])

  const def: ReportDef | undefined = useMemo(() => {
    void zh
    const defs: Record<string, ReportDef> = {
      summary: {
        title: { zh: '进销存汇总表', en: 'Inventory Summary' }, live: true,
        caliber: zh ? '期初 + 收入 − 发出 ＝ 期末 · 成本按移动加权' : 'Opening + In − Out = Closing · moving average',
        endpoint: f => `/reports/inventory-summary${qs({ from: f.from, to: f.to, warehouseId: f.warehouseId, categoryId: f.categoryId, keyword: f.keyword })}`,
        selectRows: d => asList(d.rows as Record<string, unknown>[]).filter(r => r.kind !== 'group'),
        columns: [
          { key: 'materialCode', title: zh ? '编码' : 'Code' },
          { key: 'materialName', title: zh ? '物料名称' : 'Name' },
          { key: 'spec', title: zh ? '规格' : 'Spec' },
          { key: 'unit', title: zh ? '单位' : 'Unit' },
          { key: 'category', title: zh ? '类别' : 'Category' },
          { key: 'openQty', title: zh ? '期初数量' : 'Open Qty', num: true },
          { key: 'openAmount', title: zh ? '期初金额' : 'Open Amt', num: true, render: r => num(r.openAmount) },
          { key: 'inQty', title: zh ? '收入数量' : 'In Qty', num: true },
          { key: 'inAmount', title: zh ? '收入金额' : 'In Amt', num: true, render: r => num(r.inAmount) },
          { key: 'outQty', title: zh ? '发出数量' : 'Out Qty', num: true },
          { key: 'outAmount', title: zh ? '发出金额' : 'Out Amt', num: true, render: r => num(r.outAmount) },
          { key: 'closeQty', title: zh ? '期末数量' : 'Close Qty', num: true },
          { key: 'closePrice', title: zh ? '期末均价' : 'Close Price', num: true, render: r => num(r.closePrice) },
          { key: 'closeAmount', title: zh ? '期末金额' : 'Close Amt', num: true, render: r => num(r.closeAmount) }
        ]
      },
      status: {
        title: { zh: '库存状况表', en: 'Stock Status' },
        caliber: zh ? '低于安全库存为短缺，高于最高库存为超储，零为期库存' : 'Below safety = shortage, above max = overstock, zero = out',
        endpoint: f => `/reports/stock-status${qs({ warehouseId: f.warehouseId, categoryId: f.categoryId, keyword: f.keyword, alertsOnly: f.alertsOnly ? 'true' : '' })}`,
        selectRows: d => asList(d.rows as Record<string, unknown>[]),
        banner: d => {
          const c = d.counts as { shortage: number; over: number; zero: number } | undefined
          return c ? <DshBanner tone="b">{zh ? '短缺' : 'Shortage'} {c.shortage} · {zh ? '超储' : 'Over'} {c.over} · {zh ? '零库存' : 'Zero'} {c.zero}</DshBanner> : null
        },
        columns: [
          { key: 'materialCode', title: zh ? '编码' : 'Code' },
          { key: 'materialName', title: zh ? '物料名称' : 'Name' },
          { key: 'warehouseName', title: t.report.warehouse },
          { key: 'available', title: zh ? '可用' : 'Available', num: true },
          { key: 'safety', title: zh ? '安全库存' : 'Safety', num: true },
          { key: 'max', title: zh ? '最高' : 'Max', num: true },
          { key: 'suggest', title: zh ? '建议补货' : 'Suggest', num: true, render: r => num(r.suggest) },
          { key: 'amount', title: zh ? '金额' : 'Amount', num: true, render: r => num(r.amount) },
          { key: 'status', title: t.common.status, render: r => {
              const s = String(r.status)
              const map: Record<string, { zh: string; en: string; tone: 'n' | 'r' | 'a' | 'g' }> = {
                normal: { zh: '正常', en: 'Normal', tone: 'n' }, shortage: { zh: '短缺', en: 'Shortage', tone: 'r' },
                over: { zh: '超储', en: 'Overstock', tone: 'a' }, zero: { zh: '零库存', en: 'Zero', tone: 'g' }
              }
              const m = map[s] ?? { zh: s, en: s, tone: 'g' as const }
              return <DshStatusTag tone={m.tone}>{zh ? m.zh : m.en}</DshStatusTag>
            } }
        ]
      },
      aging: {
        title: { zh: '库龄分析表', en: 'Stock Aging' },
        caliber: zh ? '批次先进先出推算库龄 · 超 90 天列关注' : 'FIFO-based aging · >90 days flagged',
        endpoint: f => `/reports/stock-aging${qs({ asOf: f.asOf, warehouseId: f.warehouseId, categoryId: f.categoryId, keyword: f.keyword })}`,
        selectRows: d => asList(d.rows as Record<string, unknown>[]),
        banner: d => d.staleShare !== null && d.staleShare !== undefined
          ? <DshBanner tone="w">{zh ? '呆滞' : 'Stale'} {String(d.staleAmount)} · {Math.round(Number(d.staleShare) * 100)}%</DshBanner> : null,
        columns: [
          { key: 'materialCode', title: zh ? '编码' : 'Code' },
          { key: 'materialName', title: zh ? '物料名称' : 'Name' },
          { key: 'warehouseId', title: t.report.warehouse },
          { key: 'batchDate', title: zh ? '批次日期' : 'Batch date' },
          { key: 'qty', title: zh ? '结存数量' : 'Qty', num: true },
          { key: 'amount', title: zh ? '结存金额' : 'Amount', num: true, render: r => num(r.amount) },
          { key: 'ageDays', title: zh ? '库龄(天)' : 'Age (d)', num: true },
          { key: 'bucket', title: zh ? '分档' : 'Bucket' },
          { key: 'suggestion', title: zh ? '建议' : 'Suggestion' }
        ]
      },
      io: {
        title: { zh: '仓库原材料收发存月报表', en: 'Monthly In/Out Balance' },
        caliber: zh ? '上期结存 + 本期收入 − 本期发出 ＝ 期末结存' : 'Opening + In − Out = Closing',
        endpoint: f => `/reports/in-out-balance${qs({ period: f.period, warehouseId: f.warehouseId, categoryId: f.categoryId, keyword: f.keyword })}`,
        selectRows: d => asList(d.rows as Record<string, unknown>[]),
        banner: d => {
          const c = d.check as { qtyBalanced: boolean; amountBalanced: boolean; expression: string } | undefined
          return c ? <DshBanner tone="b">{zh ? '数量平衡' : 'Qty'} {c.qtyBalanced ? '✓' : '✗'} · {zh ? '金额平衡' : 'Amount'} {c.amountBalanced ? '✓' : '✗'} {c.expression ? `· ${c.expression}` : ''}</DshBanner> : null
        },
        columns: [
          { key: 'materialCode', title: zh ? '编码' : 'Code' },
          { key: 'materialName', title: zh ? '物料名称' : 'Name' },
          { key: 'unit', title: zh ? '单位' : 'Unit' },
          { key: 'openQty', title: zh ? '期初数量' : 'Open Qty', num: true },
          { key: 'openAmount', title: zh ? '期初金额' : 'Open Amt', num: true, render: r => num(r.openAmount) },
          { key: 'inQty', title: zh ? '收入数量' : 'In Qty', num: true },
          { key: 'inAmount', title: zh ? '收入金额' : 'In Amt', num: true, render: r => num(r.inAmount) },
          { key: 'outQty', title: zh ? '发出数量' : 'Out Qty', num: true },
          { key: 'outAmount', title: zh ? '发出金额' : 'Out Amt', num: true, render: r => num(r.outAmount) },
          { key: 'closeQty', title: zh ? '期末数量' : 'Close Qty', num: true },
          { key: 'closeAmount', title: zh ? '期末金额' : 'Close Amt', num: true, render: r => num(r.closeAmount) }
        ]
      },
      purchase: {
        title: { zh: '采购分析表', en: 'Purchase Analysis' },
        caliber: zh ? '按采购入库执行日归集 · 退货单列 · 未结应付' : 'By inbound exec date · returns listed · open payable',
        endpoint: f => `/reports/purchase-analysis${qs({ from: f.from, to: f.to, partnerId: f.partnerId })}`,
        selectRows: d => asList(d.rows as Record<string, unknown>[]),
        columns: [
          { key: 'partnerName', title: zh ? '供应商' : 'Supplier' },
          { key: 'billCount', title: zh ? '单据数' : 'Bills', num: true },
          { key: 'qty', title: zh ? '采购数量' : 'Qty', num: true },
          { key: 'amount', title: zh ? '采购金额' : 'Amount', num: true },
          { key: 'share', title: zh ? '占比' : 'Share', num: true, render: r => pct(r.share) },
          { key: 'returnAmount', title: zh ? '退货金额' : 'Returns', num: true },
          { key: 'payable', title: zh ? '未结应付' : 'Open AP', num: true }
        ]
      },
      sales: {
        title: { zh: '销售分析表', en: 'Sales Analysis' },
        caliber: zh ? '按销售出库执行日归集 · 客户/物料双维度' : 'By outbound exec date · partner/material dims',
        endpoint: f => `/reports/sales-analysis${qs({ from: f.from, to: f.to, dimension: f.dimension, partnerId: f.partnerId })}`,
        selectRows: d => asList(d.rows as Record<string, unknown>[]),
        columns: [
          { key: 'name', title: zh ? '客户 / 物料' : 'Partner / Material' },
          { key: 'billCount', title: zh ? '单据数' : 'Bills', num: true },
          { key: 'qty', title: zh ? '销售数量' : 'Qty', num: true },
          { key: 'amount', title: zh ? '销售额' : 'Sales', num: true },
          { key: 'cost', title: zh ? '成本' : 'Cost', num: true },
          { key: 'profit', title: zh ? '毛利' : 'Profit', num: true },
          { key: 'marginRate', title: zh ? '毛利率' : 'Margin', num: true, render: r => pct(r.marginRate) },
          { key: 'receivable', title: zh ? '应收未结' : 'Open AR', num: true },
          { key: 'share', title: zh ? '占比' : 'Share', num: true, render: r => pct(r.share) }
        ]
      },
      'ar-ap': {
        title: { zh: '应收应付账龄表', en: 'AR/AP Aging' },
        caliber: zh ? '未结金额按账龄分档 · 坏账准备 3%/10%' : 'Open by age buckets · provision 3%/10%',
        endpoint: f => `/reports/ar-ap-aging${qs({ kind: f.kind, asOf: f.asOf, partnerId: f.partnerId })}`,
        selectRows: d => asList(d.rows as Record<string, unknown>[]),
        columns: [
          { key: 'partnerName', title: zh ? '往来单位' : 'Partner' },
          { key: 'notDue', title: zh ? '未到期' : 'Not due', num: true },
          { key: 'b1', title: '31–60', num: true },
          { key: 'b2', title: '61–90', num: true },
          { key: 'b3', title: '>90', num: true },
          { key: 'total', title: zh ? '未结合计' : 'Total', num: true },
          { key: 'provision', title: zh ? '坏账准备' : 'Provision', num: true },
          { key: 'usageRate', title: zh ? '额度使用率' : 'Usage', num: true, render: r => pct(r.usageRate) },
          { key: 'overLimit', title: zh ? '超额' : 'Over', render: r => r.overLimit ? <DshStatusTag tone="r">!</DshStatusTag> : <span className="faint">—</span> }
        ]
      },
      margin: {
        title: { zh: '毛利分析表', en: 'Gross Margin' },
        caliber: zh ? '销售额 − 移动加权成本 · 分类分组' : 'Sales − moving average cost · grouped',
        endpoint: f => `/reports/gross-margin${qs({ from: f.from, to: f.to, categoryId: f.categoryId, keyword: f.keyword })}`,
        selectRows: d => asList(d.rows as Record<string, unknown>[]).filter(r => r.kind !== 'group'),
        columns: [
          { key: 'materialCode', title: zh ? '编码' : 'Code' },
          { key: 'materialName', title: zh ? '物料名称' : 'Name' },
          { key: 'category', title: zh ? '类别' : 'Category' },
          { key: 'qty', title: zh ? '数量' : 'Qty', num: true },
          { key: 'amount', title: zh ? '销售额' : 'Sales', num: true },
          { key: 'cost', title: zh ? '成本' : 'Cost', num: true, render: r => num(r.cost) },
          { key: 'profit', title: zh ? '毛利' : 'Profit', num: true, render: r => num(r.profit) },
          { key: 'marginRate', title: zh ? '毛利率' : 'Margin', num: true, render: r => pct(r.marginRate) }
        ]
      },
      turnover: {
        title: { zh: '库存周转表', en: 'Inventory Turnover' },
        caliber: zh ? '平均库存 × 周转次数 / 天数 / 目标达成' : 'Average stock · turns · days · target',
        endpoint: f => `/reports/turnover${qs({ from: f.from, to: f.to, target: f.target })}`,
        selectRows: d => asList(d.rows as Record<string, unknown>[]),
        columns: [
          { key: 'name', title: zh ? '类别' : 'Category' },
          { key: 'openAmount', title: zh ? '期初金额' : 'Opening', num: true },
          { key: 'closeAmount', title: zh ? '期末金额' : 'Closing', num: true },
          { key: 'averageAmount', title: zh ? '平均库存' : 'Average', num: true },
          { key: 'cost', title: zh ? '销售成本' : 'Cost', num: true, render: r => num(r.cost) },
          { key: 'turns', title: zh ? '周转次数' : 'Turns', num: true, render: r => num(r.turns) },
          { key: 'days', title: zh ? '周转天数' : 'Days', num: true, render: r => num(r.days) },
          { key: 'achievement', title: zh ? '达成' : 'Achieve', num: true, render: r => pct(r.achievement) }
        ]
      },
      'batch-summary': {
        title: { zh: '批次进销存汇总表', en: 'Batch Summary' }, live: true,
        caliber: zh ? '按 物料×仓库×批次：期初+收入-发出=期末（含期初批次）' : 'Material × warehouse × batch',
        endpoint: f => `/reports/batch-summary${qs({ from: f.from, to: f.to, warehouseId: f.warehouseId, keyword: f.keyword })}`,
        selectRows: d => asList(d.rows as Record<string, unknown>[]),
        columns: [
          { key: 'materialCode', title: zh ? '物料编码' : 'Code' },
          { key: 'materialName', title: zh ? '物料名称' : 'Material' },
          { key: 'spec', title: zh ? '规格' : 'Spec' },
          { key: 'unit', title: zh ? '单位' : 'Unit' },
          { key: 'warehouseName', title: zh ? '仓库' : 'Warehouse' },
          { key: 'batchNo', title: zh ? '批次号' : 'Batch No.' },
          { key: 'openQty', title: zh ? '期初数量' : 'Open Qty', num: true },
          { key: 'openAmount', title: zh ? '期初金额' : 'Open Amount', num: true },
          { key: 'inQty', title: zh ? '收入数量' : 'In Qty', num: true },
          { key: 'inAmount', title: zh ? '收入金额' : 'In Amount', num: true },
          { key: 'outQty', title: zh ? '发出数量' : 'Out Qty', num: true },
          { key: 'outAmount', title: zh ? '发出金额' : 'Out Amount', num: true },
          { key: 'closeQty', title: zh ? '期末数量' : 'Close Qty', num: true },
          { key: 'closePrice', title: zh ? '期末均价' : 'Close Price', num: true },
          { key: 'closeAmount', title: zh ? '期末金额' : 'Close Amount', num: true }
        ]
      },
      'batch-status': {
        title: { zh: '批次库存状况表', en: 'Batch Stock Status' }, live: true,
        caliber: zh ? '批次结存与库龄（Qty>0）' : 'Batch balances with aging',
        endpoint: f => `/reports/batch-status${qs({ asOf: f.asOf, warehouseId: f.warehouseId, keyword: f.keyword })}`,
        selectRows: d => asList(d.rows as Record<string, unknown>[]),
        columns: [
          { key: 'warehouseName', title: zh ? '仓库' : 'Warehouse' },
          { key: 'materialCode', title: zh ? '物料编码' : 'Code' },
          { key: 'materialName', title: zh ? '物料名称' : 'Material' },
          { key: 'spec', title: zh ? '规格' : 'Spec' },
          { key: 'unit', title: zh ? '单位' : 'Unit' },
          { key: 'batchNo', title: zh ? '批次号' : 'Batch No.' },
          { key: 'qty', title: zh ? '结存数量' : 'Qty', num: true },
          { key: 'amount', title: zh ? '结存金额' : 'Amount', num: true },
          { key: 'price', title: zh ? '批次均价' : 'Avg', num: true },
          { key: 'inDate', title: zh ? '入库日期' : 'In Date' },
          { key: 'ageDays', title: zh ? '库龄(天)' : 'Age(days)', num: true }
        ]
      },
      'batch-io': {
        title: { zh: '仓库原材料批次收发存月报表', en: 'Batch Monthly In/Out' }, live: true,
        caliber: zh ? '按月 · 物料×仓库×批次 收发存' : 'Monthly by material × warehouse × batch',
        endpoint: f => `/reports/batch-io${qs({ period: f.period, warehouseId: f.warehouseId, keyword: f.keyword })}`,
        selectRows: d => asList(d.rows as Record<string, unknown>[]),
        columns: [
          { key: 'materialCode', title: zh ? '物料编码' : 'Code' },
          { key: 'materialName', title: zh ? '物料名称' : 'Material' },
          { key: 'spec', title: zh ? '规格' : 'Spec' },
          { key: 'warehouseName', title: zh ? '仓库' : 'Warehouse' },
          { key: 'batchNo', title: zh ? '批次号' : 'Batch No.' },
          { key: 'openQty', title: zh ? '期初数量' : 'Open Qty', num: true },
          { key: 'openAmount', title: zh ? '期初金额' : 'Open Amount', num: true },
          { key: 'inQty', title: zh ? '本期收入数量' : 'In Qty', num: true },
          { key: 'inAmount', title: zh ? '收入金额' : 'In Amount', num: true },
          { key: 'outQty', title: zh ? '本期发出数量' : 'Out Qty', num: true },
          { key: 'outAmount', title: zh ? '发出金额' : 'Out Amount', num: true },
          { key: 'closeQty', title: zh ? '期末数量' : 'Close Qty', num: true },
          { key: 'closeAmount', title: zh ? '期末金额' : 'Close Amount', num: true }
        ]
      },
      dashboard: {
        title: { zh: '经营看板', en: 'Dashboard' }, live: true,
        caliber: zh ? '聚合 R02–R10 关键指标' : 'Aggregates R02–R10',
        endpoint: f => `/reports/dashboard${qs({ period: f.dashboardPeriod })}`,
        selectRows: d => asList(d.attention as Record<string, unknown>[]),
        kpis: d => {
          const k = d.kpis as Record<string, string | number> | undefined
          if (!k) return []
          return [
            { label: zh ? '采购额' : 'Purchases', value: String(k.purchaseAmount) },
            { label: zh ? '销售额' : 'Sales', value: String(k.salesAmount) },
            { label: zh ? '毛利' : 'Gross profit', value: String(k.grossProfit) },
            { label: zh ? '库存金额' : 'Inventory', value: String(k.inventoryAmount) }
          ]
        },
        columns: [
          { key: 'title', title: zh ? '事项' : 'Item' },
          { key: 'source', title: zh ? '来源' : 'Source' },
          { key: 'action', title: zh ? '建议动作' : 'Action' }
        ]
      }
    }
    return defs[report]
  }, [report, zh, t])

  const endpoint = useMemo(() => def ? def.endpoint(filters) : '', [def, filters])

  const load = useCallback(async () => {
    if (!def) return
    setLoading(true); setError('')
    try { setData(await http.get<Record<string, unknown>>(endpoint)) }
    catch (e) { setError(e instanceof ApiError ? e.message : '加载失败'); setData(null) }
    finally { setLoading(false) }
  }, [endpoint])
  useEffect(() => { setData(null); void load() }, [load])

  if (!def) return <div className="dsh-empty">404</div>

  let rows: Record<string, unknown>[] = []
  if (data && def.selectRows) {
    try { rows = def.selectRows(data) ?? [] } catch { rows = [] }
  }
  const kpis = data && def.kpis ? def.kpis(data) : []
  const canExport = rows.length >= 0 && !!data
  const exportPath = endpoint.includes('?') ? `${endpoint}&format=xlsx` : `${endpoint}?format=xlsx`

  const showFilter = (k: keyof Filters) => {
    const map: Partial<Record<keyof Filters, string[]>> = {
      from: ['summary', 'purchase', 'sales', 'margin', 'turnover', 'batch-summary'], to: ['summary', 'purchase', 'sales', 'margin', 'turnover', 'batch-summary'],
      asOf: ['aging', 'ar-ap', 'batch-status'], period: ['io', 'batch-io'],
      warehouseId: ['summary', 'status', 'aging', 'io', 'batch-summary', 'batch-status', 'batch-io'],
      categoryId: ['summary', 'status', 'aging', 'io', 'margin'],
      keyword: ['summary', 'status', 'aging', 'io', 'margin', 'batch-summary', 'batch-status', 'batch-io'],
      partnerId: ['purchase', 'sales', 'ar-ap'], dimension: ['sales'], kind: ['ar-ap'], target: ['turnover'],
      dashboardPeriod: ['dashboard'], alertsOnly: ['status']
    }
    return (map[k] ?? []).includes(report)
  }

  return (
    <DshPage compact
      title={<>{def.title[zh ? 'zh' : 'en']} {def.live ? <span className="dsh-tag tb"><i />{t.report.live}</span> : null}</>}
      sub={`${t.report.caliber}：${def.caliber}`}
      actions={<>
        <DshButton disabled={!data} onClick={() => void http.download(exportPath, `${def.title[zh ? 'zh' : 'en']}.xlsx`)}>{t.common.export}</DshButton>
        <DshButton disabled={!data} onClick={() => printList()}>{t.common.print}</DshButton>
      </>}>
      <div className="dsh-filters">
        {showFilter('from') ? <span className="dsh-f">{t.report.period} <DshInput type="date" value={filters.from} onChange={v => setFilters(f => ({ ...f, from: v }))} /><span className="faint">~</span><DshInput type="date" value={filters.to} onChange={v => setFilters(f => ({ ...f, to: v }))} /></span> : null}
        {showFilter('asOf') ? <span className="dsh-f">{t.report.asOf} <DshInput type="date" value={filters.asOf} onChange={v => setFilters(f => ({ ...f, asOf: v }))} /></span> : null}
        {showFilter('period') ? <span className="dsh-f">{t.report.month} <DshInput type="month" value={filters.period} onChange={v => setFilters(f => ({ ...f, period: v }))} /></span> : null}
        {showFilter('dashboardPeriod') ? <DshSegmentedInline value={filters.dashboardPeriod} onChange={v => setFilters(f => ({ ...f, dashboardPeriod: v }))} /> : null}
        {showFilter('kind') ? <span className="dsh-f"><DshSelect value={filters.kind} onChange={v => setFilters(f => ({ ...f, kind: v }))} options={[{ value: 'ar', label: zh ? '应收' : 'AR' }, { value: 'ap', label: zh ? '应付' : 'AP' }]} /></span> : null}
        {showFilter('dimension') ? <span className="dsh-f"><DshSelect value={filters.dimension} onChange={v => setFilters(f => ({ ...f, dimension: v }))} options={[{ value: 'partner', label: zh ? '客户' : 'Partner' }, { value: 'material', label: zh ? '物料' : 'Material' }]} /></span> : null}
        {showFilter('alertsOnly') ? <label style={{ fontSize: 14 }}>{zh ? '仅看预警' : 'Alerts only'} <input type="checkbox" checked={filters.alertsOnly} onChange={e => setFilters(f => ({ ...f, alertsOnly: e.target.checked }))} /></label> : null}
        {showFilter('warehouseId') ? <span className="dsh-f">{t.report.warehouse} <DshSelect value={filters.warehouseId} width={130} onChange={v => setFilters(f => ({ ...f, warehouseId: v }))} options={[{ value: '', label: zh ? '全部' : 'All' }, ...opts.warehouses.map(w => ({ value: String(w.id), label: w.name }))]} /></span> : null}
        {showFilter('categoryId') ? <span className="dsh-f">{zh ? '分类' : 'Category'} <DshSelect value={filters.categoryId} width={130} onChange={v => setFilters(f => ({ ...f, categoryId: v }))} options={[{ value: '', label: zh ? '全部' : 'All' }, ...opts.categories.map(c => ({ value: String(c.id), label: c.name }))]} /></span> : null}
        {showFilter('partnerId') ? <span className="dsh-f">{zh ? '往来单位' : 'Partner'} <DshSelect value={filters.partnerId} width={150} onChange={v => setFilters(f => ({ ...f, partnerId: v }))} options={[{ value: '', label: zh ? '全部' : 'All' }, ...opts.partners.map(x => ({ value: String(x.id), label: x.name }))]} /></span> : null}
        {showFilter('keyword') ? <span className="dsh-f">{zh ? '关键字' : 'Keyword'} <DshInput value={filters.keyword} onChange={v => setFilters(f => ({ ...f, keyword: v }))} onEnter={() => void load()} /></span> : null}
        {showFilter('target') ? <span className="dsh-f">{zh ? '周转目标' : 'Target'} <DshInput value={filters.target} width={90} onChange={v => setFilters(f => ({ ...f, target: v }))} onEnter={() => void load()} /></span> : null}
        <DshButton onClick={() => void load()}>{t.common.query}</DshButton>
      </div>

      {error ? <DshBanner tone="r">{error}</DshBanner> : null}
      {data ? <div style={{ fontSize: 13, color: 'var(--fde-color-text-3)', marginBottom: 8 }}>{t.report.cutoff}：{fmtDateTime(String(data.cutoff ?? '')) || today}</div> : null}

      {kpis.length > 0 ? (
        <div className="dsh-kpis">{kpis.map(k => <div className="dsh-kpi" key={k.label}><b className="num">{k.value}</b><span>{k.label}</span></div>)}</div>
      ) : null}

      <DshDataTable
        caption={def.title[zh ? 'zh' : 'en']}
        loading={loading} rows={rows as Record<string, unknown>[]} rowKey={(r, i) => String(r.id ?? i)}
        emptyText={t.report.noData}
        columns={def.columns.map(c => ({
          key: c.key, title: c.title, num: c.num,
          render: c.render ? (r: Record<string, unknown>) => c.render!(r) : undefined
        }))}
      />

      {report === 'dashboard' && data ? <DashboardExtras data={data} /> : null}
    </DshPage>
  )
}

function DshSegmentedInline({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { lang } = useI18n()
  const opts = lang === 'zh-CN'
    ? [{ value: 'month', label: '本月' }, { value: 'quarter', label: '本季' }, { value: 'year', label: '本年' }]
    : [{ value: 'month', label: 'Month' }, { value: 'quarter', label: 'Quarter' }, { value: 'year', label: 'Year' }]
  return <div className="dsh-seg">{opts.map(o => <button key={o.value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>)}</div>
}

function DashboardExtras({ data }: { data: Record<string, unknown> }) {
  const { lang } = useI18n()
  const zh = lang === 'zh-CN'
  const monthly = asList(data.monthly as Record<string, unknown>[])
  const max = Math.max(1, ...monthly.map(m => Math.max(Number(m.purchase), Number(m.sales))))
  const top = asList(data.topCustomers as Record<string, unknown>[])
  const comp = asList(data.composition as Record<string, unknown>[])
  const atten = asList(data.attention as Record<string, unknown>[])
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 12 }}>
      <div className="dsh-card">
        <div className="dsh-card-h"><h3>{zh ? '月度趋势 Trend' : 'Monthly Trend'}</h3></div>
        <div className="dsh-chart" style={{ alignItems: 'stretch', gap: 14 }}>
          {monthly.map(m => (
            <div key={String(m.month)} style={{ flex: 1, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 4 }}>
              <i style={{ height: `${Math.max(2, (Number(m.purchase) / max) * 100)}%`, width: 14, flex: 'none', background: 'var(--fde-color-text-3)', opacity: 1 }}
                title={`${m.month} ${zh ? '采购' : 'Pur.'} ${m.purchase}`} />
              <i style={{ height: `${Math.max(2, (Number(m.sales) / max) * 100)}%`, width: 14, flex: 'none' }}
                title={`${m.month} ${zh ? '销售' : 'Sales'} ${m.sales}`} />
            </div>
          ))}
        </div>
        <div style={{ fontSize: 12, color: 'var(--fde-color-text-3)', padding: '4px 12px 8px', display: 'flex', justifyContent: 'space-between' }}>
          <span>{monthly.map(m => String(m.month).slice(5)).join(' · ')}</span>
          <span>{zh ? '灰=采购 · 蓝=销售' : 'gray=purchase · blue=sales'}</span>
        </div>
      </div>
      <div className="dsh-card">
        <div className="dsh-card-h"><h3>Top 5</h3></div>
        <table className="dsh-tbl">
          <thead><tr><th>{zh ? '客户' : 'Customer'}</th><th className="num">{zh ? '销售额' : 'Sales'}</th></tr></thead>
          <tbody>{top.map((c, i) => <tr key={i}><td>{String(c.name)}</td><td className="num">{String(c.amount)}</td></tr>)}</tbody>
        </table>
      </div>
      <div className="dsh-card">
        <div className="dsh-card-h"><h3>{zh ? '库存构成 Composition' : 'Composition'}</h3></div>
        <table className="dsh-tbl">
          <thead><tr><th>{zh ? '类别' : 'Category'}</th><th className="num">{zh ? '库存金额' : 'Amount'}</th></tr></thead>
          <tbody>
            {comp.map((c, i) => <tr key={i}><td>{String(c.name)}</td><td className="num">{String(c.amount)}</td></tr>)}
            {comp.length === 0 ? <tr><td colSpan={2} style={{ color: 'var(--fde-color-text-3)' }}>{zh ? '暂无数据' : '—'}</td></tr> : null}
          </tbody>
        </table>
      </div>
      <div className="dsh-card">
        <div className="dsh-card-h"><h3>{zh ? '重点事项 Attention' : 'Attention'}</h3></div>
        <table className="dsh-tbl">
          <thead><tr><th>{zh ? '事项' : 'Item'}</th><th>{zh ? '当前' : 'Current'}</th><th>{zh ? '阈值' : 'Threshold'}</th><th>{zh ? '建议' : 'Action'}</th></tr></thead>
          <tbody>
            {atten.map((a, i) => <tr key={i}><td>{String(a.title)}</td><td>{String(a.current)}</td><td>{String(a.threshold)}</td><td>{String(a.action)}</td></tr>)}
            {atten.length === 0 ? <tr><td colSpan={4} style={{ color: 'var(--fde-color-text-3)' }}>{zh ? '无重点事项' : 'All good'}</td></tr> : null}
          </tbody>
        </table>
      </div>
    </div>
  )
}
