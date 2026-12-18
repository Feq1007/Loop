# WorkPlatform AI v3.0 — M1-C 移动端 Expo App 与远程接入实现包

本增量包可直接覆盖解压至 `D:/WorkPlatform/v3-m0/` 目录中，在 100% 兼容 M0 / M1-A / M1-B 的前提下，交付完整的 **React Native (Expo) 移动端工程 (`apps/mobile/`)** 与 **TS Core 移动端聚合/推送/附件上传/远程鉴权增强**。

## 核心交付清单

1. **TS Core 移动端与远程安全增强 (`apps/server/`)**：
   - **`push_devices` 数据表与双通道推送 (`push-service.ts`)**：支持移动端自动注册 `ExponentPushToken[...]`，审批卡片创建时自动同时推送至 Expo Push API（带 `workplatform://approvals/<id>` 深链）与可选 Bark。
   - **移动端首屏聚合接口 (`GET /api/v1/mobile/home`)**：单次请求返回今日重点任务、待审批 R2/R3 决策卡片、运行中媒体拉片 Job、待确认候选记忆及全部插件 SDUI 卡片。
   - **移动端图文/语音附件上传 (`POST /api/v1/mobile/attachments`)**：支持拍照/截图/语音 base64 直传落盘至 `VAULT_ROOT`，内置 15MB 限制与 `isInsideDir` 路径防穿越，并可选一键自动创建 Idea 任务。
   - **Tailscale / 远程访问安全防线 (`index.ts` + `config.ts`)**：支持 Bearer Token 校验（兼容 SSE `?token=` 参数）与 `Origin` 白名单防护。
2. **Expo React Native TypeScript App (`apps/mobile/`)**：
   - **4 大核心 Tab**：
     - `今日 (index.tsx)`：主机在线延迟探活、待审批横幅、今日重点任务与候选记忆一键确认。
     - `捕获 (capture.tsx)`：支持语音/图片/链接快速捕获（断网自动写入 `expo-sqlite` 离线队列，联网按 `Idempotency-Key` 幂等补传）+ 弹性对话升维 + 一键「转为视频任务 (VID)」。
     - `审批 (approvals.tsx)`：原生渲染 R2/R3 选项决策卡片，支持补充修改意见并触发 Python Worker 从 Checkpointer 原地恢复。
     - `插件 (plugins.tsx)`：内置通用 **SDUI 声明式渲染引擎 (`SduiRenderer.tsx`)**，零硬编码渲染 `video-studio`、`wealth-ledger`、`reading` 等所有 v3 插件卡片。
   - **设置页 (`settings.tsx`)**：可视化配置家里主机 Tailscale 地址（如 `https://home-pc.tailnet-xxxx.ts.net`）与 Auth Token、测试连通性、注册推送令牌并查看/手动重试离线队列。

## 验证与运行步骤

### 1. 服务端静态检查与 M1-C 冒烟测试

```bash
# 1) TS 类型检查
cd apps/server && npx tsc --noEmit && cd ../..

# 2) 重启 TS Core（如需局域网或 Tailscale 访问，可加 SERVER_HOST=0.0.0.0）
SERVER_HOST=0.0.0.0 SERVER_PORT=3891 WORKER_URL=http://127.0.0.1:8001 npm run dev:server

# 3) 运行 M1-C 全链路自动化冒烟测试
TS_CORE_URL=http://127.0.0.1:3891 npm run smoke:m1c
```

### 2. 启动 Expo 移动端 App（真机 Expo Go / 模拟器）

```bash
cd apps/mobile
npm install
npx expo start
```

1. 手机安装 **Expo Go**，确保手机与家里主机处于同一局域网或已连接同一个 **Tailscale** 网络；
2. 扫码打开 App 后，点击右上角 **「设置」**，填入家里主机地址（例如 `http://100.x.y.z:3891` 或 `http://192.168.x.x:3891`）与 Auth Token，点击「保存并测试连接」；
3. 即可在手机上发灵感、上传图片附件、查看插件 SDUI 卡片，并实时接收视频选题审批卡片。
