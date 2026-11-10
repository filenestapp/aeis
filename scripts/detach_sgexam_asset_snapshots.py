#!/usr/bin/env python3
"""Detach imported hard links so reprocessing cannot mutate database evidence."""
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[1] / 'data/derived/question-bank/assets'
count = 0
for path in root.rglob('*.png'):
    if path.is_symlink() or path.stat().st_nlink < 2:
        continue
    fd, temporary = tempfile.mkstemp(prefix='.snapshot-', dir=path.parent)
    os.close(fd)
    try:
        result = subprocess.run(['/bin/cp', '-c', str(path), temporary], capture_output=True)
        if result.returncode:
            shutil.copy2(path, temporary)
        os.replace(temporary, path)
        count += 1
        if count % 5000 == 0:
            print(f'Detached {count} imported asset snapshots', flush=True)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)
print(f'Detached {count} imported asset snapshots', flush=True)
