---
name: buddy-erp
description: M10 ERP 进销存连接器的使用指南：如何在对话中正确调用进销存工具完成查库存、开单、收款付款、出报表等业务操作，以及危险动作的确认规则。
version: 0.1.0
---

# M10 ERP 进销存使用指南

本连接器连接用户本机的进销存 ERP（SQLite 单文件库，数据不出本机）。通过 20 个工具完成主数据查询、七类业务单据、库存查询、财务收付与 13 张报表。

## 核心概念

1. **单据生命周期**：草稿(0) → 已提交(1) → 已审核(2) → 已执行(3) → 已关闭(4)。只有「执行」才真正改动库存与应收应付；「reverse 冲回」会撤销入账。
2. **单据类型**（create_bill 的 type 参数）：9=采购订单、1=采购入库、5=采购退货、2=销售出库、6=销售退货、3=库存调拨、4=库存盘点（数量可为负表示盘亏）。
3. **成本核算**：移动加权平均 + 批次先进先出。批次管理物料（list_materials 返回 isBatchManaged=true）建入库单时**必须**提供 batchNo。
4. **财务类型**（create_finance_bill 的 kind）：1=收款（对应销售出库）、2=付款（对应采购入库）、3=转账。

## 标准业务流

### 开单入库（最常见）
1. `list_materials` 查物料 ID；`list_warehouses` 查仓库 ID；`list_partners` 查供应商 ID（type=1 或 3）；
2. `create_bill` { type: 1, warehouseId, partnerId, lines: [{materialId, qty, price, batchNo?}] } —— 入库类单价必须 > 0；
3. 依次 `bill_action` submit → approve → execute；
4. `stock_balances` 核对结存。每一步把单号和状态回报给用户。

### 采购订单收货
1. `list_bills` { type: 9, state: 2 } 找已审核采购订单；
2. `create_bill` { type: 1, sourceBillId: 订单ID, ... } 下推收货，往来单位须与订单一致。

### 收款核销
1. `open_bills` { partnerId } 查该客户未结清单据与余额；
2. `create_finance_bill` { kind: 1, accountId, settlementLines: [{billId, amount}] }；
3. `finance_bill_action` submit → approve → execute。

### 出报表
`get_report` 传 report 枚举（13 张：inventory-summary / stock-status / stock-aging / in-out-balance / purchase-analysis / sales-analysis / ar-ap-aging / gross-margin / turnover / dashboard / batch-summary / batch-status / batch-io）。期间类报表先确认 dateFrom/dateTo。

## 安全与确认规则（必须遵守）

1. **执行入账（execute）与冲回（reverse）直接改动库存与账务**——调用前必须向用户复述单号、明细、金额并获得明确确认；
2. 用户要求「冲回/撤销某张单」时，先 `get_bill` 展示当前明细再确认，不要凭记忆操作；
3. 编辑类操作没有单据级修改接口：改单 = 冲回后另开新单（草稿态单据可作废）；
4. 其他工具覆盖不到的端点（xlsx 导出 format=xlsx、期初建账 /opening、CSV 导入）用 `erp_api_request`，调用前如实告知用户正在做什么；
5. 查询类工具（list_* / stock_* / get_report / erp_info / erp_backup）可直接调用无需确认。

## 故障排查

- 工具返回 401 且重试后仍失败：用户可能设置了锁屏口令 → 请用户在连接器配置的 env 中填写 ERP_PASSCODE；
- 报「期间已结账」：会计期间已 close，需用户在 ERP 系统页处理；
- 数据目录确认：`erp_info` 返回 dataDir/dbPath，可与用户核对是否连接了预期的库。
