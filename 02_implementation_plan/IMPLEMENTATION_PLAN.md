# P040 ProviderContract｜实施计划书
**PROJECT_ID:** `P040`  
**SLUG:** `providercontract`  
**SPEC_VERSION:** `1.0.0`  
**PLAN_VERSION:** `1.0.0`  
**计划日期：** 2026-11-29  
**状态：** `READY_FOR_S0 / NO_CODE_BUILT`  
**权威产品契约：** `PROJECT_BOOK.md 1.0.0`  
**Owner 代理：** Muse（派工、门禁、协调、取证、归档；不写业务代码、不写测试）

> 本计划把 P040 固定为 80 工时 / 单人 2 周。所有 PASS、检出率、耗时、截图和报告均为待验证门槛，不是已运行结果。每个编码、修复、评审和集成任务均使用全新独立模型会话；施工 Agent 不依赖旧聊天隐式记忆。

---

## 1. 不可变施工决定与开工门槛

1. 项目只做 P040 ProviderContract；去重裁决为 GO。P018 DualChannel 的 MCP Tool Result → Model Input 边界不得进入本项目。
2. 固定 3 个 Adapter：`litellm-zai`、`vercel-ai-anthropic`、`openai-node`；固定 3 种模式：`json_schema`、`json_object`、`json_tool`。
3. 固定 30 clean fixtures、18 个确定性 mutation 实例。不得为了通过而删掉失败 fixture、改变预言或把 unsupported 改成 pass。
4. 所有 SDK 必须走实际公开调用路径；所有请求只能发到本地 Mock Provider。禁止真实模型、真实 API Key、真实外网、私有 monkeypatch、未公开内部接口。
5. S0 = T001–T002。任一 Adapter 无法通过公开 transport / base URL 注入可靠捕获，或需要真实模型 / 外网 / 真实 key，立即 `S0 FAIL / STOP`；T003–T014 不得启动。
6. 运行时仅 loopback；不监听 `0.0.0.0`；不使用远程字体、CDN、遥测、数据库、GPU、Docker 或云服务。
7. 主技术栈 Node 24.x、TypeScript 5.x、React 19.x、Vite 7.x、Vitest、Playwright；LiteLLM runner 使用 Python 3.12+。T001 以 VM 实测兼容组合锁定精确依赖版本。
8. 预算 £0 / $0；MIT；0 名真人参与者；所有 fixtures、请求、响应和错误均为合成数据。
9. 项目源代码和测试由 Coding Agent 完成；Muse 只负责调度、运行门禁、核验日志、合并协调和归档。
10. 四份规格文件必须先归档，Muse 核对 Markdown / DOCX 内容一致后才能派发 T001。

## 2. 里程碑与阶段门槛

| 阶段 | 任务 | 工时 | 退出门槛 |
|---|---|---:|---|
| S0 环境与可行性 | T001–T002 | 10h | 三个实际 Adapter 路径均可向 loopback 发请求、被捕获并接收合成响应；外网请求 0；否则 STOP |
| S1 契约内核 | T003–T008 | 37h | 30 clean fixtures、18/18 mutation、Oracle 100 次 SHA 一致；unsupported / N/A 分类正确 |
| S2 CLI / UI | T009–T010 | 13h | CLI run / compare / verify 可用；矩阵 UI、diff、Mutation Lab 和报告导出可操作 |
| S3 集成与独立审查 | T011–T012 | 10h | 单测、契约测试、E2E、离线检查通过；独立审查无未关闭 P0/P1 |
| S4 修复与冻结 | T013–T014 | 10h | 修复复测通过；源码、依赖、测试、截图、日志、哈希与发布清单一致 |
| **合计** | **T001–T014** | **80h** | **两周内交付可复现 MVP；超出范围的需求登记为后续版本** |

### 2.1 依赖图

```text
T001 环境 / 锁版本
   ↓
T002 S0 三 Adapter loopback 捕获门
   ↓
T003 canonical contract + 30 fixtures
   ↓
   ├── T004 OpenAI JS Adapter
   ├── T005 Vercel Anthropic Adapter
   └── T006 LiteLLM Z.AI Adapter
              ↓
        T007 响应归一化 / 错误分类
              ↓
        T008 Oracle / 18 mutations
              ↓
        T009 CLI / JSON / Markdown / compare
              ↓
        T010 React 矩阵 UI / Mutation Lab
              ↓
        T011 集成、E2E、离线和确定性验证
              ↓
        T012 独立代码审查
              ↓
        T013 修复与复审
              ↓
        T014 冻结、打包、清单与交付
```

