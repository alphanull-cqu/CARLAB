export const skeleton = `from carlab import Car

car = Car()
while car.step():
    pass
`
export const instructions = [
  '完成场内交接。自选按键控制前进、倒车、转向和停车，处理相反按键同时按下的情况。',
  '仅凭前视图像和车身状态驶过校园 S 弯。选取一次修正方向的时刻，用中间图和指令解释判断。',
  '观察两处施工围挡，判断各自可通行的一侧，在绕行后回到原车道。',
  '识别右侧 P04 空位，自己决定何时切换行驶方向和倒车阶段，将车完整停入车位。',
  '在变速弯道上选择跟随目标，控制车距与行驶方向，跟随前车通过赤梁桥。',
  '通过雷达判断前方目标的接近趋势，自主选择制动时机，在车尾前停稳。',
  '设计手刹与转向控制，让车辆进入侧滑，再恢复稳定直行。',
  '通过跳台并在绿色区域着地，控制车辆在场地尽头前停住。',
  '自行设计控制程序，按顺序通过青色检查点，避开围挡。',
  '三圈连续计时。任选一圈由右侧 PIT 进站，青框停稳 2 秒再出站。第二圈跟车，末圈应急停车。',
  '驾驶巡山 01。读限速牌，过测速线后保持限速 38 m。自由选 A / B，汇合后按箭头绕过围挡。',
]
export const criteria = [
  '前进越白线 → 倒过黄线 → 右转入青框 → 松开所有键，零速指令停稳 0.65 s。',
  '至少 36 帧前视采样，偏离不超过 3.66 m 并通过计时门。正式委托需同版程序从左右两侧通过。',
  '实际读取相机或超声，两套布局均无碰撞，出口偏离 ≤ 1.1 m。正式委托须同版通过。',
  '实际读取右探头并倒车，车身完全入库，朝向误差 < 10°，静止 2 s。',
  '使用雷达，8–17 m 车距占比 > 73%，终点车距在 8 与 16 m 之间，全程 3.5–40 m。',
  '使用雷达，25 m 内车速曾超过 6 m/s，主动制动，余距 1–5 m，停稳 0.83 s。',
  '车速 > 6 m/s 且侧滑角绝对值 > 0.235 rad 累计超过 0.24 s，再以 > 3 m/s、侧滑角 < 0.046 rad 保持 0.73 s。',
  '腾空 > 0.28 s，在绿区触地且未越过场地终线时刹停。',
  '依次进入所有检查点的 2.5 m 半径内，无碰撞、无越界。',
  '使用前视与雷达，按序过门，无碰撞。进站沿车道停稳，从出口回主路。跟车净距 5–27 m 至少一半时间。主动刹停留 1–8 m。',
  '依次过门。超速、导向错误、碰撞、越界每次 +5 s。滨江弯稳定漂移可获 100 分和短时加速。',
]
export const variants = [
  ['日间', '夕照'],
  ['居中起步', '右偏 1.18 m', '左偏 1.18 m'],
  ['布局 A', '镜像布局 B'],
  ['日间', '夕照'],
  ['轻微变速', '明显变速'],
  ['远端目标', '近端目标'],
  ['日间', '夕照'],
  ['日间', '夕照'],
  ['日间', '夕照'],
  ['三圈 · 统一赛况'],
  ['挑战老师'],
]
export function isAssignment(stage: number, variant: number) {
  return (
    Number.isInteger(stage) &&
    stage >= 0 &&
    stage < 6 &&
    Number.isInteger(variant) &&
    variant >= 0 &&
    variant < variants[stage].length
  )
}
export const hardware: Record<string, string> = {
  keys: '键盘',
  front: '前视',
  rear: '后视',
  ultra: '超声波',
  radar: '雷达',
  odom: '里程计',
  dynamics: '动力学',
}
export const devices = [
  ['keys'],
  ['front', 'dynamics'],
  ['front', 'ultra', 'odom', 'dynamics'],
  ['front', 'rear', 'ultra', 'odom', 'dynamics'],
  ['radar', 'front', 'dynamics'],
  ['radar', 'dynamics'],
  ['keys', 'odom', 'dynamics', 'front'],
  ['keys', 'odom', 'dynamics', 'front'],
  Object.keys(hardware),
  Object.keys(hardware).filter((device) => device !== 'keys'),
  ['front', 'rear', 'ultra', 'radar', 'odom', 'dynamics'],
]
export const access = (stage: number) =>
  '时间、实测车速与舵角、' + devices[stage].map((d) => hardware[d]).join('、')
