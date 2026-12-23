# Gemini × Antigravity 可揉搓变形 3D Logo

一个零依赖、纯 WebGL2 实现的交互式 3D Logo 变形小程序，融合了以下两个创意：

- **三档可选材质与物理手感**：
  - **硅胶**（第二版默认）：高密度半透柔雾软硅胶，整块弹性牵引、按压微鼓与干脆 Q 弹回位。
  - **果冻**（第一版经典）：湿润高光透明果冻，强流动性涟漪拉扯、锐利折痕流光与绵软弹性晃动。
  - **黏土**（视频 2 风格）：丝缎哑光雕塑黏土配深灰暗角背景，致密扎实塑形手感。
- **同源空间几何揭秘**：持续揉搓时，平面果冻会逐步隆起伸展为四足穹顶并旋转视角，最终变形为 **Google Antigravity** 的拱形「A」标志；360° 自由旋转即可观察「俯视是 Gemini 四角星，侧视 45° 是 Antigravity 拱形 A」的同一 3D 几何体。

## 交互玩法

| 操作 | 效果 |
| --- | --- |
| **左键 / 单指按住反复揉搓** | 触发软体弹性形变并累积揉搓进度，满 100% 自动变形为 Antigravity |
| **右键拖动 / 双指拖动** | 随时 360° 旋转 3D 视角观察四足穹顶结构 |
| **双击画布 / 按 `Space`** | 在 Gemini 与 Antigravity 形态间弹性切换 |
| **滚轮缩放** | 调整观察距离 |
| **底部控制栏** | 切换「揉搓变形 / 3D 旋转」模式、「硅胶 / 果冻 / 黏土」三档材质与物理手感，以及 `Gemini` / `3D 立体` / `Antigravity` 快捷视角 |

## 本地运行

项目无任何构建工具或第三方依赖：

- **方式一**：直接双击打开 [index.html](index.html) 或单文件打包版 [standalone.html](standalone.html)。
- **方式二**：启动任意静态服务器：
  ```bash
  python -m http.server 8765
  ```
  然后访问 `http://127.0.0.1:8765`。

## GitHub Pages 自动部署

仓库已内置 [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml)。推送到 `main` 分支后，在仓库 **Settings → Pages → Build and deployment → Source** 中选择 **GitHub Actions**，即可自动发布在线可玩页面。

## 项目结构

```text
├── index.html                        # 主入口页面
├── style.css                         # 桌面端与移动端自适应样式
├── standalone.html                   # 单文件离线打包版（内联全部样式与脚本）
├── js/
│   ├── mesh.js                       # 双形态参数化 3D 网格与逐顶点弹簧-拉普拉斯软体物理
│   ├── renderer.js                   # WebGL2 渲染器与果冻/黏土 GLSL 着色器
│   ├── audio.js                      # Web Audio API 实时合成触感揉搓与变形音效
│   └── app.js                        # 手势、多点触控、揉搓进度与视角状态机
└── .github/workflows/
    └── deploy-pages.yml              # GitHub Pages 自动部署工作流
```