T004–T006 文件所有权互斥；不得并发修改 `src/core/types.ts`、`src/oracle/` 或公共 fixture schema。计划按单人顺序施工，不以多 Agent 并行作为工期前提。

## 3. 工作区布局

```text
P040-providercontract/
├── 00_control/
│   ├── PROJECT_STATE.json
│   ├── TASKBOARD.csv
│   ├── ENVIRONMENT.md
│   ├── DECISIONS.md
│   └── CHANGELOG.md
├── 01_project_book/
│   ├── PROJECT_BOOK.md
│   └── PROJECT_BOOK.docx
├── 02_implementation_plan/
│   ├── IMPLEMENTATION_PLAN.md
│   └── IMPLEMENTATION_PLAN.docx
├── 03_tasks/
│   ├── TASK_INDEX.md
│   ├── P040-T001.md ... P040-T014.md
│   └── handoffs/
├── 04_source/
│   ├── package.json
│   ├── package-lock.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── playwright.config.ts
│   ├── README.md
│   ├── LICENSE
│   ├── THIRD_PARTY_NOTICES.md
│   ├── src/
│   │   ├── core/
│   │   ├── adapters/openai/
│   │   ├── adapters/vercel-anthropic/
│   │   ├── mock-provider/
│   │   ├── oracle/
│   │   ├── mutations/
│   │   ├── report/
│   │   ├── cli/
│   │   └── ui/
│   └── adapters/litellm-python/
│       ├── pyproject.toml
│       ├── requirements.lock
│       ├── runner.py
│       └── tests/
├── 05_tests/
│   ├── fixtures/clean/
│   ├── fixtures/mutations/
│   ├── golden/
│   ├── unit/
│   ├── contract/
│   └── e2e/
├── 06_reviews/
│   ├── REVIEW_INDEX.md
│   ├── REVIEW_PACK_01.md
│   ├── REVIEW_PACK_02.md
│   └── independent-review/
├── 07_evidence/
│   ├── s0/
│   ├── runtime_logs/
│   ├── screenshots/
│   ├── demo/
│   └── metrics/
├── 08_release/
│   ├── README.md
│   ├── RELEASE_NOTES.md
│   ├── USER_GUIDE.md
│   ├── HOW_TO_REPRODUCE.md
│   ├── RELEASE_MANIFEST.json
│   ├── SHA256SUMS
│   └── source-release.zip
└── 09_references/
    └── SOURCES.md
```

实际绝对路径由 T001 记录，不假设 Windows D 盘或特定 Linux 用户名。

## 4. 技术接口契约

### 4.1 AdapterRunner

```ts
interface AdapterRunner {
  readonly adapterId: string;
  readonly sdkName: string;
  readonly sdkVersion: string;
  run(
    fixture: ContractFixture,
    localEndpoint: string
  ): Promise<WireObservation>;
}
```

Adapter 只能调用真实 SDK 的公开接口。Adapter 不得在内部自行构造“伪实际请求”来代替 SDK 运行。

### 4.2 Fixture 契约

```ts
interface ContractFixture {
  schema_version: "provider-contract.fixture/v1";
  fixture_id: string;
  adapter_id: "litellm-zai" | "vercel-ai-anthropic" | "openai-node";
  mode: "json_schema" | "json_object" | "json_tool";
  model_profile: string;
  intent: {
    schemaName?: string;
    schema?: Record<string, unknown>;
    strict?: boolean;
  };
  expected: {
    capability:
      | "NATIVE"
      | "EMULATED_TOOL"
      | "EXPLICIT_UNSUPPORTED"
      | "CONDITIONAL"
      | "NOT_APPLICABLE";
    requestAssertions: Array<Record<string, unknown>>;
    responseClass: string;
  };
  syntheticResponseId: string;
}
```

### 4.3 WireObservation / Report

- 捕获 method、path、allowlist Header、body、合成 response status/body、SDK normalized result/error。
- `Authorization`、Cookie、Key 等永不写入观察记录。
- JSON object key 顺序忽略，数组顺序保留，类型严格比较。
- 报告 Schema 固定为 `provider-contract.report/v1`。
- Finding 至少包含 `code`、`path`、`kind`、`expected`、`actual`、`fixture_id`、`adapter_id`。

