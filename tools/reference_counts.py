"""Make reference vehicle counts with Ultralytics, to check the browser detector.

    pip install ultralytics onnxruntime
    python tools/reference_counts.py

Runs models/yolo11n.onnx on the test photos with the same settings as the site
(confidence 0.25, IoU 0.45) and writes tests/reference_counts.json.
Open tests/detector_test.html through a local server and compare the numbers.
"""
from collections import Counter
from pathlib import Path
import json

from ultralytics import YOLO

ROOT = Path(__file__).resolve().parent.parent
KEEP = {"person", "bicycle", "car", "motorcycle", "bus", "truck"}


def main() -> None:
    model = YOLO(str(ROOT / "models" / "yolo11n.onnx"), task="detect")
    out = {}
    for img in sorted((ROOT / "tests").glob("*.jpg")):
        res = model.predict(str(img), conf=0.25, iou=0.45, imgsz=640, verbose=False)[0]
        names = [res.names[int(c)] for c in res.boxes.cls]
        out[img.name] = dict(Counter(n for n in names if n in KEEP))
    path = ROOT / "tests" / "reference_counts.json"
    path.write_text(json.dumps(out, indent=2))
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
