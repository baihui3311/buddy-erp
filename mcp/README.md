# buddy-erp MCP 连接器 · 打包与上架指南

本目录是 [WorkBuddy 开放平台](https://open.workbuddy.cn) 连接器提交包 + npm 分发包的合一骨架：

```
mcp/
├── server.mjs               # MCP Server（stdio，零依赖，入口）
├── connector-meta.json      # 开放平台资产元信息（name/source/描述/示例/权限声明）
├── mcp.json                 # 连接配置（单 Server，stdio + 平台托管 Node runtime）
├── icon.svg                 # 64×64 透明背景图标
├── skills/buddy-erp/SKILL.md  # 配套技能（Agent 调用规范与确认规则）
└── README.md                # 本文件
```

## 一、本地验证（上架前必做）

```bash
# 1. 引擎自检（复用仓库既有验收）
npm run selfcheck

# 2. 本地 stdio 连通性：向 stdin 发两条 JSON-RPC，确认 initialize / tools/list 正常
node -e "
const { spawn } = require('node:child_process');
const p = spawn('node', ['mcp/server.mjs']);
p.stdout.on('data', d => { console.log(d.toString()); p.kill(); });
p.stdin.write(JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2024-11-05'}}) + '\n');
p.stdin.write(JSON.stringify({jsonrpc:'2.0',id:2,method:'tools/list'}) + '\n');
"

# 3. WorkBuddy 本机试用（不经市场）：连接器管理页 → 自定义连接器，粘贴：
#    { "mcpServers": { "buddy-erp": { "type": "stdio", "command": "node",
#        "args": ["<本仓库绝对路径>/mcp/server.mjs"] } } }
```

## 二、npm 发布（自动下载部署的载体）

1. 确认根 `package.json` 已含 `"bin": { "buddy-erp": "./mcp/server.mjs" }` 且 `files` 白名单包含 `"mcp/"`；
2. `npm login` 后执行 `npm publish --access public`（包名 `buddy-erp`，首次发布前先 `npm view buddy-erp` 确认未被占用）；
3. 发布后 `mcp.json` 中的 `npx -y buddy-erp@latest` 即可实现用户侧自动下载安装部署；
4. 版本迭代：同步递增 `connector-meta.json` 的 `version` 与 `package.json` 的 `version`，重新提交平台审核。

## 三、开放平台提交（个人认证 + 公开上架）

1. 登录 `https://open.workbuddy.cn`，完成个人实名认证；
2. 创建「连接器」资产，`source` 填 `buddy-erp`（kebab-case 全局唯一）；
3. 按官方文档要求打包上传本目录（如平台要求 zip：将本目录打为 `buddy-erp-connector.zip`）；
4. 自查清单（提交前逐项核对）：
   - [ ] `source` kebab-case 全局唯一
   - [ ] 中英文描述 + ≥2 个使用示例（connector-meta.json 已含 6 个）
   - [ ] 工具描述含业务用途与适用场景（server.mjs 已内置）
   - [ ] 无硬编码密钥；`ERP_PASSCODE` 走 env 注入并在 envDescription 说明
   - [ ] 最小权限：数据仅落 `~/.m10-erp/data/`，permissions.dataAccess 已如实声明
   - [ ] 真实凭证连通性验证（本地 stdio 实跑 + 业务闭环）
   - [ ] `minWorkbuddyVersion` 已声明
   - [ ] 图标 64×64 透明背景，无侵权素材
5. 提交审核（安全扫描 → AI 审核 → 人工抽检，官方约 7 个工作日）；
6. 审核通过 → 后台手动「发布」上架市场。

## 四、已知待确认项（如实说明）

1. `mcp.json` 中 `runtime` 托管 Node 的**确切字段名与结构**需在提交时对照开放平台最新文档确认（当前为合理推断结构，已加 `_runtimeNote` 标注）；
2. `connector-meta.json` 的字段命名以平台提交表单为准，多余字段平台通常会忽略或要求调整；
3. 若平台要求 token 鉴权模式：新增 `token-schema.json`（一个 password 型字段 `ERP_PASSCODE`），并将 `mcp.json` 的 env 值改为 `${ERP_PASSCODE}`。
