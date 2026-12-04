"""Build a Finder app for this Mac using the project's pinned local runtime."""
import plistlib
import shutil
import subprocess
import sysconfig
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
target = Path.home() / 'Applications' / '鲸鱼娘.app'
target.parent.mkdir(exist_ok=True)
dsh = shutil.which('dsh')
if not dsh:
    raise SystemExit('请先安装 DSH')
with tempfile.TemporaryDirectory(dir=target.parent) as work:
    bundle = Path(work) / target.name
    contents = bundle / 'Contents'
    binary = contents / 'MacOS' / 'WhaleGirl'
    binary.parent.mkdir(parents=True)
    resources = contents / 'Resources'
    shutil.copytree(root / 'app', resources / 'app', ignore=shutil.ignore_patterns('__pycache__', '*.pyc'))
    shutil.copy2(root / 'packaging/desktop.py', resources / 'app')
    shutil.copytree(root / 'assets', resources / 'assets')
    for name in ('LICENSE', 'THIRD-PARTY-NOTICES.md'):
        shutil.copy2(root / name, resources)
    with (contents / 'Info.plist').open('wb') as out:
        plistlib.dump(dict(CFBundleIdentifier='com.dsh.whale-girl.desktop', CFBundleName='鲸鱼娘',
                           CFBundleExecutable=binary.name, CFBundlePackageType='APPL', CFBundleVersion='1',
                           CFBundleShortVersionString='0.1.0', LSUIElement=True, WhaleDSH=dsh,
                           WhaleProjectRoot=str(root)), out)
    lib = sysconfig.get_config_var('LIBDIR')
    subprocess.run(['clang', '-fobjc-arc', '-framework', 'Foundation', '-I' + sysconfig.get_path('include'),
                    str(root / 'packaging/main.m'), str(Path(lib) / sysconfig.get_config_var('LDLIBRARY')),
                    '-Wl,-rpath,' + lib, '-o', str(binary)], check=True)
    subprocess.run(['codesign', '--force', '--sign', '-', str(bundle)], check=True)
    if target.exists():
        with (target / 'Contents/Info.plist').open('rb') as f:
            if plistlib.load(f).get('CFBundleIdentifier') != 'com.dsh.whale-girl.desktop':
                raise SystemExit(f'同名应用已存在：{target}')
        target.rename(Path(work) / 'previous.app')
    bundle.rename(target)
print(target)
