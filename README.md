# 借雨见鲸

90 秒的坐姿 WebXR 短篇，面向 PICO Space Pro。鲸由三维点云构成，雨、水面、金色鱼群和双声道空间音景均实时生成。无需外部模型、音频或云服务。

下载仓库后，打开 [index.html](./index.html) 可以直接预览。首次从 Git 获取项目，请先使用 Node.js 20 或更高版本运行 `npm ci` 和 `npm run build`。单文件 HTML 由构建脚本生成。[预览图](./借雨见鲸-预览.png) 随源码提供。

## 在头显里看

1. 用 USB 数据线连接头显和这台电脑，在头显中允许本机 USB 调试。
2. 双击 [启动PICO.cmd](./启动PICO.cmd)，保持终端窗口打开。脚本仅启动本机服务，对已授权且唯一匹配的 PICO 建立 USB 端口转发，尝试在其浏览器打开作品。未自动打开时，在头显自带浏览器访问 [http://localhost:8765/](http://localhost:8765/)。
3. 坐好，面向前方，点击 **进入 VR**。如浏览器询问沉浸式内容或手部权限，请按个人意愿选择。在浏览器里直接点「平面预览」会保留窗口视图。
4. 轻轻左右转头改变雨向。手部数据可用时，捏合拇指和食指，左右移动来拨雨。使用手柄时可按下扳机指向不同方向。没有手势时仍可通过转头完成体验。
5. 约一分钟时，留意正前方的鲸眼。最后十秒，鱼群会从最后一次手势的位置游出。头显模式会循环播放，使用系统的退出沉浸操作返回封面。

这是浏览器应用。电脑充当本地网页服务器，画面由头显渲染。重新加载需要电脑服务与 USB 转发保持可用。结束后可在启动窗口按 Ctrl+C 并断开 USB。启动程序不会安装 APK，也不会修改头显默认浏览器。

## 在电脑预览

直接用现代桌面浏览器打开 [借雨见鲸.html](./index.html)，点 **开始体验**。无需安装开发依赖。拖动画面拨雨，轻点唤起流光。空格暂停或继续，M 静音，F 全屏。移动鼠标可显示时间轴，片尾可重播。

## 常见问题

- **连接被拒绝**　保持启动窗口打开。检查数据线和头显 USB 授权，确认头显地址为本机回环地址，端口为 8765。断开后可重新运行脚本。
- **只能看平面画面**　请用头显自带浏览器打开上述网址，点「进入 VR」。直接在电脑浏览器打开只用于预览。WebXR 要求安全上下文，局域网的普通 HTTP 地址一般不满足此条件。
- **页面空白或浏览器报 WebGL 错误**　先退出其他占用显存的应用，再重新打开页面。桌面预览需要浏览器启用 WebGL 2。
- **没有手部反馈**　浏览器可能只提供系统点选。先转头拨雨，然后检查浏览器的手部权限和头显的手部追踪状态。

## 再开发

电脑服务使用 Node.js。头显的 USB 转发优先使用 `../.tools/platform-tools/adb.exe`，单独克隆到其他目录时也可以将 Android Platform-Tools 加入 `PATH`。电脑预览和构建无需 ADB。构建依赖 Three.js 0.185.1 和 esbuild 0.28.2。

```powershell
npm ci
npm run build
npm start
```

- `shell.html` 为界面模板，直接打开生成的中文 HTML 文件即可完整运行。
- `main.mjs` 负责时间轴、桌面输入、WebXR 会话、视角校准和手部交互。
- `whale-shape.mjs` 是座头鲸表面采样器，`ocean.mjs` 管理着色器、光影和运动。
- `whale-sound.mjs` 通过 Web Audio 合成海声、雨、鲸歌和泛音。
- `node serve.mjs --pico` 等待头显并转发，不自动打开页面。加 `--open` 后会请求 PICO 浏览器打开一次。
- `node serve.mjs --check` 配合头显访问 `http://localhost:8765/?check` 可在本机终端观察启动阶段。先按需建立 USB 转发。只回传阶段标签，不传动作、图像或录音。普通启动没有回传。
- `ready` 表示浏览器声明支持沉浸式 VR，`immersive` 表示进入会话，`stereo` 表示取得六帧双眼位姿。`hands` 表示读到了指尖位置。视觉效果和佩戴舒适度仍需本人确认。
- `npm test` 会重新构建，使用临时端口验证本地服务，再用 Playwright 和 Chrome 模拟 WebXR 双眼视图。测试会实际绘制画面、检查双眼差异并验证退出后的画布恢复。可通过 `CHROME_PATH` 指定浏览器程序路径，或提前运行 `npx playwright install chromium` 安装测试浏览器。测试不连接头显。

工具说明见 [PICO WebXR 开发资源](https://developer-cn.picoxr.com/document/web/webxr-resources/)、[Android 设备访问本地服务器](https://developer.android.com/develop/ui/views/layout/webapps/access-local-server) 和 [Google Platform-Tools](https://developer.android.com/tools/releases/platform-tools/)。
