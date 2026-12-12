# CARLAB · 嘉陵折岸

**学生写 Python，代码控制车。** CARLAB 是一套在浏览器里运行的三维智能汽车实训平台，面向 Python 编程、智能汽车开发与测试、ROS 基础课程。

[▶ 在线播放《山城巡检》· 01:04](https://alphanull-cqu.github.io/CARLAB/)　·　[下载 1080p 视频](https://github.com/alphanull-cqu/CARLAB/releases/download/v2.0.0/CARLAB-1080p.mp4)　·　[Windows 学生离线包](https://github.com/alphanull-cqu/CARLAB/releases/download/v2.0.0/CARLAB-Windows.zip)　·　[学生任务单](教学资料/01-学生任务单.md)　·　[教师讲义与评分](教学资料/02-教师讲义与评分.md)

<a href="https://alphanull-cqu.github.io/CARLAB/">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/poster.jpg">
    <img width="100%" src="docs/preview.webp" alt="点击播放完整项目短片《山城巡检》，预览车库试车、沿线巡检、施工绕行与过桥跟车">
  </picture>
</a>

*点击画面观看完整短片，也可以直接打开[仓库内的 MP4](docs/CARLAB-demo.mp4)。片中工作台为早期设计，当前工作台见下方实机截图。*

## 我们做了什么

我们用 Three.js 在浏览器中生成山城道路、桥梁、停车场和车辆，模拟车辆动力学、碰撞、前后摄像头、超声波、雷达和里程计。学生写的 Python 通过 Pyodide 在本机运行，每 0.05 秒可读取一次传感器数据并发送控制指令，物理仿真以 120 Hz 更新。

从键盘驾驶到自编场地，9 项任务都从一个空循环开始。按哪个键前进、松键后怎样停车、怎样从摄像头画面中找到车道线，都由学生编程实现。工作台提供 NumPy、OpenCV、接口手册、图像显示、变量监视、断点、单步和运行报告。教师可以下发任务、切换测试工况并导出成绩。

![CARLAB 2.0 车道保持实训。左侧是三维场景、前视图像和学生程序输出的灰度图，右侧是 Python 编辑器和终端。](docs/workbench.jpg)

## 为什么用它上课

车在弯道上跑偏了，问题出在图像、判断还是转向指令？学生可以冻结出错的一帧，把摄像头原图、自己算出的偏差、发出的指令和实际舵角放在一起看。改完代码再换一个起点复测，教师也能据此判断学生怎样发现和解决了问题。

一间普通机房就能让每位学生独立调试，减少等车和布置场地的时间。上实车前，全班可以先在相同工况下比较程序表现。

| 课程 | 可以怎样开展实验 |
| --- | --- |
| Python 编程 | 从键盘驾驶开始，用循环读取按键，用条件与函数处理转向、松键停车和相反按键同时按下的情况。 |
| 智能汽车开发与测试 | 用 NumPy 和 OpenCV 处理前视图像，完成车道保持。换一个起点复测，再尝试施工绕行、泊车、跟车和紧急制动。 |
| ROS 基础 | 先把一次跟车实验拆成雷达采样、车距判断和车辆控制，标出数据类型、时间戳和更新频率。再到 ROS 环境中把这些职责分给节点，用话题发布和订阅消息。 |

CARLAB 独立运行，适合在学习 ROS 节点与话题前做实验。当前版本没有内置 ROS 节点或通信桥。

## 开始使用

**课堂使用**　下载并完整解压 [Windows 离线包](https://github.com/alphanull-cqu/CARLAB/releases/download/v2.0.0/CARLAB-Windows.zip)，双击 `启动游戏.cmd`，保留服务窗口。使用启用硬件加速的 Chrome 或 Edge，无需另装 Python。按 `M` 选任务，按 `P` 进入工作台，按 `Ctrl + Enter` 运行。第一项键盘驾驶从进入任务起限时 20 分钟，编辑和暂停也计时。

**从源码运行**　安装 Node.js 22.12 或更新的 LTS 版本，在仓库根目录执行

```sh
npm ci
npm run dev
```

打开终端显示的本地地址。`npm test` 检查类型和仿真接口，`npm run build` 构建静态文件，`npm run preview` 在本地预览。自行部署需使用 HTTPS 或 localhost，并保留 [Vite 配置](vite.config.js) 中的 COOP 和 COEP 响应头，以支持 Python 工作线程使用共享内存。

## 许可

本项目原创代码采用 [MIT 许可](LICENSE)。依赖组件沿用[各自的许可证](THIRD_PARTY.txt)，详见[第三方许可](第三方许可/)。演示视频不包含在代码许可范围内。
