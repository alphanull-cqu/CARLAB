import { writeFileSync } from 'node:fs'
import { tasks } from '../src/track'
import {
  instructions,
  criteria,
  variants,
  reflection,
  access,
  api,
  library,
  skeleton,
  hardware,
} from '../src/programs'

const target = '教学资料/'
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const id = (i: number) => String(i + 1).padStart(2, '0')
const sections: [string, string][] = [
  [
    '开始一次实训',
    `解压完整学生包，双击「启动游戏.cmd」，等浏览器打开嘉陵折岸。首次启动要编译场景并加载本地 Python。按 M 选「试跑」可独立练习，按 E 接取附近的正式委托，按 P 进入工作台。正式委托依次开放。试跑沿用同任务草稿，独立计分，不改变委托进度。按键快捷驾驶仅限自由驾驶。
进入任务后先阅读目标、输入和通过条件。首次编辑器为空，可插入下面的空循环。自行导入需要的库、定义变量与函数、打开传感器、编写主程序。若没有发出驱动指令，静止的车会保持不动。
编辑区支持四空格缩进、折叠、搜索与替换、撤销、Ctrl + Space 补全和 Ctrl + Enter 运行。Ctrl + S 保存到此浏览器，另存 .py 可带走文件。打开本地 .py 后可用 Ctrl + Z 撤销替换。每次重跑都从起点建立新的解释器上下文。先停止再修改程序。`,
  ],
  [
    '读懂一个控制周期',
    `每个 step 交付一次输入。第一帧编号为 0，时间为 0 s。主循环计算结束后，下一次 step 提交本轮最终指令，车辆以 120 Hz 更新六个物理步，再返回下一帧。每轮仿真时间前进 0.05 s。渲染延迟会使实际耗时变长。自然结束时最后一个周期可能提前终止，step 返回 False。只写一次 drive 然后直接结束进程不会继续行车。
本轮未写入等效零速零舵，行进中的车辆按动力学减速。car.stop() 请求主动制动。工具栏「停止」立即撤销指令并锁止，保留末帧作为历史数据。「复位」回起点并清除本轮记录。运行中程序异常、结束或单次计算超过 3.5 秒也会停车。异常在终端指向 main.py 行号，长时间循环会被强制终止。
正向速度单位 m/s，倒车为负。前轮右转为正，左转为负，单位 rad。车身坐标以起步朝向为准，右向为正。车速和舵角都有变化速率，输入区显示周期开始值，监视区的实际值为该周期结束后的响应。`,
  ],
  [
    '在车不动时采样',
    `任务准备时可以切换前后原图、查看原始数据。只开放当前任务允许的信号。预览不替程序打开设备。运行后相机按程序请求采样，如需观察静态图像，可在不发车的程序里打开相机。雷达与超声波直接读取。车道保持任务只能访问前视相机、仿真时间和自身状态。审查用的地图、车道偏移真值、目标身份和判分过程不进入程序。
对图像操作前判定本帧有无数据。图像为 NumPy 数组，访问顺序是行、列、通道。独立的数组操作可写为 image[10:30, 20:40]、image.copy()、image.shape。使用 OpenCV 绘图时颜色按 BGR 排列。手册中的单句各自独立，示例中的 image 指你已准备好的数组。
点击左上仿真场景即可采集按键。键盘栏分别显示按下的键、程序读取的键和执行状态。编辑器聚焦、离开场景或窗口失焦都会清空按键。切回后须松开再按一次。浏览器或操作系统保留的组合键可能不会送达。`,
  ],
  [
    '暂停、定位与复盘',
    `暂停或 Esc 会在一个控制周期结束时停住。单步推进一个周期，场景聚焦且已暂停时可以按 F10。此时按住自选按键再按 F10 可调试按键逻辑。Esc 和该情境下的 F10 为调试键。继续时点击场景重新采集按键。
默认启用执行跟踪。点击代码左侧行号设置一个断点，命中该行的周期结束时暂停，再次点击取消。修改代码会清除断点。帧记录按第一次经过的次序列出最多 512 个不同的执行行，并展示控制调用栈、周期末调用 step 的局部变量摘要、读数、日志和响应。最多显示 12 个普通标量或数组的形状与类型。可关闭执行跟踪减少大量 Python 循环的开销，仍可使用定位代码查看发出指令的行。
时间轴可拖动，或输入 #40、40、2.00s 后回车。冻结只锁定数据面板，场景和程序可以继续运行，回到实时即可解除。曲线显示所选帧及此前最多 199 个采样点。图像缓存上限为 80 MiB 或 900 帧，较早帧保留数值和调用信息。导出帧会将当前选中的读数、指令、响应、原始 RGBA 和程序输出数组写入 JSON。请在运行下一次之前保存需要的帧。
在出现问题的帧先查输入，再查看读取记录、执行行、变量和最终下发值，随后比较车轮实际角度与速度。自行用 print、plot 和 show_image 表达判断依据。调试图像和数值只来自你的程序。`,
  ],
  [
    '验收与提交',
    `每次自然完成或触发任务失败会写入本机实训报告，包含该次程序、版本指纹、成绩、轨迹、每个周期的输入与输出，以及约每秒一次的图像关键帧。查看报告时，图像只在对应帧显示。停止、异常或复位不会计为通过，需自行保留调试证据。
车道保持在报告页可对本机同一份草稿连续进行左右两次试跑，复测对正式进度无影响。正式委托 02 要同一份源码分别从左右偏移起点通过，03 要同一份源码通过两种布局。已成功的一个工况可从结果页切换到待测工况。01 从进入任务起倒计时 20 分钟，编写代码、暂停、停止、重跑和复位都计时。成功后停止计时。到时仍未完成，车辆爆炸并显示 GAME OVER。点击「重新挑战」可保留草稿并开始新一轮。离开任务结束本轮。09 的仿真上限为 240 s，其余任务为 100 s。
进入地图中的「教学与作业」，填写班级和编号。导入教师分发的作业单后独立完成指定工况。导出报告 JSON、自己的 .py 和一次关键决策的解释。若已与教师配对，可在报告页选择提交。报告包含程序和调试数据，提交前检查内容。只有自己编写或已审阅的代码才应运行。`,
  ],
]
const tasksText = tasks
  .map(
    (n, i) => `## ${id(i)}　${n}

${instructions[i]}

- **可用输入**　${access(i)}
- **工况**　${variants[i].join(' / ')}
- **验收条件**　${criteria[i]}
- **复盘问题**　${reflection[i]}
`,
  )
  .join('\n')
