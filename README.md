# Paperfold Lab / 折纸实验室

[中文](README.md) | [English](README.en.md)

一个基于 React、Three.js 和 TypeScript 的折纸几何仿真实验项目。它聚焦可交互的折纸体验：选纸、画折痕、调角度、单层/整叠折叠、折痕二次调整、教程演示、存档和动作重演。

在线演示：<https://taowenlin.github.io/paperfold-lab/>

GitHub：<https://github.com/TaoweNlin/paperfold-lab>

## 亮点

- Three.js 3D 折纸工作台，支持视角旋转、缩放和归位。
- 面片 + 层组折叠引擎，支持 180 度重叠后的合法纸叠一起折。
- 持久铰链约束图，旧折痕连接的折面会跟随刚体组件旋转。
- 单层 / 整叠模式切换，避免单层误折到下面的重叠层。
- 折痕选择与二次调整，可以直接选中已有折痕重新调角度。
- 节点模式吸附角点、边、折痕和交点，方便从关键点拖出新折痕。
- 普通纸和特殊纸材质页签，包含霓虹、镭射、珠光、银箔等纸感材质。
- 内置教程：纸飞机入门、狐狸脸、小信封。
- 本地存档，保存当前纸张、几何状态、历史和教程进度。
- 动作重演，按折叠历史播放折纸过程动画。

## 快速开始

```powershell
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

打开：

```text
http://127.0.0.1:5173
```

也可以双击：

```text
start_origami_playground.bat
```

## 常用脚本

```powershell
npm run lint
npm run build
npm run preview -- --host 127.0.0.1
```

GitHub Pages 子路径构建：

```powershell
npm run build -- --base=/paperfold-lab/
```

## 操作提示

- `C`：折痕工具。
- `F`：折叠工具。
- `V`：视角工具。
- `M`：拖动整张折纸。
- `S`：选择纸面或折痕。
- `N`：切换节点吸附 / 自由折痕。
- `Esc`：取消当前草稿或选择。

## 当前边界

- 这是几何约束仿真，不是有限元、弹性、材料应力或动力学模拟。
- 目前只支持直线折痕，不支持曲线折、湿折和连续弯曲。
- 自交检测会尽量阻止明显穿插，但不做完整纸张厚度碰撞求解。
- 存档使用浏览器 `localStorage`，不是云同步。

## 技术栈

- React
- TypeScript
- Vite
- Three.js
- lucide-react

## License

MIT
