"""Export the YOLO11n detector to ONNX for the browser.

Run once from the repo root:
    pip install ultralytics onnx
    python tools/export_model.py

Writes models/yolo11n.onnx (about 10 MB). The site loads it with ONNX Runtime Web.
"""
from pathlib import Path
import shutil

from ultralytics import YOLO

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "models" / "yolo11n.onnx"


def main() -> None:
    model = YOLO("yolo11n.pt")  # downloads the official COCO weights on first run
    onnx_path = model.export(format="onnx", imgsz=640, opset=12, simplify=True, dynamic=False)
    OUT.parent.mkdir(exist_ok=True)
    shutil.move(onnx_path, OUT)
    print(f"Saved {OUT} ({OUT.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