### 4.4 Python runner 交接

LiteLLM Python runner 通过 stdin / stdout JSONL 与 Node 主进程交互：

- 输入：一条合成 fixture、loopback endpoint、假 API Key、adapter profile；
- 输出：一条 `WireObservation` 或结构化 `HARNESS_ERROR`；
- 不输出环境变量、不输出真实凭据、不自行联网；
- 非零退出码必须使上层 run verdict 失败，不允许吞错后返回成功。

## 5. 原子任务卡

所有任务统一约定：

- `TASK_ID` 唯一；
- 输入包含项目版本、base commit、接口契约和上一步 handoff；
- 每张任务卡开全新模型会话；
- 构建者和独立审查者尽可能使用不同模型 / 不同会话；
- 不允许两个任务同时修改同一文件；
- 先验收后合并；
- 完成必须提交 diff、命令、退出码、日志、改动文件列表和 SHA-256；
- 失败不得伪报 PASS；按任务卡回退或停止。

### P040-T001｜环境盘点与工程骨架（3h）

- **目标：** 探测 VM 实际环境，建立可重复的 Node + Python 工程骨架并锁定依赖。
- **输入：** `PROJECT_BOOK.md`、本计划、Muse 已实测免费模型能力清单（仅用于后续派工）。
- **输出：** `00_control/ENVIRONMENT.md`、`04_source/package.json`、lock 文件、`tsconfig.json`、最小 README、`LICENSE`。
- **禁止修改：** 两份规格文件、P018 / P039 项目文件、任何真实用户文件。
- **验收命令：**
  ```bash
  node -v
  npm -v
  python --version
  python -m pip --version
  git --version
  npm run typecheck
  npm run build
  ```
- **预期证据：** OS / CPU / RAM / Node / npm / Python / pip / Git / 浏览器版本、磁盘空间、锁文件 SHA、构建日志。
- **完成定义：** Node 24.x、Python 3.12+ 或已核实的兼容组合可用；依赖精确锁定；无付费服务。
- **失败回退：** 若没有可用 Python 环境且不能用已有免费工具安装，停止并报告，不删除 LiteLLM 目标适配器。

### P040-T002｜S0：三 Adapter 本地捕获技术验证（7h）

- **目标：** 证明三个实际 SDK / Provider Adapter 均可经公开配置向本地 Mock Provider 发请求、被捕获并接收合成响应。
- **输入：** T001 环境报告；三个 Adapter 目标；本地 loopback endpoint。
- **输出：** 最小 smoke harness、`scripts/verify-s0.*`、`07_evidence/s0/` 全套日志与捕获样本。
- **禁止修改：** `PROJECT_BOOK.md`、`IMPLEMENTATION_PLAN.md`、P018 源码、SDK 安装目录。
- **验收命令：**
  ```bash
  npm run verify:s0
  python -m pytest adapters/litellm-python/tests -q
  ```
- **预期证据：** 3/3 Adapter 请求捕获、3/3 合成响应回传、真实外网请求 0、真实 API Key 0、无 private monkeypatch。
- **完成定义：** 每个 Adapter 均走实际公开 SDK 路径；请求体可见；响应由真实 SDK 解析；S0 报告标记 PASS。
- **失败回退：** 任一 Adapter 不能通过公开 transport / base URL 捕获，或必须访问真实供应商、使用真实 Key、修改第三方源码，立即 `S0 FAIL / STOP`。T003–T014 不得启动。

### P040-T003｜Canonical Contract 与 30 Fixtures（5h）

- **目标：** 冻结 canonical intent、capability profile、fixture schema 和 30 组 clean fixtures。
- **输入：** S0 PASS；产品书 §3–§7。
- **输出：** `src/core/types.ts`、`src/core/fixture-schema.ts`、`05_tests/fixtures/clean/`、`05_tests/golden/`。
- **禁止修改：** 三个 Adapter 目录、UI、报告格式以外的公共接口。
- **验收命令：**
  ```bash
  npm run test:fixtures
  npm run typecheck
  ```
- **预期证据：** fixture ID 清单、30/30 schema validation、每个 N/A / unsupported 的理由和预期状态。
- **完成定义：** 30 fixtures 数量固定；每个 fixture 有唯一 ID、Adapter、mode、expected capability、request assertions、response class。
- **失败回退：** fixture 预言有争议时先修规格 / ADR；不得在 Oracle 中临时猜测。

