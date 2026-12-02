import React, { useCallback, useEffect, useState } from 'react'
import { http, qs, asList } from '../api'
import { useI18n } from '../i18n'
import { fmtDateTime } from '../tz'
import { DshButton, DshDataTable, DshField, DshInput, DshPage, DshPagination, DshSegmented, DshSelect } from '../dsh'

type Balance = { warehouseId: number; warehouseName: string; materialId: number; materialCode: string; materialName: string; qty: string; amount: string | null; avgCost: string | null }
type Batch = { warehouseId: number; warehouseName: string; materialCode: string; materialName: string; batchNo: string; qty: string; amount: string | null; avgCost: string | null; createdAt: string }
type Ledger = { id: number; billNo: string; materialCode: string; materialName: string; warehouseName: string; direction: number; qty: string; amount: number; unitCost: number; occurredAt: string; batchNo: string | null }

export function Stock() {
  const { t } = useI18n()
  const [tab, setTab] = useState('balances')
  const [warehouseId, setWarehouseId] = useState('')
  const [keyword, setKeyword] = useState('')
  const [batchNo, setBatchNo] = useState('')
  const [page, setPage] = useState(1)
  const pageSize = 15
  const [warehouses, setWarehouses] = useState<{ id: number; name: string }[]>([])
  const [data, setData] = useState<{ total: number; items: unknown[] }>({ total: 0, items: [] })
  const [ledger, setLedger] = useState<Ledger[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    void http.get<{ items: { id: number; name: string }[] }>('/warehouses').then(w => setWarehouses(asList(w))).catch(() => {})
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      if (tab === 'ledger') {
        setLedger(await http.get<Ledger[]>(`/stock/ledger?take=100${qs({ warehouseId, batchNo })}`))
      } else {
        setData(await http.get(`/stock/${tab === 'batches' ? 'batches' : 'balances'}${qs({ warehouseId, keyword, batchNo: tab === 'batches' ? batchNo : '', page, size: pageSize })}`))
      }
    } finally { setLoading(false) }
  }, [tab, warehouseId, keyword, page])

  useEffect(() => { void load() }, [load])

  return (
    <DshPage title={t.stock.title} sub="结存与移动加权流水" compact>
      <div className="dsh-filters">
        <DshSegmented value={tab} onChange={v => { setTab(v); setPage(1) }}
          options={[{ value: 'balances', label: t.stock.balances }, { value: 'batches', label: t.stock.batches }, { value: 'ledger', label: t.stock.ledger }]} />
        <span className="dsh-f">{t.report.warehouse} <DshSelect value={warehouseId} width={140} onChange={v => { setWarehouseId(v); setPage(1) }}
          options={[{ value: '', label: t.common.all }, ...warehouses.map(w => ({ value: String(w.id), label: w.name }))]} /></span>
        {tab !== 'ledger' ? <DshInput value={keyword} placeholder="编码 / 名称" onChange={v => setKeyword(v)} onEnter={() => { setPage(1); void load() }} /> : null}
        {tab !== 'balances' ? <DshInput value={batchNo} placeholder={t.stock.batchNo} onChange={v => setBatchNo(v)} onEnter={() => { setPage(1); void load() }} /> : null}
        <DshButton>{t.common.query}</DshButton>
      </div>

      {tab === 'balances' ? (
        <>
          <DshDataTable caption="结存" loading={loading} rowKey={(r: Balance) => `${r.warehouseId}-${r.materialId}`} rows={data.items as Balance[]}
            columns={[
              { key: 'materialCode', title: '编码', render: r => <span className="mono">{r.materialCode}</span> },
              { key: 'materialName', title: '物料名称' },
              { key: 'warehouseName', title: t.report.warehouse },
              { key: 'qty', title: t.stock.qty, num: true },
              { key: 'amount', title: t.stock.amount, num: true, render: r => r.amount ?? '—' },
              { key: 'avgCost', title: t.stock.avg, num: true, render: r => r.avgCost ?? '—' }
            ]} />
          <DshPagination total={data.total} page={page} pages={Math.max(1, Math.ceil(data.total / pageSize))} onPage={setPage}
            labels={{ total: t.common.total, page: t.common.page, of: t.common.of, prev: t.common.prev, next: t.common.next }} />
        </>
      ) : null}

      {tab === 'batches' ? (
        <>
          <DshDataTable caption="批次" loading={loading} rowKey={(r: Batch) => `${r.warehouseId}-${r.materialCode}-${r.batchNo}`} rows={data.items as Batch[]}
            columns={[
              { key: 'materialCode', title: '编码', render: r => <span className="mono">{r.materialCode}</span> },
              { key: 'materialName', title: '物料名称' },
              { key: 'warehouseName', title: t.report.warehouse },
              { key: 'batchNo', title: t.stock.batchNo, render: r => <span className="mono">{r.batchNo}</span> },
              { key: 'qty', title: t.stock.batchQty, num: true },
              { key: 'amount', title: t.stock.batchAmt, num: true, render: r => r.amount ?? '—' },
              { key: 'avgCost', title: t.stock.batchAvg, num: true, render: r => r.avgCost ?? '—' },
              { key: 'createdAt', title: t.stock.inTime, render: r => <span className="mono">{fmtDateTime(r.createdAt)}</span> }
            ]} />
          <DshPagination total={data.total} page={page} pages={Math.max(1, Math.ceil(data.total / pageSize))} onPage={setPage}
            labels={{ total: t.common.total, page: t.common.page, of: t.common.of, prev: t.common.prev, next: t.common.next }} />
        </>
      ) : null}

      {tab === 'ledger' ? (
        <>
          <DshDataTable caption="流水" loading={loading} rowKey={(r: Ledger) => String(r.id)} rows={ledger}
            columns={[
              { key: 'occurredAt', title: t.stock.time, render: r => <span className="mono">{fmtDateTime(r.occurredAt)}</span> },
              { key: 'billNo', title: '单号', render: r => <span className="mono">{r.billNo}</span> },
              { key: 'materialName', title: '物料' },
              { key: 'warehouseName', title: t.report.warehouse },
              { key: 'qty', title: t.stock.dir, num: true, render: r => <span style={{ color: r.direction >= 0 ? 'var(--fde-color-success)' : 'var(--fde-color-danger)' }}>{r.direction >= 0 ? `+${r.qty}` : `−${r.qty}`}</span> },
              { key: 'amount', title: t.stock.amount, num: true },
              { key: 'unitCost', title: t.stock.unitCost, num: true },
              { key: 'batchNo', title: t.stock.batchNo, render: r => r.batchNo ?? <span className="faint">—</span> }
            ]} />
          <DshPagination total={ledger.length} page={1} pages={1} onPage={() => {}}
            labels={{ total: t.common.total, page: t.common.page, of: t.common.of, prev: t.common.prev, next: t.common.next }} />
        </>
      ) : null}
    </DshPage>
  )
}