export const reflection = [
  '为什么这样分配按键？相反方向按键同时按下时会怎样？松开后多久停住？',
  '选择一次偏离，标记原图证据、处理后的图像、判断语句与转向响应。换一个起点复测。',
  '比较两套布局的关键量测。通行侧决定发生在哪一帧？如何确认已越过围挡？',
  '标记空位起止帧和换向帧，解释无回波、有效近距离与停车条件的区别。',
  '展示一次目标选择过程，比较目标变化前后的距离、相对速度和实际车速。',
  '在同一时间线上标出风险出现、发出制动指令和完全停稳的时间。',
  '比较进入与退出侧滑的车速、侧滑角和偏航角速度，解释手刹作用。',
  '用接地信号和高度标记起跳与落地，解释着地后的控制。',
  '交换场地再复测，解释最容易发生碰撞的位置和改善依据。',
  '对照每圈进站耗时、跟车距离和实际制动余距。',
  '比较两条路径的分段与罚时。尝试训练标志分类器，观察识别距离对制动时机的影响。',
]
type Entry = [string, string, string, string, string?]
// Group, signature, semantics, isolated expression, required device.
export const api: Entry[] = [
  [
    '基础',
    'Car() → Car',
    '从 carlab 导入。无参数，每次运行只创建一辆，重复创建触发 RuntimeError。除设备开关外，读写须在 step 成功后进行，否则 RuntimeError。',
    'car = Car()',
  ],
  [
    '基础',
    'car.step() → bool',
    '无参数。提交上一周期的最后一条指令，等待下一次采样。True 表示可读写，任务自然结束返回 False。暂停时阻塞，界面单步只放行一轮。主动停止、异常和超时直接终止线程。',
    'available = car.step()',
  ],
  [
    '基础',
    'car.frame · car.time · car.dt',
    '只读采样属性。帧号 int 从 0 递增，仿真时间 float 从 0 s 起，周期固定 0.05 s。首帧前 frame 为 −1。物理频率 120 Hz。',
    'stamp = (car.frame, car.time, car.dt)',
  ],
  [
    '基础',
    'car.speed · car.steering',
    '只读 float。实际车速 m/s，前进为正，倒车为负。实测前轮角 rad，右正左负，范围 ±π/5。受加速度和转向速率限制。首帧前均为 0。',
    'state = (car.speed, car.steering)',
  ],
  [
    '按键',
    'car.focused → bool',
    '当前采样时仿真视窗是否获得键盘焦点。未聚焦时所有键都为 False。点击场景重新聚焦，切换焦点会清空按键。',
    'focus = car.focused',
    'keys',
  ],
  [
    '按键',
    'car.key_pressed(code: str) → bool',
    '传入键盘物理 code，1–48 个字符，区分大小写。可用 KeyA…KeyZ、Digit0…9、ArrowUp、Space、ShiftLeft 等。未按下或未知码返回 False，参数无效引发 ValueError。Esc 保留给暂停。',
    'down = car.key_pressed("KeyI")',
    'keys',
  ],
  [
    '执行',
    'car.drive(speed, steering, handbrake=False) → None',
    '目标速度 float −7…27 m/s，负数倒车，车型前进上限分别是 21、19、27。前轮角 float ±π/5 rad，右正左负。可选手刹 bool。非实数或手刹类型错误为 TypeError，超限或非有限值为 ValueError。每帧最后一次写入生效，缺省指令为零速零舵。',
    'car.drive(0.0, 0.0)',
  ],
  [
    '执行',
    'car.stop() → None',
    '无参数。本周期请求行车制动并回正，目标速度为 0，刹停需要距离。工具栏停止则立即撤销驱动、结束程序和冻结车辆。',
    'car.stop()',
  ],
  [
    '视觉',
    'car.open_camera(name: str) → None',
    'front 前视、rear 后视，可重复打开，下次 step 开始采样。未知名称 ValueError，无权限 PermissionError。面板预览与程序开关独立。',
    'car.open_camera("front")',
    'front',
  ],
  [
    '视觉',
    'car.read_camera(name: str) → Frame | None',
    'front 或 rear。未打开 RuntimeError，尚未采样或本周期重复读取为 None。Frame.image 为可写 uint8 数组，形状 (126,224,3)，通道 BGR，左上原点，索引 [行,列]。frame 是整数帧号，time 为秒。垂直视场 58°。',
    'frame = car.read_camera("front")',
    'front',
  ],
  [
    '视觉',
    'car.close_camera(name: str) → None',
    'front 或 rear。关闭采样，重复关闭无影响，未知名 ValueError。',
    'car.close_camera("front")',
    'front',
  ],
  [
    '测距',
    'car.read_ultrasonic(direction: str) → Echo',
    'front 前、rear 后、left 左、right 右、fl 左前、fr 右前。返回 direction、distance 浮点米、valid 布尔值和 time 秒。单射线量程 [0,14) m，无回波为 None 且 valid=False，0 为接触。未知方向 ValueError。',
    'echo = car.read_ultrasonic("left")',
    'ultra',
  ],
  [
    '测距',
    'car.read_radar() → list[Detection]',
    '无参数，空列表表示未探测目标。中心距 ≤ 88 m、方位 ±54° 内的仿真目标。每项 distance 为非负净距估计 m，bearing 为方位 rad 右正，rate 为径向速度 m/s 接近为负，time 为秒。列表不提供目标类别或跟随对象。',
    'detections = car.read_radar()',
    'radar',
  ],
  [
    '车身',
    'car.read_odometry() → Odometry',
    '无参数。distance 为非负累计路程，signed 为有符号路程，forward、right 为起步坐标系的前、右位移，单位 m。yaw 为相对起步航向 rad，右转为正，范围 ±π。',
    'odom = car.read_odometry()',
    'odom',
  ],
  [
    '车身',
    'car.read_dynamics() → Dynamics',
    '无参数。speed m/s、steering rad、yaw_rate 偏航角速度 rad/s、slip 侧滑角 rad、acc 纵向与 lateral 横向加速度 m/s²。前、右为正。height 离地高度 ≥ 0 m，pitch 俯仰角 rad 抬头为正，grounded 接地 bool。为实测仿真量。',
    'body = car.read_dynamics()',
    'dynamics',
  ],
  [
    '调试',
    'print(*objects) → None',
    'Python 内置输出，任意可打印对象，默认空格分隔、换行。每周期显示前 24 行，每行最多 512 字符。未换行的内容可能延迟显示。',
    'print(car.time)',
  ],
  [
    '调试',
    'show_image(name: str, image: ndarray) → None',
    '从 carlab 导入。名称 1–32 字符，图像为 uint8 灰度、BGR 或 BGRA，高 1–480、宽 1–640。每帧最多 4 路，同名覆盖。类型错误 TypeError，名称、形状或数量不符 ValueError。',
    'show_image("观察", image)',
  ],
  [
    '调试',
    'plot(name: str, value: float) → None',
    '从 carlab 导入。名称 1–32 字符，数值单位自定。每帧最多 16 路，同名覆盖。非数值 TypeError，非有限值、名称或数量不符 ValueError。',
    'plot("车速", car.speed)',
  ],
  [
    '挑战老师',
    'SignNet().predict(image)',
    '仅用于挑战老师。先在读牌实验室训练或导入 signs.json。循环外创建一次模型，传入原始 BGR 图像。返回 (类别, (x, y, 宽, 高), 均方根误差) 或 None。类别为字符串 30、50、left 或 right，误差越小表示越接近训练图像。',
    'from signnet import SignNet\nnet = SignNet()\n# 在读取相机之后\nresult = net.predict(frame.image)',
    'front',
  ],
]
export const library =
  '本地 CPython 3.13 · Pyodide 0.28.3。可用 math、time、collections、statistics、json 等标准库，NumPy 2.2.5 支持数组切片、mean、where、nonzero、clip 和 polyfit，OpenCV 4.11 的 cv2 提供 cvtColor、inRange、threshold、GaussianBlur、Canny、findContours、HoughLinesP、line、circle 和 resize 等。需自行 import。使用 show_image 在面板显示，浏览器无桌面窗口或本机摄像头接口。'