### P040-T004｜OpenAI JavaScript Adapter（6h）

- **目标：** 用官方 OpenAI JS SDK 公开调用路径验证 `json_schema`、`json_object` 请求和响应映射。
- **输入：** T003 类型与 fixtures；T002 loopback transport。
- **输出：** `src/adapters/openai/`、Adapter 单测、捕获样本。
- **禁止修改：** 公共 `types.ts`、其他两个 Adapter、Oracle。
- **验收命令：**
  ```bash
  npm run test:adapter:openai
  ```
- **预期证据：** method/path/body/header、Schema/strict 字段、合成成功与 Provider Error 解析日志。
- **完成定义：** 请求来自真实 SDK 调用，不是手工拼接；所有适用 fixtures 按 golden contract 判定。
- **失败回退：** 若 SDK 不支持某路径，记录 `EXPECTED_UNSUPPORTED` 并由独立审查确认；不伪造 native support。

### P040-T005｜Vercel AI Anthropic Adapter（7h）

- **目标：** 验证 native `outputFormat` 与 `jsonTool` 两种路径及 beta Header 条件。
- **输入：** T003 fixtures；T002 local fetch / base URL。
- **输出：** `src/adapters/vercel-anthropic/`、Header fixtures、响应解析测试。
- **禁止修改：** OpenAI / LiteLLM Adapter、公共 contract、P018。
- **验收命令：**
  ```bash
  npm run test:adapter:vercel-anthropic
  ```
- **预期证据：** native 模式请求、`jsonTool` 请求、Header 存在 / 不存在两类样本、tool-use 响应解析。
- **完成定义：** native 模式只按 capability profile 发 structured-output beta Header；`jsonTool` 不误带该 Header；响应和错误分类正确。
- **失败回退：** 若所锁版本公开 API 与构思 API 不同，按官方文档改用同能力的公开入口并记录 ADR；不得 monkeypatch 私有函数。

### P040-T006｜LiteLLM Z.AI Adapter（7h）

- **目标：** 验证 LiteLLM `completion()` 的 Z.AI Provider 路径，重点检查 `response_format` 静默丢弃、明确 unsupported 与 tool fallback。
- **输入：** T003 fixtures；T002 Python loopback endpoint；锁定的 LiteLLM 版本。
- **输出：** `adapters/litellm-python/runner.py`、Python tests、JSONL protocol、捕获日志。
- **禁止修改：** Node 公共类型、其他 Adapter、第三方 site-packages。
- **验收命令：**
  ```bash
  python -m pytest adapters/litellm-python/tests -q
  npm run test:adapter:litellm
  ```
- **预期证据：** 实际 `litellm.completion()` 调用、捕获的 body、显式 unsupported / forced tool fallback 结果、无外网日志。
- **完成定义：** 静默丢弃必定被识别为 `CONTRACT_VIOLATION`；明确 unsupported 可按 fixture 判 `EXPECTED_UNSUPPORTED`；不得修改第三方 SDK。
- **失败回退：** 只允许修复本项目 runner / transport；若只能靠私有 monkeypatch 观察请求，回到 S0 STOP 规则。

### P040-T007｜响应归一化与错误分类（5h）

- **目标：** 统一结构化文本、JSON object、工具参数、拒绝、incomplete、Provider Error 和 Adapter Parse Error。
- **输入：** 三个 Adapter 的真实捕获样本；产品书 §6.5。
- **输出：** `src/core/response-normalizer.ts`、`src/core/error-taxonomy.ts`、对应测试。
- **禁止修改：** Adapter 的 wire mapping；未经 ADR 不修改 fixture expected。
- **验收命令：**
  ```bash
  npm run test:normalizer
  ```
- **预期证据：** 每类 synthetic response 的输入、输出和分类日志。
- **完成定义：** 正常、拒绝、截断和错误不能互相误判；未知 envelope 必须 `INCONCLUSIVE` / `HARNESS_ERROR`。
- **失败回退：** 缺少证据时新增 fixture 或标记 unsupported；不把未知响应归为成功。

### P040-T008｜独立 Oracle 与 18 个变异（7h）

- **目标：** 实现独立路径比较器、Header policy、verdict 和固定 mutation runner。
- **输入：** T003–T007；冻结 golden contract。
- **输出：** `src/oracle/`、`src/mutations/`、18 个 mutation fixtures、`05_tests/contract/`。
- **禁止修改：** 第三方 SDK 源码、适配器内部映射、已冻结的 30 clean fixture 预言（除 ADR 批准）。
- **验收命令：**
  ```bash
  npm run test:oracle
  npm run contract:mutations
  npm run verify:determinism -- --runs 100
  ```
