import React, { useEffect, useState } from 'react'
import { http } from '../api'
import { useI18n } from '../i18n'
import { fmtDateTime } from '../tz'
import { DshButton, DshCard, DshKpis } from '../dsh'

type BillRow = { id: number; billNo: string; type: number; state: number; billDate: string; totalAmount: string }
type MoveRow = { id: number; billNo: string; direction: number; qty: string; unitCost: string; occurredAt: string }

const TYPE_LABEL: Record<number, string> = { 1: '采购入库', 2: '销售出库', 3: '库存调拨', 4: '库存盘点', 5: '采购退货', 6: '销售退货', 9: '采购订单' }
const STATE_TONE: Record<number, { label: string; tone: 'g' | 'b' | 'n' | 'a' | 'r' }> = {
  0: { label: '草稿', tone: 'g' }, 1: { label: '已提交', tone: 'a' }, 2: { label: '已审核', tone: 'b' },
  3: { label: '已执行', tone: 'n' }, 4: { label: '已关闭', tone: 'g' }, 8: { label: '已冲销', tone: 'r' }, 9: { label: '已作废', tone: 'r' }
}

export function Workbench() {
  const { t, lang } = useI18n()
  const [kpis, setKpis] = useState<{ total: number; s1: number; s2: number; sku: number } | null>(null)
  const [bills, setBills] = useState<BillRow[]>([])
  const [moves, setMoves] = useState<MoveRow[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    void (async () => {
      try {
        const [all, s1, s2, list, stock, ledger] = await Promise.all([
          http.get<{ total: number }>('/bills?size=1'),
          http.get<{ total: number }>('/bills?state=1&size=1'),
          http.get<{ total: number }>('/bills?state=2&size=1'),
          http.get<{ items: BillRow[] }>('/bills?size=6'),
          http.get<{ total: number }>('/stock/balances?size=1'),
          http.get<MoveRow[]>('/stock/ledger?take=6')
        ])
        setKpis({ total: all.total, s1: s1.total, s2: s2.total, sku: stock.total })
        setBills(list.items)
        setMoves(ledger)
      } finally { setLoading(false) }
    })()
  }, [])

  return (
    <div>
      <DshKpis kpis={[
        { label: t.workbench.totalBills, value: kpis?.total ?? '—' },
        { label: t.workbench.pendingApprove, value: kpis?.s1 ?? '—', tone: 'amber' },
        { label: t.workbench.pendingExec, value: kpis?.s2 ?? '—', tone: 'blue' },
        { label: t.workbench.stocked, value: kpis?.sku ?? '—' }
      ]} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <DshCard title={t.workbench.recent} extra={lang === 'zh-CN' ? '全部单据 ›' : 'All bills ›'}>
          <table className="dsh-tbl">
            <thead><tr><th>单号</th><th>{t.bill.type}</th><th>{t.bill.state}</th><th className="num">{t.bill.amount}</th></tr></thead>
            <tbody>
              {bills.map(b => (
                <tr key={b.id} className="click">
                  <td className="mono">{b.billNo}</td>
                  <td>{TYPE_LABEL[b.type]}</td>
                  <td><span className={`dsh-tag ${STATE_TONE[b.state]?.tone ?? 'g'}`}><i />{STATE_TONE[b.state]?.label ?? b.state}</span></td>
                  <td className="num">{b.totalAmount}</td>
                </tr>
              ))}
              {!loading && bills.length === 0 ? <tr><td colSpan={4} style={{ textAlign: 'center', color: 'var(--fde-color-text-3)' }}>{t.workbench.emptyBills}</td></tr> : null}
            </tbody>
          </table>
        </DshCard>
        <DshCard title={t.workbench.moves} extra={lang === 'zh-CN' ? '查看库存 ›' : 'Stock ›'}>
          <table className="dsh-tbl">
            <thead><tr><th>{t.stock.time}</th><th>单号</th><th className="num">数量</th><th className="num">{t.stock.unitCost}</th></tr></thead>
            <tbody>
              {moves.map(m => (
                <tr key={m.id}>
                  <td className="mono">{fmtDateTime(m.occurredAt)}</td>
                  <td className="mono">{m.billNo}</td>
                  {(() => { const signed = m.direction * Number(m.qty); return (
                    <td className="num" style={{ color: signed >= 0 ? 'var(--fde-color-success)' : 'var(--fde-color-danger)' }}>{signed >= 0 ? `+${m.qty}` : `−${m.qty}`}</td>
                  ) })()}
                  <td className="num">{m.unitCost}</td>
                </tr>
              ))}
              {!loading && moves.length === 0 ? <tr><td colSpan={4} style={{ textAlign: 'center', color: 'var(--fde-color-text-3)' }}>{t.workbench.emptyMoves}</td></tr> : null}
            </tbody>
          </table>
        </DshCard>
      </div>
    </div>
  )
}

