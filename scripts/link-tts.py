#!/usr/bin/env python3
"""Link user-owned resources; never copy model weights or reference audio."""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'app'))
import config

parser = argparse.ArgumentParser()
parser.add_argument('--model', type=Path, required=True)
parser.add_argument('--reference-audio', type=Path, required=True)
parser.add_argument('--reference-text', type=Path, required=True)
args = parser.parse_args()
root = Path.home() / '.local/share/dsh-whale-girl'
model_store = Path.home() / '.local/share/model'
model = args.model.expanduser().resolve(strict=True)
if not model.is_dir() or not model.is_relative_to(model_store.resolve()):
    parser.error(f'模型权重统一存放在 {model_store}，请指定其中的模型目录。')
root.mkdir(parents=True, exist_ok=True)
for name, source in [('reference.wav', args.reference_audio), ('reference.txt', args.reference_text)]:
    source = source.expanduser().resolve(strict=True)
    target = root / name
    if target.is_symlink():
        target.unlink()
    elif target.exists():
        raise SystemExit(f'{target} already exists and is not a symlink')
    target.symlink_to(source, target_is_directory=source.is_dir())
    print(f'{target} -> {source}')

settings = config.load()
settings['tts']['local']['model'] = str(model)
config.save(settings)