- **预期证据：** 18/18 finding code、clean FPR 统计、100 次 Oracle SHA-256 清单。
- **完成定义：** 已知变异检出率 18/18；clean 误报不超过 1/30；100 次确定性分析 hash 100/100 相同。
- **失败回退：** 先由独立 Oracle reviewer 复核预言；不降低门槛、不删 mutant。

### P040-T009｜CLI / JSON / Markdown / Compare（5h）

- **目标：** 实现 `doctor`、`run`、`mutations`、`compare`、`verify-report`。
- **输入：** T008 Oracle API。
- **输出：** `src/cli/`、`src/report/`、命令文档、合成样例报告。
- **禁止修改：** Oracle 核心比较语义、Adapter wire mapping。
- **验收命令：**
  ```bash
  npm run test:cli
  npm run contract:run -- --suite core --out artifacts/run.json
  npm run contract:compare -- --before artifacts/before.json --after artifacts/run.json
  npm run verify:report -- artifacts/run.json
  ```
- **预期证据：** 命令输出、退出码、JSON / Markdown 报告、历史差异报告。
- **完成定义：** 失败 verdict 必须返回非零退出码；报告计数和 finding 可独立重算。
- **失败回退：** 不把错误吞成退出码 0；简化 CLI 参数但保留核心功能。

### P040-T010｜React 契约矩阵 UI（8h）

- **目标：** 实现 3×3 矩阵、单元格详情、JSON / Header diff、Mutation Lab、报告导入 / 导出。
- **输入：** T009 report schema；UI 设计 §5。
- **输出：** `src/ui/` 或 `apps/web/`、CSS、Playwright 页面测试。
- **禁止修改：** core verdict、fixtures、Adapter 请求映射。
- **验收命令：**
  ```bash
  npm run typecheck
  npm run test:ui
  npm run build
  ```
- **预期证据：** 桌面与窄屏截图、状态图例、失败详情、Mutation Lab 演示。
- **完成定义：** 用户可运行、筛选、查看 diff、导出报告；unsupported / N/A 不显示为 PASS。
- **失败回退：** 删除低价值动画与装饰，保留矩阵、diff、状态和导出。

### P040-T011｜集成、E2E、离线与性能验证（6h）

- **目标：** 在干净工作树执行完整自动化门禁，验证离线、本地端口、确定性与性能。
- **输入：** T001–T010 合并版本。
- **输出：** `07_evidence/runtime_logs/`、`07_evidence/screenshots/`、`07_evidence/metrics/`。
- **禁止修改：** 规格文件、已冻结 golden 预言（问题须开修复任务）。
- **验收命令：**
  ```bash
  npm run lint
  npm run typecheck
  npm run test
  npm run test:contract
  npm run test:e2e
  npm run verify:offline
  npm run verify:determinism -- --runs 100
  npm run build
  ```
- **预期证据：** 原始 stdout/stderr、退出码、运行环境、外网连接审计、测试计数、P95 / 最大耗时、截图。
- **完成定义：** 30/30 clean、18/18 mutations、FPR ≤1/30、hash 100/100、外网 0、完整 suite ≤120 秒。
- **失败回退：** 按失败类型创建单独修复卡；不通过时不得进入冻结。

### P040-T012｜独立只读代码审查（4h）

- **目标：** 由不同模型 / 独立新会话审查核心代码、Adapter、Oracle、fixtures、网络边界和依赖。
- **输入：** 固定 review commit、`REVIEW_INDEX.md`、`REVIEW_PACK_01.md`、`REVIEW_PACK_02.md`。
- **输出：** `06_reviews/independent-review/REVIEW_REPORT.md`、finding 列表。
- **禁止修改：** 所有源码与 fixtures；审查者只读。
- **验收命令：**
  ```bash
  npm run verify:release
  ```
  并按 Review Index 逐文件核对。
- **预期证据：** 文件覆盖表、P0/P1/P2/P3 finding、复现步骤、命令和日志。
- **完成定义：** 0 未关闭 P0 / P1；关键 Adapter 与 Oracle 文件 100% 覆盖。
- **失败回退：** 发现 P0/P1 进入 T013；P2/P3 登记，不无限扩张边角防御。

