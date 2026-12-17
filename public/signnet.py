"""CARLAB 3.2 | tiny visual classifier, BGR input. No vehicle or map API."""
import cv2
import json
import numpy as np

CLASSES = ('30', '50', 'left', 'right')


def proposals(image):
    # Red rim or blue disk. A proposal alone is not a class prediction.
    b, g, r = cv2.split(image)
    red = cv2.inRange(cv2.subtract(r, g), 60, 255) & cv2.inRange(r, 165, 255)
    blue = cv2.inRange(cv2.subtract(b, r), 70, 255) & cv2.inRange(b, 148, 255)
    for mask in (red, blue):
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
        blobs, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for blob in blobs:
            x, y, w, h = cv2.boundingRect(blob)
            if min(w, h) < 10 or not .75 < w / h < 1.3:
                continue
            if cv2.contourArea(blob) < w * h * .43:
                continue
            if y == 0 or x == 0:
                continue
            gray = cv2.cvtColor(image[y:y+h, x:x+w], cv2.COLOR_BGR2GRAY)
            feature = cv2.resize(gray, (16, 16), interpolation=cv2.INTER_LINEAR)
            yield (x, y, w, h), feature[2:14,2:14].flatten()


def train(archive):
    """Train a nearest-prototype model from labelled PNGs in the exported ZIP."""
    import zipfile
    data = [[] for _ in CLASSES]
    negatives = []
    with zipfile.ZipFile(archive) as z:
        for row in json.loads(z.read('labels.json')):
            image = cv2.imdecode(np.frombuffer(z.read(row['file']), np.uint8), cv2.IMREAD_COLOR)
            for (x, y, w, h), vector in proposals(image):
                if not row['box']:
                    negatives.append(vector)
                    continue
                u, v, a, b = row['box']
                if abs(x+w/2-u-a/2) < a*.25 and abs(y+h/2-v-b/2) < b*.25:
                    data[CLASSES.index(row['label'])].append(vector)
    if any(len(items) < 2 for items in data):
        raise ValueError('每类最少需要两张可定位的完整牌面，建议使用批量采样')
    # Each group covers a range of projected sizes. Output contains numeric weights only.
    weights = [[np.rint(np.mean(chunk, axis=0)).astype(int).tolist()
                for chunk in np.array_split(items, min(12, len(items)))] for items in data]
    cutoff = 64.0
    if negatives:
        bank = np.concatenate([np.float32(group) for group in weights])
        cutoff = min(cutoff, min(float(np.sqrt(np.mean((bank - v)**2, axis=1).min()))
                                 for v in negatives) * .96)
    return dict(format='CL-SIGN-1', weights=weights, cutoff=cutoff)


class SignNet:
    def __init__(self, path='signs.json'):
        with open(path, encoding='utf-8') as f:
            model = json.load(f)
        self.weights = [np.float32(group) for group in model['weights']]
        self.cutoff = model['cutoff']

    def predict(self, image):
        """Return (label, box_xywh, RMS distance), or None. Smaller distance is better."""
        result = None
        best = self.cutoff
        for box, vector in proposals(image):
            for label, group in zip(CLASSES, self.weights):
                distance = float(np.sqrt(np.mean((group - vector)**2, axis=1).min()))
                if distance < best:
                    result = label, box, distance
                    best = distance
        return result


if __name__ == '__main__':
    import sys
    model = train(sys.argv[1])
    with open('signs.json', 'w', encoding='utf-8') as f:
        json.dump(model, f, separators=(',', ':'))
    print('signs.json', [len(group) for group in model['weights']])
