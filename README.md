# EchoPilot 面试练习助手

EchoPilot 是一个面向 **模拟面试、学习复盘和经面试官明确允许的辅助场景** 的跨平台项目。它提供：

- Windows 系统声音或麦克风的实时中英双语字幕；
- 根据字幕或手动输入的问题流式生成回答；
- 一道题添加多张照片，支持手机相机、本地图片、Windows 截屏与 Windows 摄像头；
- 手机与 Windows 电脑在同一 Wi-Fi 下通过 6 位配对码连接；
- OpenAI GPT、Google Gemini、Anthropic Claude、DeepSeek 四类模型适配器；
- API Key 仅保存在 Windows 电脑，不发送到手机；
- 明确的录音、摄像头和屏幕采集状态，以及开始前的同意确认。

> 不要在禁止外部辅助的面试、考试或考核中使用。录制他人声音、画面前，请先取得明确同意并遵守当地法律和平台规则。

## 技术架构

| 部分          | 技术                      | 作用                                       |
| ------------- | ------------------------- | ------------------------------------------ |
| 共享客户端    | React + TypeScript + Vite | 字幕、题目、多图、答案、设置               |
| Android / iOS | Capacitor                 | 原生壳、相机与文件权限                     |
| Windows       | Electron                  | 系统音频回环、桌面截图、摄像头、局域网服务 |
| 本地网关      | Fastify + WebSocket       | 配对、题目存储、模型适配、实时转写         |

## 1. 安装

要求：Node.js 20+。Android 打包需要 Android Studio/JDK；iOS 打包必须在 macOS 上使用 Xcode；Windows 安装包应在 Windows 上构建。

```bash
npm install
cp .env.example .env
```

编辑 `.env`，至少填写一个回答模型的 Key。实时字幕目前使用 OpenAI Realtime transcription，因此字幕功能还需要 `OPENAI_API_KEY`。

## 2. Windows 开发运行

```bash
npm run dev
```

桌面窗口会显示：

- 本机局域网地址，例如 `http://192.168.1.20:8787`；
- 6 位配对码；
- 当前可用的模型与字幕状态。

首次使用“系统声音”或“摄像头”时，Windows/Electron 会显示可见的权限与采集状态。

## 3. Android / iOS

Android Studio 和 Xcode 原生工程已经包含在项目中。同步前端更新：

```bash
npm run mobile:sync
```

打开原生项目：

```bash
npm run mobile:android
npm run mobile:ios
```

手机和电脑连接同一个可信 Wi-Fi，输入 Windows 客户端显示的地址和配对码即可。iOS 原生构建与签名必须在 Mac 上完成。

## 4. 使用流程

1. Windows 启动 EchoPilot，确认录音/屏幕采集获得参与者授权。
2. 手机连接同一 Wi-Fi，输入电脑地址和配对码。
3. 在“实时”页选择系统声音或麦克风，点击“开始字幕”。
4. 最终字幕可自动变成问题，也可手动编辑。
5. 在“图片题”页连续添加多张照片，或远程让电脑截屏/调用摄像头。
6. 选择 GPT、Gemini、Claude 或 DeepSeek，选择中文、英文或双语回答，然后生成答案。

## 模型能力说明

- GPT、Gemini、Claude：适配文字和多图输入，实际可用能力取决于你选择的具体模型。
- DeepSeek：本项目默认按文字模型接入。题目包含图片时会明确提示换用视觉模型，避免静默丢图。
- 模型名都可通过 `.env` 调整，无需修改客户端代码。

## 测试与构建

```bash
npm run typecheck
npm test
npm run build
```

在 Windows 打包：

```bash
npm run package:windows
```

输出位于 `apps/desktop/release/`。

## 平台限制

- Windows：Electron 可请求系统回环音频；部分受 DRM 保护的应用可能不允许采集。
- Android：任意系统音频不能被普通应用静默监听。当前移动端默认使用麦克风；若扩展 `AudioPlaybackCapture`，仍需要 MediaProjection 明示授权，且来源应用可以禁止采集。
- iOS：不能后台监听其他应用的任意系统声音。应用音频/屏幕录制需要 ReplayKit 的显式系统授权；当前移动端默认使用麦克风。
- 局域网版使用 HTTP + 配对令牌，只应在可信私人网络运行。公网使用前应增加 HTTPS、长期设备身份和撤销机制。

更多设计和协议见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) 与 [docs/API.md](docs/API.md)。
