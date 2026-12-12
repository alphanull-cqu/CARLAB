"""CARLAB device interface. One Python main program per run."""
from typing import NamedTuple
import sys
import math
import json
import numpy as np
import _labport as _port

class Frame(NamedTuple):
    image: np.ndarray
    frame: int
    time: float

class Echo(NamedTuple):
    direction: str
    distance: float | None
    valid: bool
    time: float

class Detection(NamedTuple):
    distance: float
    bearing: float
    rate: float
    time: float

class Odometry(NamedTuple):
    distance: float
    signed: float
    forward: float
    right: float
    yaw: float

class Dynamics(NamedTuple):
    speed: float
    steering: float
    yaw_rate: float
    slip: float
    acc: float
    lateral: float
    height: float
    pitch: float
    grounded: bool

def _number(v):
    if isinstance(v, bool) or not isinstance(v, (int, float, np.integer, np.floating)):
        raise TypeError("需要实数")
    v = float(v)
    if not math.isfinite(v):
        raise ValueError("数值须为有限实数")
    return v

def _name(name):
    if not isinstance(name, str) or not name.strip() or len(name)>32:
        raise ValueError("通道名称需要 1–32 个字符")
    return name

def show_image(name, image):
    _name(name)
    if not isinstance(image, np.ndarray) or image.dtype != np.uint8:
        raise TypeError("图像必须是 numpy.ndarray，类型 uint8")
    if image.ndim not in (2,3) or (image.ndim == 3 and image.shape[2] not in (3,4)):
        raise ValueError("图像形状需要 H×W、H×W×3 或 H×W×4")
    h,w = image.shape[:2]
    if not (0 < w <= 640 and 0 < h <= 480):
        raise ValueError("图像宽度 1–640，高度 1–480")
    if not _port.image(name,w,h,np.ascontiguousarray(image).ravel()):
        raise ValueError("每帧最多四幅不同名称的图像")

def plot(name, value):
    if not _port.plot(_name(name),_number(value)):
        raise ValueError("每帧最多 16 条曲线")

def _lines():
    frame = sys._getframe(2)
    lines = []
    while frame and len(lines)<8:
        if frame.f_code.co_filename == 'main.py':
            lines.append(frame.f_lineno)
        frame=frame.f_back
    return lines

_trace_lines = {}
def _trace(frame,event,arg):
    if frame.f_code.co_filename != "main.py":
        return None
    if event == "line" and len(_trace_lines)<512:
        _trace_lines[frame.f_lineno] = None
    return _trace

def _locals(frame):
    # Read plain scalar values only. Do not invoke arbitrary student repr methods.
    result={}
    for k,v in frame.f_locals.items():
        if len(result)>=12:
            break
        if not isinstance(k,str) or k.startswith("_"):
            continue
        if type(v) in (float,int,bool,str,type(None)):
            if type(v) is int and v.bit_length()>160:
                continue
            result[k[:48]]=repr(v[:48] if type(v) is str else v)[:64]
        elif type(v) in (np.float32,np.float64,np.int32,np.int64,np.uint8):
            result[k[:48]]=str(v)[:64]
        elif type(v) is np.ndarray:
            result[k[:48]]=f"{v.dtype} {v.shape}"[:64]
    return result

class Car:
    def __init__(self):
        if not _port.claim():
            raise RuntimeError("每次运行只创建一个 Car 对象")
        self._allowed = json.loads(_port.devices())
        self._open = set()
        self._sample = None
        self._seen = set()
        self._reads = set()
        self._cmd = None
        self.frame = -1
        self.time = 0.
        self.dt = .05
        self.speed = self.steering = 0.
        self.focused = False

    def _check(self, name=None):
        if name and name not in self._allowed:
            raise PermissionError(f"本任务不开放 {name}")
        if self._sample is None:
            raise RuntimeError("请在 car.step() 返回 True 后读数或发指令")

    def step(self):
        frame=sys._getframe(1)
        tracing=_port.tracing()
        variables=_locals(frame) if self._sample is not None and tracing else {}
        request = json.dumps([sorted(self._open), sorted(self._reads), self._cmd,
                              list(_trace_lines), variables])
        _trace_lines.clear()
        response = _port.exchange(request)
        self._cmd = None
        self._reads.clear()
        self._seen.clear()
        if not response:
            self._sample = None
            if tracing:
                sys.settrace(None)
            return False
        if self.frame < 0 and tracing:
            frame.f_trace=_trace
            sys.settrace(_trace)
        s = self._sample = json.loads(response)
        self.frame, self.time = s["frame"], s["time"]
        self.speed, self.steering, self.focused = s["speed"], s["steering"], s["focused"]
        return True

    def key_pressed(self, code):
        self._check("keys")
        if not isinstance(code,str) or not code or len(code)>48:
            raise ValueError("需要键盘 code 字符串")
        state = code in self._sample["keys"]
        self._reads.add("key:"+code)
        return state

    def drive(self, speed, steering, handbrake=False):
        self._check()
        v,a = _number(speed), _number(steering)
        if not -7 <= v <= 27 or abs(a)>math.pi/5+1e-8:
            raise ValueError("速度范围 −7…27 m/s，前轮角范围 ±π/5 rad")
        if not isinstance(handbrake,bool):
            raise TypeError("handbrake 需要 bool")
        self._cmd = [v,a,False,handbrake,_lines()]

    def stop(self):
        self._check()
        self._cmd = [0., 0., True, False, _lines()]

    def open_camera(self, name):
        if name not in ("front","rear"):
            raise ValueError("相机名称需要 front 或 rear")
        if name not in self._allowed:
            raise PermissionError(f"本任务不开放 {name}")
        self._open.add(name)

    def close_camera(self, name):
        if name not in ("front","rear"):
            raise ValueError("相机名称需要 front 或 rear")
        self._open.discard(name)

    def read_camera(self, name):
        self._check()
        if name not in self._open:
            raise RuntimeError("需要先调用 open_camera 打开对应相机")
        if name in self._seen or name not in self._sample["cameras"]:
            return None
        pixels = _port.pixels(name).to_py()
        rgba = np.frombuffer(pixels,dtype=np.uint8).reshape(126,224,4)
        self._seen.add(name)
        self._reads.add(name)
        return Frame(rgba[:,:,2::-1].copy(), self.frame, self.time)

    def read_ultrasonic(self, direction):
        self._check("ultra")
        if direction not in ("front","fl","fr","left","right","rear"):
            raise ValueError("探头名称需要 front / fl / fr / left / right / rear")
        self._reads.add("ultra:"+direction)
        value=self._sample["ultra"][direction]
        return Echo(direction,value,value is not None,self.time)

    def read_radar(self):
        self._check("radar")
        self._reads.add("radar")
        return [Detection(**item) for item in self._sample["radar"]]

    def read_odometry(self):
        self._check("odom")
        self._reads.add("odom")
        return Odometry(**self._sample["odom"])

    def read_dynamics(self):
        self._check("dynamics")
        self._reads.add("dynamics")
        return Dynamics(**self._sample["dynamics"])

