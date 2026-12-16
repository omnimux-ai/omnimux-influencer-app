## 变更摘要

<!-- 简述本次改动的目标、范围与关联 Issue。 -->

## 本地验证

<!-- 列出实际运行的验证命令及输出摘要（未运行的请写明原因）： -->
- [ ] `bun run typecheck`
- [ ] `bun run lint`
- [ ] `bun test`
- [ ] `gitleaks detect --no-git --source . --config .gitleaks.toml --redact --no-banner`
- [ ] （涉及打包/路由/原生插件时）`bun run export:ios`

## 文档与合规核查

- [ ] 如改动影响路由、脚本、环境变量或契约，已同步更新 `README.md` / `AGENTS.md` / 相关文档
- [ ] 已确认设计方案、模板、预设与文案严格遵循星镜拍女性专属定位（见 `AGENTS.md` 与 `DESIGN.md`）
- [ ] 已确认未包含 `.env`、API 密钥、Token、内部端点、本机绝对路径或大体积非必要素材
