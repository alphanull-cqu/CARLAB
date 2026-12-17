"""先在读牌实验室训练或导入 signs.json。这里只识别和显示，不发送驾驶指令。"""
from carlab import Car, show_image
from signnet import SignNet
import cv2

car = Car()
net = SignNet()
car.open_camera('front')
while car.step():
    frame = car.read_camera('front')
    if frame is None:
        continue
    image = frame.image
    found = net.predict(image)
    if found:
        label, (x, y, w, h), error = found
        cv2.rectangle(image, (x, y), (x+w, y+h), (0, 240, 160), 1)
        cv2.putText(image, label, (x, y+h+13), 0, .45, (0, 240, 160), 1)
        print(label, round(error, 2))
    show_image('signs', image)
