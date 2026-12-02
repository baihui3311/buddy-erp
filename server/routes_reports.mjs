// 报表 R02–R14：口径与原 .NET 实现同义，支持 format=xlsx（零依赖生成）
import {
  fail, nowIso, todayInTz, dec2, dec4, qty, num2, num4, round2, round4, addDays, monthEnd, daysBetween
} from './util.mjs'

export function registerReportRoutes(on, db, engine) {
  const tzOf = () => engine.tzIana()

  const openDateOf = () => {
    const os = db.prepare('SELECT * FROM OpeningState ORDER BY Id LIMIT 1').get()
    return os?.OpeningDate || todayInTz(tzOf())
  }
  const u = undefined
  void u
  const matMap = () => {
    const m = new Map()
    for (const r of db.prepare('SELECT m.*, u.Name AS UnitName, c.Name AS CatName FROM Material m LEFT JOIN UnitOfMeasure u ON u.Id=m.BaseUnitId LEFT JOIN MaterialCategory c ON c.Id=m.CategoryId').all()) m.set(r.Id, r)
    return m
  }
  const whName = id => db.prepare('SELECT Name FROM Warehouse WHERE Id=?').get(id)?.Name ?? String(id)

  // 移动：billDate 归并（期初行用期初日期）
  function movesWithDates() {
    return db.prepare(`
      SELECT l.Id, l.WarehouseId, l.MaterialId, l.BatchNo, l.Direction, l.Qty, l.Amount, l.UnitCost,
        IFNULL(b.BillDate, substr(l.OccurredAt, 1, 10)) AS MoveDate, m.CategoryId
      FROM StockLedger l LEFT JOIN Bill b ON b.Id = l.BillId LEFT JOIN Material m ON m.Id = l.MaterialId`).all()
  }
  function openingRows() {
    const od = openDateOf()
    return db.prepare(`
      SELECT s.MaterialId, s.WarehouseId, s.Qty, s.Amount, s.BatchNo,
        IFNULL(NULLIF(s.Date, ''), ?) AS MoveDate
      FROM OpeningStock s`).all(od)
  }

  // R02/R05 共用窗口聚合（按物料或物料×仓库）
  function windowAggregate({ from, to, byWarehouse }) {
    const mats = matMap()
    const acc = new Map()
    const keyOf = (mid, wid) => (byWarehouse ? `${mid}:${wid}` : String(mid))
    const slot = (mid, wid) => {
      const k = keyOf(mid, wid)
      if (!acc.has(k)) acc.set(k, { materialId: mid, warehouseId: wid, openQty: 0, openAmount: 0, inQty: 0, inAmount: 0, outQty: 0, outAmount: 0 })
      return acc.get(k)
    }
    for (const o of openingRows()) {
      const s = slot(o.MaterialId, o.WarehouseId)
      if (o.MoveDate < from) { s.openQty += o.Qty; s.openAmount += o.Amount }
      else if (o.MoveDate <= to) { s.inQty += o.Qty; s.inAmount += o.Amount }
    }
    for (const m of movesWithDates()) {
      if (m.MoveDate > to) continue
      const s = slot(m.MaterialId, m.WarehouseId)
      if (m.MoveDate < from) {
        if (m.Direction > 0) { s.openQty += m.Qty; s.openAmount += m.Amount }
        else { s.openQty -= m.Qty; s.openAmount -= m.Amount }
      } else if (m.Direction > 0) { s.inQty += m.Qty; s.inAmount += m.Amount }
      else { s.outQty += m.Qty; s.outAmount += m.Amount }
    }
    const rows = []
    for (const s of acc.values()) {
      const mat = mats.get(s.materialId)
      const closeQty = round4(s.openQty + s.inQty - s.outQty)
      const closeAmount = round2(s.openAmount + s.inAmount - s.outAmount)
      rows.push({
        materialId: s.materialId, warehouseId: s.warehouseId,
        materialCode: mat?.Code ?? '', materialName: mat?.Name ?? '', spec: mat?.Spec ?? '',
        unit: mat?.UnitName ?? '', category: mat?.CatName ?? '',
        openQty: qty(round4(s.openQty)), openAmount: dec2(round2(s.openAmount)),
        inQty: qty(round4(s.inQty)), inAmount: dec2(round2(s.inAmount)),
        outQty: qty(round4(s.outQty)), outAmount: dec2(round2(s.outAmount)),
        closeQty: qty(closeQty), closeAmount: dec2(closeAmount),
        closePrice: closeQty > 0 ? dec2(closeAmount / closeQty) : dec2(0),
        _closeQtyN: closeQty, _closeAmountN: closeAmount, _cat: mat?.CatName ?? ''
      })
    }
    return rows
  }

  const gateCost = v => (engine.canSeeCost() ? v : null)

  // ---------------- R02 进销存汇总 ----------------
  on('GET', '/reports/inventory-summary', 'r02.view', report((q, fmt) => {
    const from = q.get('from') || `${todayInTz(tzOf()).slice(0, 7)}-01`
    const to = q.get('to') || todayInTz(tzOf())
    const wh = Number(q.get('warehouseId') ?? 0)
    const catId = Number(q.get('categoryId') ?? 0)
    const keyword = (q.get('keyword') ?? '').trim()
    let rows = windowAggregate({ from, to, byWarehouse: false })
    if (wh) rows = rows.filter(r => r.warehouseId === wh)
    if (catId) rows = rows.filter(r => (matMap().get(r.materialId)?.CategoryId === catId))
    if (keyword) rows = rows.filter(r => r.materialCode.includes(keyword) || r.materialName.includes(keyword))
    rows.sort((a, b) => (a._cat + a.materialCode).localeCompare(b._cat + b.materialCode))
    const out = []
    let lastCat = null
    const totals = { openQty: 0, openAmount: 0, inQty: 0, inAmount: 0, outQty: 0, outAmount: 0, closeQty: 0, closeAmount: 0 }
    let negativeCount = 0
    for (const r of rows) {
      if (r._cat !== lastCat) {
        lastCat = r._cat
        out.push({ kind: 'group', category: r._cat })
      }
      totals.openQty += Number(r.openQty); totals.openAmount += Number(r.openAmount)
      totals.inQty += Number(r.inQty); totals.inAmount += Number(r.inAmount)
      totals.outQty += Number(r.outQty); totals.outAmount += Number(r.outAmount)
      totals.closeQty += r._closeQtyN; totals.closeAmount += r._closeAmountN
      if (r._closeQtyN < 0) negativeCount++
      out.push({
        kind: null, materialCode: r.materialCode, materialName: r.materialName, spec: r.spec, unit: r.unit, category: r.category,
        openQty: r.openQty, openAmount: gateCost(r.openAmount), inQty: r.inQty, inAmount: gateCost(r.inAmount),
        outQty: r.outQty, outAmount: gateCost(r.outAmount), closeQty: r.closeQty,
        closePrice: gateCost(r.closePrice), closeAmount: gateCost(r.closeAmount)
      })
    }
    const data = {
      cutoff: nowIso(),
      totals: {
        openQty: qty(round4(totals.openQty)), openAmount: gateCost(dec2(totals.openAmount)),
        inQty: qty(round4(totals.inQty)), inAmount: gateCost(dec2(totals.inAmount)),
        outQty: qty(round4(totals.outQty)), outAmount: gateCost(dec2(totals.outAmount)),
        closeQty: qty(round4(totals.closeQty)), closeAmount: gateCost(dec2(totals.closeAmount))
      },
      negativeCount,
      rows: out
    }
    return withXlsx(fmt, data, '进销存汇总表', ['编码', '物料名称', '规格', '单位', '类别', '期初数量', '期初金额', '收入数量', '收入金额', '发出数量', '发出金额', '期末数量', '期末均价', '期末金额'],
      r => [r.materialCode, r.materialName, r.spec, r.unit, r.category, r.openQty, r.openAmount ?? '', r.inQty, r.inAmount ?? '', r.outQty, r.outAmount ?? '', r.closeQty, r.closePrice ?? '', r.closeAmount ?? ''])
  }))

  // ---------------- R03 库存状况 ----------------
  on('GET', '/reports/stock-status', 'r03.view', report((q, fmt) => {
    const wh = Number(q.get('warehouseId') ?? 0)
    const catId = Number(q.get('categoryId') ?? 0)
    const keyword = (q.get('keyword') ?? '').trim()
    const alertsOnly = q.get('alertsOnly') === 'true'
    const cost = engine.canSeeCost()
    let rows = db.prepare(`
      SELECT sb.*, w.Name AS warehouseName, m.Code AS materialCode, m.Name AS materialName,
        m.SafetyStock, m.MaxStock, m.Spec, u.Name AS UnitName, c.Name AS CatName, m.CategoryId
      FROM StockBalance sb JOIN Warehouse w ON w.Id=sb.WarehouseId JOIN Material m ON m.Id=sb.MaterialId
      LEFT JOIN UnitOfMeasure u ON u.Id=m.BaseUnitId LEFT JOIN MaterialCategory c ON c.Id=m.CategoryId`).all()
    if (wh) rows = rows.filter(r => r.WarehouseId === wh)
    if (catId) rows = rows.filter(r => r.CategoryId === catId)
    if (keyword) rows = rows.filter(r => r.materialCode.includes(keyword) || r.materialName.includes(keyword))
    const counts = { shortage: 0, over: 0, zero: 0, normal: 0 }
    const out = []
    for (const r of rows) {
      let status = 'normal'
      if (r.Qty === 0) { status = 'zero'; counts.zero++ }
      else if (r.SafetyStock > 0 && r.Qty < r.SafetyStock) { status = 'shortage'; counts.shortage++ }
      else if (r.MaxStock > 0 && r.Qty > r.MaxStock) { status = 'over'; counts.over++ }
      else counts.normal++
      if (alertsOnly && status === 'normal') continue
      out.push({
        materialCode: r.materialCode, materialName: r.materialName, spec: r.Spec, unit: r.UnitName,
        warehouseId: r.WarehouseId, warehouseName: r.warehouseName,
        bookQty: qty(r.Qty), available: qty(r.Qty), safety: qty(r.SafetyStock), max: qty(r.MaxStock),
        suggest: r.MaxStock > 0 && r.Qty < r.MaxStock ? qty(round4(r.MaxStock - r.Qty)) : '',
        amount: cost ? dec2(r.Amount) : null, status
      })
    }
    const order = { shortage: 0, over: 1, zero: 2, normal: 3 }
    out.sort((a, b) => order[a.status] - order[b.status] || a.materialCode.localeCompare(b.materialCode))
    const totals = {
      bookQty: round4(rows.reduce((s, r) => s + r.Qty, 0)),
      amount: cost ? round2(rows.reduce((s, r) => s + r.Amount, 0)) : null
    }
    const data = { cutoff: nowIso(), counts, totals, rows: out }
    return withXlsx(fmt, data, '库存状况表',
      ['物料编码', '物料名称', '规格', '仓库', '单位', '账面数量', '可用数量', '安全库存', '最高库存', '建议补货', '结存金额', '状态', '短缺量', '超储量'],
      r => [r.materialCode, r.materialName, r.spec, r.warehouseName, r.unit, r.bookQty, r.available, r.safety, r.max,
        r.suggest || '', r.amount ?? '', statusZh(r.status),
        r.status === 'shortage' ? qty(round4(Number(r.safety) - Number(r.available))) : '',
        r.status === 'over' ? qty(round4(Number(r.available) - Number(r.max))) : ''])
  }))

  function statusZh(s) { return s === 'shortage' ? '短缺' : s === 'over' ? '超储' : s === 'zero' ? '零库存' : '正常' }

  // ---------------- R04 库龄分析 ----------------
  on('GET', '/reports/stock-aging', 'r04.view', report((q, fmt) => {
    const asOf = q.get('asOf') || todayInTz(tzOf())
    const wh = Number(q.get('warehouseId') ?? 0)
    const catId = Number(q.get('categoryId') ?? 0)
    const keyword = (q.get('keyword') ?? '').trim()
    const mats = matMap()
    const lots = new Map()
    const addLot = (mid, wid, date, qN, amount, origQ, origA) => {
      const k = `${mid}:${wid}`
      if (!lots.has(k)) lots.set(k, [])
      lots.get(k).push({ date, qty: qN, amount, origQty: origQ, origAmount: origA })
    }
    const od = openDateOf()
    for (const o of openingRows()) {
      const mat = mats.get(o.MaterialId)
      if (!mat) continue
      const batchNo = o.BatchNo && o.BatchNo !== '' ? o.BatchNo : (mat.IsBatchManaged ? '期初' : null)
      if (batchNo === null) continue // 非批次物料按单一批次推进
      addLot(o.MaterialId, o.WarehouseId, o.MoveDate, o.Qty, o.Amount, o.Qty, o.Amount)
    }
    // 非批次物料：整体作为一个批次推进
    const nonBatchOpen = new Map()
    for (const o of openingRows()) {
      const mat = mats.get(o.MaterialId)
      if (mat && !(o.BatchNo && o.BatchNo !== '') && !mat.IsBatchManaged) {
        const k = `${o.MaterialId}:${o.WarehouseId}`
        const v = nonBatchOpen.get(k) ?? { date: o.MoveDate, qty: 0, amount: 0 }
        v.qty += o.Qty; v.amount += o.Amount
        nonBatchOpen.set(k, v)
      }
    }
    for (const [k, v] of nonBatchOpen) {
      if (v.qty > 0) {
        const [mid, wid] = k.split(':').map(Number)
        addLot(mid, wid, v.date, v.qty, v.amount, v.qty, v.amount)
      }
    }
    const moves = movesWithDates().filter(m => m.MoveDate <= asOf)
    moves.sort((a, b) => (a.MoveDate + a.Id).localeCompare(b.MoveDate + b.Id) || a.Id - b.Id)
    const k2 = (mid, wid) => `${mid}:${wid}`
    const outIn = new Map()
    for (const m of moves) {
      if (m.Direction > 0) {
        addLot(m.MaterialId, m.WarehouseId, m.MoveDate, m.Qty, m.Amount, m.Qty, m.Amount)
      } else {
        const k = k2(m.MaterialId, m.WarehouseId)
        outIn.set(k, (outIn.get(k) ?? 0) + m.Qty)
      }
    }
    const rows = []
    for (const [k, list] of lots) {
      let out = outIn.get(k) ?? 0
      const [mid, wid] = k.split(':').map(Number)
      const mat = mats.get(mid)
      for (const lot of list) {
        if (out <= 0.0001) break
        const take = Math.min(lot.qty, out)
        lot.qty -= take; lot.amount = lot.origAmount * (lot.qty / lot.origQty)
        out -= take
      }
      for (const lot of list) {
        if (lot.qty <= 0.0001) continue
        const ageDays = Math.max(0, daysBetween(lot.date, asOf))
        const bucket = ageDays <= 30 ? 'b0' : ageDays <= 60 ? 'b1' : ageDays <= 90 ? 'b2' : 'b3'
        const suggestion = ageDays <= 30 ? '正常周转' : ageDays <= 90 ? '优先领用' : ageDays <= 180 ? '建议折价处理 / 退供' : '呆滞处置'
        rows.push({
          materialCode: mat?.Code ?? '', materialName: mat?.Name ?? '', spec: mat?.Spec ?? '',
          warehouseId: wid, batchDate: lot.date, qty: qty(round4(lot.qty)),
          amount: gateCost(dec2(round2(lot.amount))), ageDays, bucket, suggestion
        })
      }
    }
    let filtered = rows
    if (wh) filtered = filtered.filter(r => r.warehouseId === wh)
    if (catId || keyword) {
      filtered = filtered.filter(r => {
        const mat = [...mats.values()].find(m => m.Code === r.materialCode)
        if (!mat) return false
        if (catId && mat.CategoryId !== catId) return false
        if (keyword && !(mat.Code.includes(keyword) || mat.Name.includes(keyword))) return false
        return true
      })
    }
    filtered.sort((a, b) => (b.bucket.localeCompare(a.bucket)) || (b.ageDays - a.ageDays) || a.materialCode.localeCompare(b.materialCode))
    const staleAmount = round2(filtered.filter(r => r.ageDays > 90).reduce((s, r) => s + Number(r.amount ?? 0), 0))
    const totalAmount = round2(filtered.reduce((s, r) => s + Number(r.amount ?? 0), 0))
    const totals = {
      qty: round4(filtered.reduce((s, r) => s + Number(r.qty), 0)), amount: totalAmount,
      b0: round2(filtered.filter(r => r.bucket === 'b0').reduce((s, r) => s + Number(r.amount ?? 0), 0)),
      b1: round2(filtered.filter(r => r.bucket === 'b1').reduce((s, r) => s + Number(r.amount ?? 0), 0)),
      b2: round2(filtered.filter(r => r.bucket === 'b2').reduce((s, r) => s + Number(r.amount ?? 0), 0)),
      b3: round2(filtered.filter(r => r.bucket === 'b3').reduce((s, r) => s + Number(r.amount ?? 0), 0))
    }
    const data = {
      cutoff: nowIso(), asOf,
      staleAmount: dec2(staleAmount),
      staleShare: totalAmount > 0 ? round4(staleAmount / totalAmount) : 0,
      totals, rows: filtered
    }
    return withXlsx(fmt, data, '库龄分析表',
      ['物料编码', '物料名称', '规格', '仓库', '批次日期', '结存数量', '结存金额', '库龄(天)', '账龄分档', '处置建议'],
      r => [r.materialCode, r.materialName, r.spec, whName(r.warehouseId), r.batchDate, r.qty, r.amount ?? '', r.ageDays,
        bucketZh(r.bucket), r.suggestion])
  }))

  function bucketZh(b) { return b === 'b0' ? '0–30 天' : b === 'b1' ? '31–60 天' : b === 'b2' ? '61–90 天' : '90 天以上' }

  // ---------------- R05 收发存月报 ----------------
  on('GET', '/reports/in-out-balance', 'r05.view', report((q, fmt) => {
    const period = q.get('period') || todayInTz(tzOf()).slice(0, 7)
    const start = `${period}-01`
    const end = monthEnd(period)
    const wh = Number(q.get('warehouseId') ?? 0)
    const catId = Number(q.get('categoryId') ?? 0)
    const keyword = (q.get('keyword') ?? '').trim()
    let rows = windowAggregate({ from: start, to: end, byWarehouse: true })
    if (wh) rows = rows.filter(r => r.warehouseId === wh)
    if (catId) rows = rows.filter(r => matMap().get(r.materialId)?.CategoryId === catId)
    if (keyword) rows = rows.filter(r => r.materialCode.includes(keyword) || r.materialName.includes(keyword))
    rows.sort((a, b) => a.materialCode.localeCompare(b.materialCode))
    let qtyOk = true, amtOk = true
    const sheet = []
    for (const r of rows) {
      const closeQty = round4(Number(r.openQty) + Number(r.inQty) - Number(r.outQty))
      const closeAmt = round2(Number(r.openAmount) + Number(r.inAmount) - Number(r.outAmount))
      if (Math.abs(closeQty - r._closeQtyN) > 0.0001) qtyOk = false
      if (Math.abs(closeAmt - r._closeAmountN) > 0.01) amtOk = false
      sheet.push({
        materialCode: r.materialCode, materialName: r.materialName, spec: r.spec, unit: r.unit, warehouseName: whName(r.warehouseId),
        openQty: r.openQty, openAmount: gateCost(r.openAmount), inQty: r.inQty, inAmount: gateCost(r.inAmount),
        outQty: r.outQty, outAmount: gateCost(r.outAmount), closeQty: r.closeQty, closeAmount: gateCost(r.closeAmount)
      })
    }
    const fmtN = n => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    const expression = `${fmtN(sheet.reduce((s, r) => s + Number(r.openAmount ?? 0), 0))} + ${fmtN(sheet.reduce((s, r) => s + Number(r.inAmount ?? 0), 0))} − ${fmtN(sheet.reduce((s, r) => s + Number(r.outAmount ?? 0), 0))} = ${fmtN(sheet.reduce((s, r) => s + Number(r.closeAmount ?? 0), 0))}`
    const data = {
      cutoff: nowIso(), period, start, end,
      check: { qtyBalanced: qtyOk, amountBalanced: amtOk, expression },
      rows: sheet
    }
    return withXlsx(fmt, data, '仓库原材料收发存月报表',
      ['物料编码', '物料名称', '规格', '单位', '仓库', '期初数量', '期初金额', '本期收入数量', '收入金额', '本期发出数量', '发出金额', '期末数量', '期末金额'],
      r => [r.materialCode, r.materialName, r.spec, r.unit, r.warehouseName, r.openQty, r.openAmount ?? '', r.inQty, r.inAmount ?? '', r.outQty, r.outAmount ?? '', r.closeQty, r.closeAmount ?? ''])
  }))

  // ---------------- R06 采购分析 ----------------
  on('GET', '/reports/purchase-analysis', 'r06.view', report((q, fmt) => {
    const from = q.get('from') || `${todayInTz(tzOf()).slice(0, 7)}-01`
    const to = q.get('to') || todayInTz(tzOf())
    const partnerId = Number(q.get('partnerId') ?? 0)
    let bills = db.prepare(`SELECT * FROM Bill WHERE Type IN (1,5) AND State IN (3,4)`).all()
      .filter(b => b.BillDate >= from && b.BillDate <= to)
    if (partnerId) bills = bills.filter(b => b.PartnerId === partnerId)
    const by = new Map()
    for (const b of bills) {
      if (!by.has(b.PartnerId)) by.set(b.PartnerId, { inbound: [], returns: [] })
      ;(b.Type === 1 ? by.get(b.PartnerId).inbound : by.get(b.PartnerId).returns).push(b)
    }
    const totalIn = bills.filter(b => b.Type === 1).reduce((s, b) => s + b.TotalAmount, 0)
    const rows = []
    for (const [pid, g] of by) {
      const p = db.prepare('SELECT * FROM Partner WHERE Id=?').get(pid)
      const amount = round2(g.inbound.reduce((s, b) => s + b.TotalAmount, 0))
      const qtyN = round4(g.inbound.reduce((s, b) => s + db.prepare('SELECT IFNULL(SUM(Qty),0) n FROM BillLine WHERE BillId=?').get(b.Id).n, 0))
      const returnAmount = round2(g.returns.reduce((s, b) => s + b.TotalAmount, 0))
      rows.push({
        partnerId: pid, partnerName: p?.Name ?? '未指定供应商',
        billCount: g.inbound.length, qty: qty(qtyN), amount: dec2(amount),
        share: totalIn > 0 ? round4(amount / totalIn) : null,
        returnAmount: dec2(returnAmount),
        returnRate: amount > 0 ? round4(returnAmount / amount) : null,
        payable: dec2(engine.partnerPayable(pid))
      })
    }
    rows.sort((a, b) => Number(b.amount) - Number(a.amount))
    const data = {
      cutoff: nowIso(), from, to,
      totals: {
        billCount: rows.reduce((s, r) => s + r.billCount, 0),
        amount: dec2(totalIn),
        returnAmount: dec2(rows.reduce((s, r) => s + Number(r.returnAmount), 0))
      },
      supplierCount: rows.length,
      top2Share: totalIn > 0 ? round4(rows.slice(0, 2).reduce((s, r) => s + Number(r.amount), 0) / totalIn) : null,
      rows
    }
    return withXlsx(fmt, data, '采购分析表',
      ['供应商', '单据数', '采购数量', '采购金额', '金额占比(%)', '均价', '退货金额', '退货率(%)', '未结应付'],
      r => [r.partnerName, r.billCount, r.qty, r.amount, pctStr(r.share), qtyDiv(r.amount, r.qty), r.returnAmount, pctStr(r.returnRate), r.payable])
  }))

  function qtyDiv(a, b) { const n = Number(b); return n > 0 ? dec2(Number(a) / n) : '' }
  function pctStr(v) { return v === null || v === undefined ? '' : `${round2(Number(v) * 100)}%` }

  // ---------------- R07 销售分析 ----------------
  on('GET', '/reports/sales-analysis', 'r07.view', report((q, fmt) => {
    const from = q.get('from') || `${todayInTz(tzOf()).slice(0, 7)}-01`
    const to = q.get('to') || todayInTz(tzOf())
    const dimension = q.get('dimension') || 'partner'
    const cost = engine.canSeeCost()
    const partnerId = Number(q.get('partnerId') ?? 0)
    let bills = db.prepare(`SELECT * FROM Bill WHERE Type IN (2,6) AND State IN (3,4)`).all()
      .filter(b => b.BillDate >= from && b.BillDate <= to)
    if (partnerId && dimension === 'partner') bills = bills.filter(b => b.PartnerId === partnerId)
    const by = new Map()
    for (const b of bills) {
      const sign = b.Type === 6 ? -1 : 1
      const lines = db.prepare('SELECT * FROM BillLine WHERE BillId=?').all(b.Id)
      if (dimension === 'partner') {
        const k = String(b.PartnerId ?? 0)
        const g = by.get(k) ?? { name: null, billIds: new Set(), qty: 0, amount: 0, cost: 0 }
        const p = b.PartnerId ? db.prepare('SELECT Name FROM Partner WHERE Id=?').get(b.PartnerId) : null
        g.name = p?.Name ?? '未指定客户'
        g.billIds.add(b.Id)
        for (const l of lines) { g.qty += sign * l.Qty; g.amount += sign * l.Amount; g.cost += sign * (l.CostAmount ?? 0) }
        by.set(k, g)
      } else {
        for (const l of lines) {
          const mat = db.prepare('SELECT Code, Name FROM Material WHERE Id=?').get(l.MaterialId)
          const k = String(l.MaterialId)
          const g = by.get(k) ?? { name: `${mat?.Code ?? ''} ${mat?.Name ?? '未知物料'}`.trim(), billIds: new Set(), qty: 0, amount: 0, cost: 0 }
          g.billIds.add(b.Id)
          g.qty += sign * l.Qty; g.amount += sign * l.Amount; g.cost += sign * (l.CostAmount ?? 0)
          by.set(k, g)
        }
      }
    }
    const totalAmount = [...by.values()].reduce((s, g) => s + g.amount, 0)
    const rows = [...by.values()].map(g => {
      const amount = round2(g.amount), costV = cost ? round2(g.cost) : null
      const profit = cost ? round2(amount - costV) : null
      const pid = dimension === 'partner' ? Number([...by.entries()].find(([, v]) => v === g)?.[0] ?? 0) : null
      const credit = dimension === 'partner' && pid ? Number(db.prepare('SELECT CreditLimit FROM Partner WHERE Id=?').get(pid)?.CreditLimit ?? 0) : null
      const receivable = dimension === 'partner' && pid ? engine.partnerReceivable(pid) : null
      return {
        name: g.name, billCount: g.billIds.size, qty: qty(round4(g.qty)),
        amount: dec2(amount), cost: gateCost(dec2(costV)), profit: gateCost(dec2(profit)),
        marginRate: cost && amount > 0 ? round4(profit / amount) : null,
        receivable: receivable === null ? null : dec2(receivable),
        creditLimit: credit === null ? null : dec2(credit),
        share: totalAmount > 0 ? round4(amount / totalAmount) : null
      }
    }).sort((a, b) => Number(b.amount) - Number(a.amount))
    const data = {
      cutoff: nowIso(), from, to, dimension,
      lowMarginCount: rows.filter(r => Number(r.amount) > 0 && r.marginRate !== null && r.marginRate < 0.08).length,
      overCreditCount: rows.filter(r => r.creditLimit !== null && Number(r.creditLimit) > 0 && Number(r.receivable) > Number(r.creditLimit)).length,
      rows
    }
    return withXlsx(fmt, data, '销售分析表',
      ['客户 / 物料', '单据数', '销售数量', '销售金额', '销售成本', '毛利', '毛利率(%)', '应收未结', '信用额度', '金额占比(%)'],
      r => [r.name, r.billCount, r.qty, r.amount, r.cost ?? '', r.profit ?? '', pctStr(r.marginRate), r.receivable ?? '', r.creditLimit ?? '', pctStr(r.share)])
  }))

  // ---------------- R08 应收应付账龄 ----------------
  on('GET', '/reports/ar-ap-aging', 'r08.view', report((q, fmt) => {
    const kind = q.get('kind') === 'ap' ? 'ap' : 'ar'
    const asOf = q.get('asOf') || todayInTz(tzOf())
    const mainType = kind === 'ar' ? 2 : 1
    const retType = kind === 'ar' ? 6 : 5
    const field = kind === 'ar' ? 'Receivable' : 'Payable'
    const bucketsOf = date => {
      const age = daysBetween(date, asOf)
      return age <= 30 ? 'notDue' : age <= 60 ? 'b1' : age <= 90 ? 'b2' : 'b3'
    }
    const by = new Map()
    const ensure = pid => {
      if (!by.has(pid)) by.set(pid, { notDue: 0, b1: 0, b2: 0, b3: 0, lastSettle: null })
      return by.get(pid)
    }
    const mains = db.prepare('SELECT * FROM Bill WHERE State IN (3,4) AND BillDate<=?').all(asOf)
      .filter(b => b.Type === mainType)
    for (const b of mains) {
      const remaining = round2(b.TotalAmount - settledStats(b.Id))
      if (remaining <= 0.005) continue
      ensure(b.PartnerId ?? 0)[bucketsOf(b.BillDate)] += remaining
    }
    for (const b of db.prepare('SELECT * FROM Bill WHERE State IN (3,4) AND BillDate<=?').all(asOf).filter(b => b.Type === retType)) {
      const settled = settledStats(b.Id)
      const signed = -(b.TotalAmount + settled)
      if (Math.abs(signed) <= 0.005) continue
      ensure(b.PartnerId ?? 0)[bucketsOf(b.BillDate)] += signed
    }
    for (const o of db.prepare('SELECT * FROM OpeningPartner').all()) {
      const amount = Number(o[field] ?? 0)
      if (Math.abs(amount) <= 0.005) continue
      ensure(o.PartnerId)[bucketsOf(o.Date || openDateOf())] += amount
    }
    const rows = []
    const arPartner = Number(q.get('partnerId') ?? 0)
    for (const [pid, g] of by) {
      if (arPartner && pid !== arPartner) continue
      const total = round2(g.notDue + g.b1 + g.b2 + g.b3)
      if (Math.abs(total) <= 0.005) continue
      const p = db.prepare('SELECT * FROM Partner WHERE Id=?').get(pid)
      const credit = Number(p?.CreditLimit ?? 0)
      const last = db.prepare(`SELECT MAX(s.SettledAt) t FROM Settlement s JOIN Bill b ON b.Id=s.BillId WHERE b.PartnerId=?`).get(pid)?.t
      rows.push({
        partnerId: pid, partnerName: p?.Name ?? '未指定往来单位',
        notDue: dec2(round2(g.notDue)), b1: dec2(round2(g.b1)), b2: dec2(round2(g.b2)), b3: dec2(round2(g.b3)),
        total: dec2(total),
        provision: dec2(round2(g.b1 * 0.03 + (g.b2 + g.b3) * 0.10)),
        creditLimit: credit > 0 ? dec2(credit) : null,
        usageRate: credit > 0 ? round4(total / credit) : null,
        overLimit: credit > 0 && total > credit,
        lastSettlement: last ?? null
      })
    }
    rows.sort((a, b) => Number(b.b3) - Number(a.b3) || Number(b.total) - Number(a.total))
    const overdue = round2(rows.reduce((s, r) => s + Number(r.b1) + Number(r.b2) + Number(r.b3), 0))
    const totalAll = round2(rows.reduce((s, r) => s + Number(r.total), 0))
    const data = {
      cutoff: nowIso(), asOf, kind,
      totals: { total: dec2(totalAll), overdue: dec2(overdue), overdueRate: totalAll > 0 ? round4(overdue / totalAll) : 0 },
      rows
    }
    return withXlsx(fmt, data, '应收应付账龄表',
      ['往来单位', '未到期', '31–60天', '61–90天', '90天以上', '未结合计', '坏账准备', '信用额度', '额度使用率(%)', '是否超额', '最近核销'],
      r => [r.partnerName, r.notDue, r.b1, r.b2, r.b3, r.total, r.provision, r.creditLimit ?? '', pctStr(r.usageRate), r.overLimit ? '是' : '否', r.lastSettlement ? r.lastSettlement.slice(0, 16).replace('T', ' ') : ''])
  }))

  function settledStats(billId) {
    return db.prepare('SELECT IFNULL(SUM(ABS(Amount)),0) n FROM Settlement WHERE BillId=?').get(billId).n
  }

  // ---------------- R09 毛利分析 ----------------
  on('GET', '/reports/gross-margin', 'r09.view', report((q, fmt) => {
    const from = q.get('from') || `${todayInTz(tzOf()).slice(0, 7)}-01`
    const to = q.get('to') || todayInTz(tzOf())
    const cost = engine.canSeeCost()
    const mats = matMap()
    const bills = db.prepare(`SELECT * FROM Bill WHERE Type IN (2,6) AND State IN (3,4)`).all()
      .filter(b => b.BillDate >= from && b.BillDate <= to)
    const by = new Map()
    for (const b of bills) {
      const sign = b.Type === 6 ? -1 : 1
      for (const l of db.prepare('SELECT * FROM BillLine WHERE BillId=?').all(b.Id)) {
        const g = by.get(l.MaterialId) ?? { qty: 0, amount: 0, cost: 0 }
        g.qty += sign * l.Qty; g.amount += sign * l.Amount; g.cost += sign * (l.CostAmount ?? 0)
        by.set(l.MaterialId, g)
      }
    }
    const catId = Number(q.get('categoryId') ?? 0)
    const keyword = (q.get('keyword') ?? '').trim()
    const rows = []
    for (const [mid, g] of by) {
      const mat = mats.get(mid)
      if (catId && mat?.CategoryId !== catId) continue
      if (keyword && !(mat?.Code ?? '').includes(keyword) && !(mat?.Name ?? '').includes(keyword)) continue
      const amount = round2(g.amount), costV = cost ? round2(g.cost) : null
      const profit = cost ? round2(amount - costV) : null
      rows.push({
        kind: null, materialId: mid, materialCode: mat?.Code ?? '', materialName: mat?.Name ?? '',
        material: mat?.Name ?? '', spec: mat?.Spec ?? '', unit: mat?.UnitName ?? '', category: mat?.CatName ?? '',
        qty: qty(round4(g.qty)), amount: dec2(amount), cost: gateCost(dec2(costV)), profit: gateCost(dec2(profit)),
        marginRate: cost && amount > 0 ? round4(profit / amount) : null
      })
    }
    const totalProfit = rows.reduce((s, r) => s + Number(r.profit ?? 0), 0)
    for (const r of rows) r.profitShare = totalProfit !== 0 ? round4(Number(r.profit ?? 0) / totalProfit) : null
    rows.sort((a, b) => (a.category + a.materialName).localeCompare(b.category + b.materialName))
    const out = []
    let lastCat = null
    for (const r of rows) {
      if (r.category !== lastCat) { lastCat = r.category; out.push({ kind: 'group', material: r.category }) }
      out.push(r)
    }
    const lowMarginCategories = [...new Set(rows.filter(r => r.marginRate !== null && r.marginRate < 0.08).map(r => r.category))]
    const data = { cutoff: nowIso(), from, to, lowMarginCategories, rows: out }
    return withXlsx(fmt, data, '毛利分析表',
      ['物料编码', '物料 / 分组', '规格', '单位', '类别', '数量', '销售额', '折后销售额', '成本单价', '销售成本', '毛利', '毛利率(%)', '毛利贡献(%)'],
      r => r.kind === 'group'
        ? ['', r.material, '', '', r.material, '', '', '', '', '', '', '', '']
        : [r.materialCode, r.materialName, r.spec, r.unit, r.category, r.qty, r.amount, r.amount, qtyDiv(r.cost, r.qty), r.cost ?? '', r.profit ?? '', pctStr(r.marginRate), pctStr(r.profitShare)])
  }))

  // ---------------- R10 库存周转 ----------------
  on('GET', '/reports/turnover', 'r10.view', report((q, fmt) => {
    const today = todayInTz(tzOf())
    const from = q.get('from') || addDays(today, -364)
    const to = q.get('to') || today
    const target = Number(q.get('target') ?? 5) || 5
    const cost = engine.canSeeCost()
    const spanDays = daysBetween(from, to) + 1
    const valueOf = date => {
      let v = 0
      for (const o of openingRows()) if (o.MoveDate <= date) v += o.Amount
      for (const m of movesWithDates()) if (m.MoveDate <= date) v += m.Direction > 0 ? m.Amount : -m.Amount
      return round2(v)
    }
    const mats = matMap()
    const cats = [...new Set([...mats.values()].map(m => m.CatName ?? '未分类'))]
    const openV = valueOf(addDays(from, -1))
    const closeV = valueOf(to)
    const catShare = new Map()
    for (const m of mats.values()) {
      const c = m.CatName ?? '未分类'
      catShare.set(c, (catShare.get(c) ?? 0) + 1)
    }
    const catOf = new Map()
    for (const m of mats.values()) catOf.set(m.Id, m.CatName ?? '未分类')
    const valueOfCat = (date, cat) => {
      let v = 0
      for (const o of openingRows()) if (o.MoveDate <= date && catOf.get(o.MaterialId) === cat) v += o.Amount
      for (const m of movesWithDates()) if (m.MoveDate <= date && catOf.get(m.MaterialId) === cat) v += m.Direction > 0 ? m.Amount : -m.Amount
      return round2(v)
    }
    const rows = cats.sort().map(name => {
      const open = valueOfCat(addDays(from, -1), name)
      const close = valueOfCat(to, name)
      const avg = round2((open + close) / 2)
      const costV = cost ? round2(salesCostOf(from, to, name)) : null
      const turns = cost && avg > 0 ? round4(costV / avg) : null
      const days = turns && turns > 0 ? Math.round(spanDays / turns) : null
      return {
        name, openAmount: gateCost(dec2(open)), closeAmount: gateCost(dec2(close)),
        averageAmount: gateCost(dec2(avg)), cost: gateCost(dec2(costV)),
        turns: gateCost(turns === null ? null : turns), days: gateCost(days),
        achievement: turns !== null ? round4(Math.min(1, turns / target)) : null
      }
    })
    function salesCostOf(f, t, cat = null) {
      let c = 0
      for (const b of db.prepare(`SELECT Id, Type, BillDate FROM Bill WHERE Type IN (2,6) AND State IN (3,4)`).all()) {
        if (b.BillDate < f || b.BillDate > t) continue
        const sign = b.Type === 6 ? -1 : 1
        for (const l of db.prepare('SELECT BillLine.MaterialId, CostAmount FROM BillLine WHERE BillId=?').all(b.Id)) {
          if (cat !== null && catOf.get(l.MaterialId) !== cat) continue
          c += sign * (l.CostAmount ?? 0)
        }
      }
      return c
    }
    const totalCost = cost ? round2(salesCostOf(from, to)) : null
    const avgAll = round2((openV + closeV) / 2)
    const turnsAll = cost && avgAll > 0 ? round4(totalCost / avgAll) : null
    const data = {
      cutoff: nowIso(), from, to, target,
      overall: {
        openAmount: gateCost(dec2(openV)), closeAmount: gateCost(dec2(closeV)), averageAmount: gateCost(dec2(avgAll)),
        cost: gateCost(dec2(totalCost)), turns: turnsAll,
        days: turnsAll && turnsAll > 0 ? Math.round(spanDays / turnsAll) : null,
        achievement: turnsAll !== null ? round4(Math.min(1, turnsAll / target)) : null
      },
      rows
    }
    return withXlsx(fmt, data, '库存周转表',
      ['类别', '期初金额', '期末金额', '平均库存', '销售成本', '周转次数', '周转天数', '目标达成(%)'],
      r => [r.name, r.openAmount ?? '', r.closeAmount ?? '', r.averageAmount ?? '', r.cost ?? '', r.turns ?? '', r.days ?? '', pctStr(r.achievement)])
  }))

  // ---------------- R12 批次进销存汇总 ----------------
  function batchAggregate(from, to, q) {
    const wh = Number(q.get('warehouseId') ?? 0)
    const keyword = (q.get('keyword') ?? '').trim()
    const mats = matMap()
    const acc = new Map()
    const key = (mid, wid, b) => `${mid}:${wid}:${b}`
    const slot = (mid, wid, b) => {
      const k = key(mid, wid, b)
      if (!acc.has(k)) acc.set(k, { materialId: mid, warehouseId: wid, batchNo: b, openQty: 0, openAmount: 0, inQty: 0, inAmount: 0, outQty: 0, outAmount: 0 })
      return acc.get(k)
    }
    const od = openDateOf()
    for (const o of db.prepare('SELECT * FROM OpeningStock').all()) {
      const mat = mats.get(o.MaterialId)
      if (!mat) continue
      const batchNo = o.BatchNo && o.BatchNo !== '' ? o.BatchNo : (mat.IsBatchManaged ? '期初' : null)
      if (!batchNo) continue
      const date = o.Date || od
      if (date > to) continue
      const s = slot(o.MaterialId, o.WarehouseId, batchNo)
      if (date < from) { s.openQty += o.Qty; s.openAmount += o.Amount }
      else { s.inQty += o.Qty; s.inAmount += o.Amount }
    }
    for (const m of movesWithDates()) {
      if (!m.BatchNo || m.MoveDate > to) continue
      const s = slot(m.MaterialId, m.WarehouseId, m.BatchNo)
      if (m.MoveDate < from) {
        if (m.Direction > 0) { s.openQty += m.Qty; s.openAmount += m.Amount }
        else { s.openQty -= m.Qty; s.openAmount -= m.Amount }
      } else if (m.Direction > 0) { s.inQty += m.Qty; s.inAmount += m.Amount }
      else { s.outQty += m.Qty; s.outAmount += m.Amount }
    }
    let rows = [...acc.values()].map(s => {
      const mat = mats.get(s.materialId)
      const closeQty = round4(s.openQty + s.inQty - s.outQty)
      const closeAmount = round2(s.openAmount + s.inAmount - s.outAmount)
      return {
        materialCode: mat?.Code ?? '', materialName: mat?.Name ?? '', spec: mat?.Spec ?? '', unit: mat?.UnitName ?? '',
        warehouseId: s.warehouseId, warehouseName: whName(s.warehouseId), batchNo: s.batchNo,
        openQty: qty(round4(s.openQty)), openAmount: gateCost(dec2(round2(s.openAmount))),
        inQty: qty(round4(s.inQty)), inAmount: gateCost(dec2(round2(s.inAmount))),
        outQty: qty(round4(s.outQty)), outAmount: gateCost(dec2(round2(s.outAmount))),
        closeQty: qty(closeQty), closeAmount: gateCost(dec2(closeAmount)),
        closePrice: closeQty > 0 ? dec2(round2(closeAmount / closeQty)) : dec2(0)
      }
    })
    if (wh) rows = rows.filter(r => r.warehouseId === wh)
    if (keyword) rows = rows.filter(r => r.materialCode.includes(keyword) || r.materialName.includes(keyword))
    rows.sort((a, b) => (a.materialCode + a.batchNo).localeCompare(b.materialCode + b.batchNo))
    return rows
  }

  on('GET', '/reports/batch-summary', 'r12.view', report((q, fmt) => {
    const from = q.get('from') || `${todayInTz(tzOf()).slice(0, 7)}-01`
    const to = q.get('to') || todayInTz(tzOf())
    const rows = batchAggregate(from, to, q)
    const data = {
      cutoff: nowIso(), from, to,
      totals: {
        openQty: qty(round4(rows.reduce((s, r) => s + Number(r.openQty), 0))),
        inQty: qty(round4(rows.reduce((s, r) => s + Number(r.inQty), 0))),
        outQty: qty(round4(rows.reduce((s, r) => s + Number(r.outQty), 0))),
        closeQty: qty(round4(rows.reduce((s, r) => s + Number(r.closeQty), 0)))
      },
      rows
    }
    return withXlsx(fmt, data, '批次进销存汇总表',
      ['物料编码', '物料名称', '规格', '单位', '仓库', '批次号', '期初数量', '期初金额', '收入数量', '收入金额', '发出数量', '发出金额', '期末数量', '期末均价', '期末金额'],
      r => [r.materialCode, r.materialName, r.spec, r.unit, r.warehouseName, r.batchNo, r.openQty, r.openAmount ?? '', r.inQty, r.inAmount ?? '', r.outQty, r.outAmount ?? '', r.closeQty, r.closePrice ?? '', r.closeAmount ?? ''])
  }))

  // ---------------- R13 批次库存状况 ----------------
  on('GET', '/reports/batch-status', 'r13.view', report((q, fmt) => {
    const asOf = q.get('asOf') || todayInTz(tzOf())
    const wh = Number(q.get('warehouseId') ?? 0)
    const keyword = (q.get('keyword') ?? '').trim()
    const mats = matMap()
    let rows = db.prepare(`
      SELECT b.*, w.Name AS warehouseName, m.Code AS materialCode, m.Name AS materialName
      FROM StockBatch b JOIN Warehouse w ON w.Id=b.WarehouseId JOIN Material m ON m.Id=b.MaterialId
      WHERE b.Qty > 0.0001 ORDER BY m.Code, b.BatchNo`).all()
    if (wh) rows = rows.filter(r => r.WarehouseId === wh)
    const out = rows.map(r => {
      const mat = mats.get(r.MaterialId)
      let inDate = null
      if (r.BatchNo === '期初') {
        const o = db.prepare('SELECT Date FROM OpeningStock WHERE MaterialId=? AND WarehouseId=? ORDER BY Id LIMIT 1').get(r.MaterialId, r.WarehouseId)
        inDate = o?.Date || openDateOf()
      }
      if (!inDate) {
        const l = db.prepare(`SELECT l.Id, IFNULL(b.BillDate, substr(l.OccurredAt,1,10)) AS d FROM StockLedger l
          LEFT JOIN Bill b ON b.Id=l.BillId WHERE l.WarehouseId=? AND l.MaterialId=? AND l.BatchNo=? AND l.Direction>0
          AND IFNULL(b.BillDate, substr(l.OccurredAt,1,10)) <= ? ORDER BY d, l.Id LIMIT 1`).get(r.WarehouseId, r.MaterialId, r.BatchNo, asOf)
        inDate = l?.d ?? r.CreatedAt.slice(0, 10)
      }
      const ageDays = Math.max(0, daysBetween(inDate, asOf))
      return {
        warehouseId: r.WarehouseId, warehouseName: r.warehouseName,
        materialCode: mat?.Code ?? r.materialCode, materialName: mat?.Name ?? r.materialName,
        spec: mat?.Spec ?? '', unit: mat?.UnitName ?? '', batchNo: r.BatchNo,
        qty: qty(r.Qty), amount: gateCost(dec2(r.Amount)),
        price: r.Qty > 0 ? dec2(round2(r.Amount / r.Qty)) : dec2(0),
        inDate, ageDays
      }
    })
    if (keyword) out = out.filter(r => r.materialCode.includes(keyword) || r.materialName.includes(keyword))
    const data = {
      cutoff: nowIso(), asOf,
      totals: {
        batchCount: out.length,
        qty: qty(round4(out.reduce((s, r) => s + Number(r.qty), 0))),
        amount: dec2(out.reduce((s, r) => s + Number(r.amount ?? 0), 0))
      },
      rows: out
    }
    return withXlsx(fmt, data, '批次库存状况表',
      ['仓库', '物料编码', '物料名称', '规格', '单位', '批次号', '结存数量', '结存金额', '批次均价', '入库日期', '库龄(天)'],
      r => [r.warehouseName, r.materialCode, r.materialName, r.spec, r.unit, r.batchNo, r.qty, r.amount ?? '', r.price, r.inDate, r.ageDays])
  }))

  // ---------------- R14 批次收发存月报 ----------------
  on('GET', '/reports/batch-io', 'r14.view', report((q, fmt) => {
    const period = q.get('period') || todayInTz(tzOf()).slice(0, 7)
    const start = `${period}-01`
    const end = monthEnd(period)
    const rows = batchAggregate(start, end, q)
    const data = { cutoff: nowIso(), period, rows }
    return withXlsx(fmt, data, '仓库原材料批次收发存月报表',
      ['物料编码', '物料名称', '规格', '仓库', '批次号', '期初数量', '期初金额', '本期收入数量', '收入金额', '本期发出数量', '发出金额', '期末数量', '期末金额'],
      r => [r.materialCode, r.materialName, r.spec, r.warehouseName, r.batchNo, r.openQty, r.openAmount ?? '', r.inQty, r.inAmount ?? '', r.outQty, r.outAmount ?? '', r.closeQty, r.closeAmount ?? ''])
  }))

  // ---------------- R11 经营看板 ----------------
  on('GET', '/reports/dashboard', 'r11.view', report((q, fmt) => {
    const period = q.get('period') || 'month'
    const today = todayInTz(tzOf())
    const year = Number(today.slice(0, 4))
    const month = Number(today.slice(5, 7))
    let from, to = today
    if (period === 'quarter') {
      const qStart = Math.floor((month - 1) / 3) * 3 + 1
      from = `${year}-${String(qStart).padStart(2, '0')}-01`
    } else if (period === 'year') from = `${year}-01-01`
    else from = `${today.slice(0, 7)}-01`
    const cost = engine.canSeeCost()
    const sumType = (types, f, t) => db.prepare(`SELECT IFNULL(SUM(TotalAmount),0) n FROM Bill WHERE Type IN (${types}) AND State IN (3,4) AND BillDate BETWEEN ? AND ?`).get(f, t).n
    const salesCostOf = (f, t) => {
      let c = 0
      for (const b of db.prepare(`SELECT Id, Type, BillDate FROM Bill WHERE Type IN (2,6) AND State IN (3,4)`).all()) {
        if (b.BillDate < f || b.BillDate > t) continue
        const sign = b.Type === 6 ? -1 : 1
        for (const l of db.prepare('SELECT CostAmount FROM BillLine WHERE BillId=?').all(b.Id)) c += sign * (l.CostAmount ?? 0)
      }
      return round2(c)
    }
    const purchaseAmount = round2(sumType('1', from, to) - sumType('5', from, to))
    const salesAmount = round2(sumType('2', from, to) - sumType('6', from, to))
    const costV = cost ? salesCostOf(from, to) : null
    const grossProfit = cost ? round2(salesAmount - costV) : null
    const inventoryAmount = cost ? round2(db.prepare('SELECT IFNULL(SUM(Amount),0) n FROM StockBalance').get().n) : null
    const pendingApprove = db.prepare('SELECT COUNT(*) n FROM Bill WHERE State=1').get().n + db.prepare('SELECT COUNT(*) n FROM FinanceBill WHERE State=1').get().n
    // 月度趋势：近 6 个月
    const monthly = []
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(year, month - 1 - i, 1))
      const m = d.toISOString().slice(0, 7)
      const s = `${m}-01`, e = monthEnd(m)
      monthly.push({ month: m, purchase: round2(sumType('1', s, e) - sumType('5', s, e)), sales: round2(sumType('2', s, e) - sumType('6', s, e)) })
    }
    // Top5 客户
    const topCustomers = []
    for (const b of db.prepare(`SELECT * FROM Bill WHERE Type=2 AND State IN (3,4)`).all()) {
      if (!b.PartnerId) continue
      const k = topCustomers.find(x => x.pid === b.PartnerId)
      if (k) k.amount = round2(k.amount + b.TotalAmount)
      else topCustomers.push({ pid: b.PartnerId, amount: round2(b.TotalAmount) })
    }
    for (const t of topCustomers) t.name = db.prepare('SELECT Name FROM Partner WHERE Id=?').get(t.pid)?.Name ?? ''
    topCustomers.sort((a, b) => b.amount - a.amount)
    const top5 = topCustomers.slice(0, 5).map(t => ({ name: t.name, amount: dec2(t.amount) }))
    // 库存构成
    const mats = matMap()
    const compMap = new Map()
    for (const sb of db.prepare('SELECT * FROM StockBalance').all()) {
      const c = mats.get(sb.MaterialId)?.CatName ?? '未分类'
      compMap.set(c, round2((compMap.get(c) ?? 0) + sb.Amount))
    }
    const composition = [...compMap.entries()].map(([name, amount]) => ({ name, amount: dec2(amount) })).sort((a, b) => Number(b.amount) - Number(a.amount))
    // 预警与重点事项
    const attention = []
    const shortage = db.prepare(`
      SELECT sb.Qty, sb.MaterialId, m.Code, m.Name FROM StockBalance sb JOIN Material m ON m.Id=sb.MaterialId
      WHERE m.SafetyStock > 0 AND sb.Qty < m.SafetyStock AND m.IsActive=1 ORDER BY sb.Qty LIMIT 2`).all()
    for (const s of shortage) {
      attention.push({ title: `物料 ${s.Code} ${s.Name} 低于安全库存`, source: 'R03 库存状况', current: qty(s.Qty), threshold: '安全库存', action: '生成补货计划' })
    }
    const ar = db.prepare(`SELECT IFNULL(SUM(b.TotalAmount),0) n FROM Bill b WHERE b.Type=2 AND b.State IN (3,4)`).get().n
      - db.prepare(`SELECT IFNULL(SUM(ABS(s.Amount)),0) n FROM Settlement s JOIN Bill b ON b.Id=s.BillId WHERE b.Type=2`).get().n
    if (ar > 0) attention.push({ title: '应收逾期（账龄 > 30 天未结）', source: 'R08 应收账龄', current: dec2(ar), threshold: '0.00', action: '启动催收' })
    const lowCat = lowMarginCategoryOf()
    if (lowCat) attention.push({ title: `分类「${lowCat.name}」毛利率偏低`, source: 'R09 毛利分析', current: `${lowCat.rate}%`, threshold: '8.0%', action: '复核售价或改供应商' })
    function lowMarginCategoryOf() {
      const from2 = `${today.slice(0, 7)}-01`
      const byCat = new Map()
      for (const b of db.prepare(`SELECT * FROM Bill WHERE Type IN (2,6) AND State IN (3,4)`).all().filter(b => b.BillDate >= from2 && b.BillDate <= today)) {
        const sign = b.Type === 6 ? -1 : 1
        for (const l of db.prepare('SELECT * FROM BillLine WHERE BillId=?').all(b.Id)) {
          const mat = mats.get(l.MaterialId)
          const c = mat?.CatName ?? '未分类'
          const g = byCat.get(c) ?? { amount: 0, cost: 0 }
          g.amount += sign * l.Amount; g.cost += sign * (l.CostAmount ?? 0)
          byCat.set(c, g)
        }
      }
      for (const [name, g] of byCat) {
        if (g.amount > 0) {
          const rate = round2((g.amount - g.cost) / g.amount * 100)
          if (rate < 8) return { name, rate }
        }
      }
      return null
    }
    const receivable = engine.partnerReceivableTotal()
    const data = {
      cutoff: nowIso(), period, from, to,
      kpis: {
        purchaseAmount: dec2(purchaseAmount), salesAmount: dec2(salesAmount),
        grossProfit: grossProfit === null ? null : dec2(grossProfit),
        inventoryAmount: inventoryAmount === null ? null : dec2(inventoryAmount),
        marginRate: cost && salesAmount > 0 ? round4(grossProfit / salesAmount) : null,
        turnover: null, receivable: dec2(receivable), accountBalance: null
      },
      pending: { pendingApprove },
      monthly, topCustomers: top5, composition,
      attention
    }
    return withXlsx(fmt, data, '经营看板', ['事项', '来源', '当前值', '阈值', '建议动作'],
      r => [r.title, r.source, String(r.current), String(r.threshold), r.action], 'attention')
  }))

  // ---------------- 导出包装 ----------------
  function report(handler) {
    return ctx => {
      const fmt = ctx.q.get('format')
      const data = handler(ctx.q, fmt, ctx)
      if (fmt === 'xlsx' && data?._xlsx) return data._xlsx
      return { status: 200, json: data }
    }
  }
  function withXlsx(fmt, data, title, headers, rowMap, rowsKey = 'rows') {
    if (fmt === 'xlsx') {
      const rows = (data[rowsKey] ?? []).filter(r => r.kind !== 'group')
      const sheet = [headers, ...rows.map(rowMap)]
      data._xlsx = {
        status: 200,
        raw: engine.xlsxBuild([{ name: title.slice(0, 31), rows: sheet }]),
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: `${title}-${todayInTz(tzOf()).replace(/-/g, '')}.xlsx`
      }
    }
    return data
  }
}