### P040-T013｜修复与独立复审（4h）

- **目标：** 只修复 T012 确认的 P0/P1 和影响核心指标的缺陷。
- **输入：** 独立 Review Report、原始复现证据、冻结 base commit。
- **输出：** 修复 diff、新回归测试、修复 handoff、复审结果。
- **禁止修改：** 无关模块、规格核心边界、已通过的其他 Adapter。
- **验收命令：**
  ```bash
  npm run lint
  npm run typecheck
  npm run test
  npm run test:contract
  npm run test:e2e
  npm run verify:offline
  npm run verify:release
  ```
- **预期证据：** 每个 finding 的复现前后日志、commit、测试、SHA-256。
- **完成定义：** 所有 P0/P1 CLOSED；回归测试证明旧问题不能复现。
- **失败回退：** 若 4h 内无法关闭核心阻断，标记 `NOT_READY`，不冻结、不发布。

### P040-T014｜冻结、发布包与交付清单（6h）

- **目标：** 冻结 commit，生成可独立还原的源码包、清单、哈希、依赖许可证与 Review Pack。
- **输入：** T011 PASS、T012 / T013 结论、干净 Git 工作树。
- **输出：** `08_release/source-release.zip`、`RELEASE_MANIFEST.json`、`SHA256SUMS`、SBOM、依赖许可证、`REVIEW_INDEX.md`、Review Packs、截图 / 日志索引。
- **禁止修改：** 冻结后的源码和 fixtures；如需修改必须创建新修复 commit 并重做清单。
- **验收命令：**
  ```bash
  npm ci
  npm run verify:release
  npm run test
  npm run test:contract
  npm run test:e2e
  sha256sum -c SHA256SUMS
  ```
- **预期证据：** commit、ZIP 字节数、SHA-256、文件数、manifest、SBOM、测试日志、UI 截图。
- **完成定义：** 源码包可独立还原；清单覆盖文件集合与 ZIP 一致；所有哈希通过；没有密钥或真实数据。
- **失败回退：** 清单 / 哈希不一致则重新打包；不得沿用旧 manifest 或旧 SHA。

## 6. 任务交接格式与文件所有权

每张任务 handoff 必须包含：

```text
03_tasks/handoffs/P040-Txxx/
├── TASK.md
├── BASE_COMMIT.txt
├── changed_files.txt
├── diff.patch
├── commands.txt
├── stdout.log
├── stderr.log
├── exit_codes.txt
├── SHA256SUMS
├── decisions.md
└── RESULT.md
```

`RESULT.md` 固定字段：`TASK_ID`、`STATUS`、`BASE_COMMIT`、`RESULT_COMMIT`、`CHANGED_FILES`、`COMMANDS`、`EXIT_CODES`、`TEST_COUNTS`、`EVIDENCE_PATHS`、`SHA256`、`KNOWN_LIMITATIONS`、`NEXT_TASK_READY`。

同一文件同一时间只能有一个任务拥有写权限。公共类型 / fixture schema 在 T003 冻结后，修改必须通过 ADR，并要求所有 Adapter 重新跑回归。

## 7. Muse 派工与模型工种

Muse 根据自己已经测试可用的免费模型平台与既有能力矩阵分配，不在本计划中虚构模型名称、额度或账号。

| 工种 | 负责任务 | 要求 |
|---|---|---|
| TS 核心工程 | T001、T003、T007、T008、T009 | TypeScript 契约、确定性 diff、CLI |
| OpenAI Adapter | T004 | 熟悉官方 JS SDK 与本地 fetch / base URL |
| Vercel Adapter | T005 | 熟悉 AI SDK Provider / Anthropic structured output |
| Python / LiteLLM | T006 | 熟悉 Python SDK、loopback transport、JSONL subprocess |
| UI | T010 | React、矩阵 / diff / 响应式 UI |
| 独立 Oracle 审查 | T008 的只读复核 | 不使用实现者的同一聊天记忆 |
| 独立代码审查 | T012 | 与构建者不同模型 / 独立新会话 |
| 集成发布 | T011、T013、T014 | 可复现门禁、证据、哈希与打包 |

Muse 不直接写业务代码、测试脚本或修复；Muse 运行门禁命令、检查日志、管理文件所有权和决定是否合并。

## 8. 测试策略与验收矩阵