writeFileSync(
  target + '01-学生任务单.md',
  '# CARLAB 2.0 · 实训任务单\n\n每项任务提交自己的完整程序、运行报告和一次关键决策的证据。记录你读到的数据、做出判断的语句、发出的指令和车辆实际响应。代码行数不计分。\n\n' +
    tasksText,
)
const cards = sections
  .map(
    ([title, body], i) =>
      `<section id="s${i}"><h2>${title}</h2>${body
        .split('\n')
        .map((x, j) => '<p>' + escape(x) + '</p>' + (i === 0 && j === 1 ? '<pre>' + skeleton + '</pre>' : ''))
        .join('')}</section>`,
  )
  .join('')
const reference = api
  .map(
    ([group, sig, info, example, d]) =>
      `<article><small>${group}${d ? '　/　需要' + hardware[d] + '权限' : ''}</small><h3>${escape(sig)}</h3><p>${escape(info)}</p><pre>${escape(example)}</pre></article>`,
  )
  .join('')
writeFileSync(
  target + '学生手册.html',
  `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CARLAB 2.0 · Python 学生手册</title><style>
*{box-sizing:border-box}body{margin:0;font:16px/1.9 "Microsoft YaHei UI",sans-serif;color:#183245;background:#eef3f5}
header{background:#0b1d2a;color:white;padding:55px 24px 44px;border-top:5px solid #ff7329}header b{font:italic 900 24px Arial;color:#61e8ca;letter-spacing:1px}
main,header div{max-width:910px;margin:auto}main{padding:26px 16px 90px}h1{line-height:1.25;margin:14px 0 20px;font-size:35px}
section{margin:20px 0;padding:28px 38px;background:white;border-radius:9px}h2,h3{line-height:1.5;margin:0 0 12px}h2{border-left:4px solid #ff7329;padding-left:14px}
article{border-top:1px solid #dae5e8;padding:20px 0 8px;margin-top:12px;break-inside:avoid}small{color:#117169;font-weight:700}p{margin:10px 0}
pre,h3{font:600 16px/1.6 Consolas,"Microsoft YaHei UI",monospace;white-space:pre-wrap;overflow-wrap:anywhere}pre{padding:14px 22px;background:#0e2433;color:#a6f7e2;border-radius:6px}a{color:#12605e;margin-right:16px;text-decoration:none}a:hover{text-decoration:underline}
@media(max-width:650px){section{padding:18px}}@media print{header,main,section{padding:0;color:black}nav{display:none}pre{background:#eee;color:black}section{break-before:auto}h2{break-after:avoid}}
</style><header><div><b>/// CARLAB</b><h1>Python 编程实训 · 学生手册</h1>嘉陵折岸　 /　 2.0　 /　 智能汽车开发与测试</div></header>
<main><nav>${sections.map(([title], i) => '<a href="#s' + i + '">' + title + '</a>').join('')}<a href="#api">接口查阅</a><a href="#tasks">任务单</a></nav>
${cards}<section id="api"><h2>接口与运行环境</h2><p>${library}</p><p>设备清单见每项任务。未开放的输入会触发 PermissionError。代码片段仅演示单项接口，需自行导入和定义相关对象。</p>${reference}</section>
<section id="tasks"><h2>实训任务单</h2>${tasks.map((t, i) => `<article><h3>${id(i)}　${t}</h3><p>${instructions[i]}</p><p>可用输入　${access(i)}</p><p>工况　${variants[i].join(' / ')}</p><p>通过条件　${escape(criteria[i])}</p><p>复盘　${reflection[i]}</p></article>`).join('')}</section></main></html>`,
)
