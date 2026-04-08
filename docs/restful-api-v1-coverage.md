# Zentao RESTful API v1.0 Coverage Report

Last verified: 2026-04-08

## Summary

- Source of truth for the API baseline: [禅道 RESTful APIv1.0 开发手册](https://www.zentao.net/book/api/1397.html)
- Counting rule: only first-class CLI commands count as "wrapped". `zentao request` is a generic transport and does not count as a wrapped API.
- Non-API commands such as `logout` and `config show` are excluded from the coverage count.
- Official v1.0 scope in the handbook TOC: 17 modules, 97 endpoints.
- Current wrapped scope in this repository: 16 endpoint scenarios, about 16.5% coverage.
- Module status: 1 module complete, 7 modules partially wrapped, 9 modules not started.
- Current repo health: `pnpm test` and `pnpm exec tsc --noEmit` pass.

## Wrapped APIs

These are the v1.0 endpoints that currently have dedicated CLI commands instead of relying on `zentao request`.

| Module | API | CLI command | Runtime path |
| --- | --- | --- | --- |
| Token | 获取Token | `zentao login` | `POST /tokens` |
| 用户 | 获取我的个人信息 | `zentao whoami [--param fields=task]` | `GET /user` |
| 用户 | 获取用户列表 | `zentao users list` | `GET /users` |
| 用户 | 获取用户信息 | `zentao users get <id>` | `GET /users/:id` |
| 产品 | 获取产品列表 | `zentao products list` | `GET /products` |
| 产品 | 获取产品详情 | `zentao products get <id>` | `GET /products/:id` |
| 需求 | 获取产品需求列表 | `zentao stories list --product <id>` | `GET /products/:product/stories` |
| 需求 | 获取需求详情 | `zentao stories get <id>` | `GET /stories/:id` |
| 项目 | 获取项目列表 | `zentao projects list` | `GET /projects` |
| 项目 | 获取项目详情 | `zentao projects get <id>` | `GET /projects/:id` |
| 执行 | 获取项目的执行列表 | `zentao executions list --project <id>` | `GET /projects/:project/executions` |
| 执行 | 查看执行详情 | `zentao executions get <id>` | `GET /executions/:id` |
| 任务 | 获取执行任务列表 | `zentao tasks list --execution <id>` | `GET /executions/:execution/tasks` |
| 任务 | 获取任务详情 | `zentao tasks get <id>` | `GET /tasks/:id` |
| Bug | 获取产品Bug列表 | `zentao bugs list --product <id>` | `GET /products/:product/bugs` |
| Bug | 获取Bug详情 | `zentao bugs get <id>` | `GET /bugs/:id` |

## Module Progress

| Module | Official APIs | Wrapped | Status |
| --- | ---: | ---: | --- |
| Token | 1 | 1 | Complete |
| 部门 | 2 | 0 | Not started |
| 用户 | 6 | 3 | Partial |
| 项目集 | 5 | 0 | Not started |
| 产品 | 5 | 2 | Partial |
| 产品计划 | 9 | 0 | Not started |
| 发布 | 2 | 0 | Not started |
| 需求 | 9 | 2 | Partial |
| 项目 | 5 | 2 | Partial |
| 版本 | 6 | 0 | Not started |
| 执行 | 5 | 2 | Partial |
| 任务 | 12 | 2 | Partial |
| Bug | 9 | 2 | Partial |
| 用例 | 6 | 0 | Not started |
| 测试单 | 3 | 0 | Not started |
| 反馈 | 7 | 0 | Not started |
| 工单 | 5 | 0 | Not started |

## Full v1.0 Endpoint Inventory

Legend:

- `[x]` wrapped by a dedicated CLI command
- `[ ]` not wrapped; use `zentao request` if needed

### Token (1)

- [x] 获取Token

### 部门 (2)

- [ ] 获取部门列表
- [ ] 获取部门详情

### 用户 (6)

- [x] 获取我的个人信息
- [x] 获取用户列表
- [x] 获取用户信息
- [ ] 修改用户信息
- [ ] 删除用户
- [ ] 创建用户

### 项目集 (5)

- [ ] 获取项目集列表
- [ ] 修改项目集
- [ ] 获取项目集详情
- [ ] 删除项目集
- [ ] 创建项目集

### 产品 (5)

- [x] 获取产品列表
- [ ] 创建产品
- [x] 获取产品详情
- [ ] 编辑产品
- [ ] 删除产品

### 产品计划 (9)

- [ ] 获取产品计划列表
- [ ] 创建计划
- [ ] 获取计划详情
- [ ] 修改计划
- [ ] 删除计划
- [ ] 产品计划关联需求
- [ ] 产品计划取消关联需求
- [ ] 产品计划关联Bug
- [ ] 产品计划取消关联Bug

### 发布 (2)

- [ ] 获取产品发布列表
- [ ] 获取项目发布列表

### 需求 (9)

- [x] 获取产品需求列表
- [ ] 获取项目需求列表
- [ ] 获取执行需求列表
- [ ] 创建需求
- [x] 获取需求详情
- [ ] 变更需求
- [ ] 修改需求其他字段
- [ ] 删除需求
- [ ] 关闭需求

### 项目 (5)

- [x] 获取项目列表
- [ ] 创建项目
- [x] 获取项目详情
- [ ] 修改项目
- [ ] 删除项目

### 版本 (6)

- [ ] 获取项目版本列表
- [ ] 获取执行版本列表
- [ ] 创建版本
- [ ] 获取版本详情
- [ ] 修改版本
- [ ] 删除版本

### 执行 (5)

- [x] 获取项目的执行列表
- [ ] 创建执行
- [x] 查看执行详情
- [ ] 修改执行
- [ ] 删除执行

### 任务 (12)

- [x] 获取执行任务列表
- [ ] 创建任务
- [x] 获取任务详情
- [ ] 修改任务
- [ ] 删除任务
- [ ] 开始任务
- [ ] 暂停任务
- [ ] 继续任务
- [ ] 完成任务
- [ ] 关闭任务
- [ ] 添加任务日志
- [ ] 获取任务日志

### Bug (9)

- [x] 获取产品Bug列表
- [ ] 创建Bug
- [x] 获取Bug详情
- [ ] 修改Bug
- [ ] 删除Bug
- [ ] 确认Bug
- [ ] 关闭Bug
- [ ] 激活Bug
- [ ] 解决Bug

### 用例 (6)

- [ ] 获取产品用例列表
- [ ] 创建用例
- [ ] 获取用例详情
- [ ] 修改用例
- [ ] 删除用例
- [ ] 执行用例

### 测试单 (3)

- [ ] 获取测试单列表
- [ ] 获取项目的测试单
- [ ] 获取测试单详情

### 反馈 (7)

- [ ] 创建反馈
- [ ] 指派反馈
- [ ] 关闭反馈
- [ ] 删除反馈
- [ ] 修改反馈
- [ ] 获取反馈详情
- [ ] 获取反馈列表

### 工单 (5)

- [ ] 获取工单列表
- [ ] 获取工单详情
- [ ] 修改工单
- [ ] 创建工单
- [ ] 删除工单

## Evidence

- Public command surface: `README.md` and `src/runtime.ts`
- Wrapped resource list: `src/constants.ts`
- Runtime path mapping and scope rules: `src/runtime.ts`
- Token acquisition: `src/http.ts`
- Current verification baseline: `pnpm test`, `pnpm exec tsc --noEmit`

## Notes

- `stories` is the CLI resource name for the handbook's "需求" module.
- `zentao whoami --param fields=task` forwards to `GET /user?fields=task`. This behavior is intentionally supported for instances that expose the user's current task even though `fields` is not documented in the official v1.0 handbook.
- `executions list` is only wrapped for the project-scoped list endpoint.
- `tasks list` is only wrapped for the execution-scoped list endpoint.
- `bugs list` is only wrapped for the product-scoped list endpoint.
- All unwrapped v1.0 endpoints can still be called through `zentao request <path>`.