| 测试层 | 内容 | 门槛 |
|---|---|---|
| Unit | canonicalization、JSON path diff、Header policy、verdict、error taxonomy | 全部通过 |
| Adapter Contract | 三个真实 SDK 路径、合成请求 / 响应 | 3/3 |
| Clean Fixture | 30 组 | 30/30 |
| Mutation | 18 个已知变异 | 18/18 检出 |
| False Positive | clean 30 组 | ≤1/30 |
| Determinism | 固定 captures 重跑 100 次 | SHA 100/100 一致 |
| E2E | 页面运行、矩阵、diff、Mutation Lab、导出 | 关键路径全部通过 |
| Offline | 运行期仅 loopback | 外网请求 0 |
| Privacy | 假 Key、日志与报告扫描 | 敏感凭据 0 |
| Performance | 30 fixtures 完整 suite | ≤120 秒 |

测试不要求模型真实生成输出。所有响应是固定合成 Provider envelope，不能将测试结果写成“模型遵循 Schema”。

## 9. 第一周动手步骤（40 小时）

### Day 1 — T001：环境与骨架（3h）

1. 记录 OS、CPU、RAM、Node、npm、Python、pip / uv、Git、浏览器、磁盘空间。
2. 创建 Git 仓库和目录树；确认工作目录绝对路径。
3. 建立 Node / TypeScript 工程骨架与 Python runner 目录。
4. 锁定依赖版本、生成许可证初检。
5. 产出 `ENVIRONMENT.md`、`package-lock.json`、Python lock 文件和初始 commit。

### Day 2 — T002：S0 三 Adapter loopback 验证（7h）

1. 建立仅监听 `127.0.0.1` 的 Mock Provider。
2. 用 OpenAI JS SDK 的公开 `baseURL` / `fetch` 配置发送一个最小请求。
3. 用 Vercel AI SDK 的公开 Provider transport 发送一个最小请求。
4. 用 LiteLLM `api_base` 发送一个最小请求。
5. 三个端点分别返回固定合成响应；记录 SDK 解析结果。
6. 运行网络审计，证明成功外网请求为 0。
7. 独立复核 S0 日志；全部通过才解锁 T003。

**S0 STOP 条件：** 任一 Adapter 不能经公开 API 捕获、需要真实模型 / Key / 外网、或只能使用私有 monkeypatch，立即停止项目后续任务。

### Day 3 — T003：契约与 fixtures（5h）

1. 冻结 canonical intent / capability types。
2. 冻结 fixture schema 与 report schema。
3. 写 30 clean fixtures，显式声明 unsupported / N/A。
4. 逐 fixture 记录来源、预言、响应 fixture 和预期 verdict。
5. 对 fixture 运行 schema validator，提交 30/30 证据。

### Day 4 — T004：OpenAI JS Adapter（6h）

1. 通过实际 SDK 入口运行 `json_schema`。
2. 运行 `json_object`。
3. 注入合成成功响应和 Provider Error。
4. 捕获请求、比较 golden、提交 Adapter 测试。

### Day 5 — T005：Vercel Anthropic Adapter（7h）

1. 运行 native `outputFormat`。
2. 检查 structured-output beta Header。
3. 运行 `jsonTool` fallback。
4. 验证 `jsonTool` 不误带 native structured-output Header。
5. 返回 tool-use / incomplete / error 合成响应并核对归一化。

### Day 6 — T006：LiteLLM Z.AI Adapter（7h）

1. 启动隔离 Python runner。
2. 通过 LiteLLM `completion()` 和 loopback `api_base` 触发真实 Provider Adapter。
3. 测 `response_format` 是否被转发、明确拒绝或静默丢弃。
4. 测 `json_tool` 的 `tools` / `tool_choice` 路径。
5. 验证错误不被吞掉，JSONL handoff 结构稳定。

### Day 7 — T007：响应归一化与错误分类（5h）

1. 统一结构化文本、JSON object、tool arguments、refusal、incomplete、Provider Error。
2. 增加错误码与响应类别断言。
3. 对 30 fixtures 执行端到端的 core adapter + normalizer 检查。
4. 形成第一周 `WEEK1_GATE_REPORT.md`。

**第一周完成定义：** T001–T007 全部通过；三条真实 SDK / Adapter 路径已捕获；30 fixtures 已冻结；响应类别已统一。此时尚无完整 Oracle、Mutation Lab、CLI 或 UI，不得宣称 MVP 完成。

## 10. 第二周动手步骤（40 小时）

