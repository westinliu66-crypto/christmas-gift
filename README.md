# Christmas Gift

一份以 Three.js 粒子树、飘雪和个人祝福构成的圣诞网页。项目根据需求独立实现；参考项目无法从当前网络环境读取，因此没有复用其源码或素材。

## 使用

```sh
npm install
npm run dev
npm run build
```

在线访问：https://westinliu66-crypto.github.io/christmas-gift/ 。项目由 GitHub Actions 自动部署。

## 个性化

编辑 `src/config.js` 中的姓名、祝福、主题颜色、音乐、粒子效果和功能设置。访问链接可带 `?to=Alice&from=Bob&message=圣诞快乐`，参数作为文本显示并限制长度。

替换 `public/assets/music/bgm.mp3` 即可更换音乐；当前曲目由用户提供并确认可公开传播。浏览器要求用户交互后才允许播放。愿望只在页面内触发动画，不上传或持久保存。

桌面或手机拖动场景可旋转，双指可缩放，双击可切换聚合/散开。手势面板需用户主动打开并授权摄像头；MediaPipe WASM 和官方 Hand Landmarker 模型随站点本地提供，视频推理在本机浏览器处理。MediaPipe Tasks Vision 和模型依 Apache-2.0 发布，附许可证于 `public/assets/mediapipe/LICENSE.txt`。

项目使用 Vite、Three.js 和 MediaPipe Tasks Vision。GitHub Actions workflow 在推送至 `main` 后自动构建部署。音乐使用用户提供并授权公开传播的文件。摄像头、真机兼容性与性能尚未完成全面实测。


