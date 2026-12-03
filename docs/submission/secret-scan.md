# 全历史敏感信息扫描报告（M5-T11）

## 1. 扫描概要

- **目标基线**：T10 推送后头提交 `exec/necro-jockey-day3` @ `36b5226`（`36b5226e711042a0c5dc96d8b980870272cfb1c4`）
- **执行时间**：2026-12-03 15:48 CST
- **执行命令**：`npm run scan:history`（即 `node scripts/scan-history.mjs`）
- **退出码**：`0`

## 2. 扫描范围

- **遍历口径**：`git rev-list --all --reverse` + `git diff-tree --stdin --root -r -m --no-renames -z` + `git cat-file --batch`
- **覆盖引用**：全部本地及远端分支历史（`origin/main` 76 个提交、`origin/exec/necro-jockey-day3` 95 个提交、`origin/*` 全部 97 个提交，以及本地各任务分支与归档分支）
- **扫描提交数**：`243 commit(s)`
- **扫描对象数**：`877 object(s)`（去重后的唯一 blob 对象，自动跳过二进制文件）

### 检测规则清单（对应 `scripts/scan-history.mjs`）

| 规则标识 | 检测范围 |
| :--- | :--- |
| `private_key` | `-----BEGIN ... PRIVATE KEY...-----` 私钥头 |
| `github_token` | `github_pat_*`、`ghp_*`、`gho_*` 令牌 |
| `sk_token` | `sk-*`（含 `sk-proj-` / `sk-ant-` / `sk-live-` / `sk-test-` / `sk-svcacct-`）密钥 |
| `aws_key` | `AKIA` / `ASIA` / `ABIA` 等 20 位 AWS 访问密钥 |
| `sensitive_file` | `.env`、`.env.*`、`*.pem`、`*.p12`、`*.pfx`、`*.ppk`、`*.key`、`id_rsa`、`id_dsa`、`id_ecdsa`、`id_ed25519` 敏感文件名 |
| `high_entropy_assignment` | `key=` / `token=` / `secret=` 形式且长度 ≥ 16、Shannon 熵 ≥ 3.5 的高熵赋值（排除路径与 URL） |

## 3. 扫描结果与命中详情

- **原始输出**：

```text
> scan:history
> node scripts/scan-history.mjs

scan-history: scanned 243 commit(s), 877 object(s), 0 finding(s)
```

- **总命中数**：`0`
- **每条命中的处理建议**：无命中项（0 findings），无需清理提交历史，不存在需要撤销或轮换的泄露凭据。

## 4. 公开前结论

- T10 推送头 `36b5226` 及全部历史对象均通过敏感信息扫描，未发现任何真实敏感信息或疑似密钥文件，**不改写 git 历史**。
- 后续按流程完成 T11 推送、用户真机试玩、合入 `main` 后，可由用户按计划将仓库转为公开并启用 GitHub Pages。