- **Day 8 / T008（7h）：** 实现 Oracle、Header policy、18 mutations、100 次确定性重跑。
- **Day 9 / T009（5h）：** CLI run / mutations / compare / verify-report，JSON / Markdown 输出。
- **Day 10 / T010（8h）：** React 3×3 矩阵、详情 diff、Mutation Lab、报告导入导出。
- **Day 11 / T011（6h）：** 单测、契约测试、E2E、离线、性能、隐私扫描与截图。
- **Day 12 / T012（4h）：** 独立只读代码审查，产出 REVIEW_REPORT。
- **Day 13 / T013（4h）：** 关闭核心 P0/P1，修复后重跑所有相关门禁。
- **Day 14 / T014（6h）：** 冻结 commit、源码包、manifest、SBOM、SHA256SUMS、Review Packs 和 Drive 归档。

## 11. 风险分级与停止规则

| 级别 | 示例 | 处置 |
|---|---|---|
| P0 | 真实网络请求 / 真实 Key 泄漏；Adapter 只能通过私有补丁才能测；S0 不成立 | 立即 STOP / 不继续施工 |
| P1 | 静默丢参数却判 PASS；Header 策略错误未检出；误报超过门槛；响应错误被归一化为成功 | 必须修复后再冻结 |
| P2 | 低频 SDK edge case、非关键 UI 展示问题、非目标 Provider | 记录为限制，不扩张成无限防御 |
| P3 | 文案、间距、微动画、可延期文档美化 | 不阻断核心 MVP |

## 12. 交付结构与发布清单

冻结前必须齐备：

- [ ] `PROJECT_BOOK.md` 与 `PROJECT_BOOK.docx`
- [ ] `IMPLEMENTATION_PLAN.md` 与 `IMPLEMENTATION_PLAN.docx`
- [ ] 完整 TypeScript / Python 源码和依赖锁
- [ ] 30 clean fixtures、18 mutations、独立 Oracle
- [ ] CLI / Web UI / JSON / Markdown report / compare
- [ ] 自动化测试原始日志、退出码、测试计数
- [ ] S0 loopback 捕获与外网 0 证据
- [ ] 100 次 determinism hash 证据
- [ ] UI 截图 / 演示
- [ ] `LICENSE`、`THIRD_PARTY_NOTICES.md`、SBOM
- [ ] `REVIEW_INDEX.md`、`REVIEW_PACK_01.md`、`REVIEW_PACK_02.md`
- [ ] `RELEASE_MANIFEST.json`、`SHA256SUMS`、`source-release.zip`
- [ ] README、用户指南、复现指南、已知限制

### 12.1 REVIEW_PACK 建议分组

- `REVIEW_PACK_01.md`：核心 types、fixture schema、Oracle、diff、mutations、report schema。
- `REVIEW_PACK_02.md`：三个 Adapter、Python runner、Mock Provider、CLI、UI、测试、依赖与许可证。
- `REVIEW_INDEX.md` 必须逐文件列出路径、SHA-256、所属任务、审查状态；不能只列文件夹。

### 12.2 冻结身份核验

Muse 在发起 ChatGPT 终审前提供：

- Git commit / tag；
- `source-release.zip` 字节数、文件数、SHA-256；
- `RELEASE_MANIFEST.json` SHA-256；
- 源码清单与 ZIP 路径集合比对；
- 每个源文件的 SHA-256；
- lock 文件与 SBOM；
- 所有测试原始日志和真实退出码；
- 截图与演示文件；
- REVIEW_INDEX 覆盖率。

所有文件放入 `agent project auto/P040-providercontract/`，并把四份规格文件链接及项目文件夹链接加入 ChatGPT「量产项目」来源（以当前权限与界面实际支持为准）。来源未成功关联时如实记录，不得假称已添加。

## 13. 完成定义

`READY_FOR_S0` → `S0 PASS` → `CORE PASS` → `INTEGRATION PASS` → `INDEPENDENT REVIEW PASS` → `RELEASE FROZEN` → ChatGPT 独立终审。

只有独立终审在本立项对话明确给出 `FINAL_VERDICT: PASS`，才允许将项目状态改为 `ACCEPTED`。开发者自评、Muse 自评、测试日志或四份规格文件齐备都不能替代最终验收。

---

**计划结论：** `READY_FOR_S0`。T001 / T002 是唯一允许立即派发的阶段；S0 不通过则停止，不进入后续施工。
