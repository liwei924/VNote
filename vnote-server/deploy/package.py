"""仅打包明确允许的 Linux 发行文件，不读取本机数据库和 .env。"""
from pathlib import Path
import hashlib
import io
import sys
import tarfile

root = Path(__file__).resolve().parent
jar = root.parent / 'target' / 'vnote-server-1.0.0.jar'
target = Path(sys.argv[1]) if len(sys.argv)>1 else root.parent/'target'
target.mkdir(parents=True, exist_ok=True)
files = {
    '.dockerignore': b'**\n!target/\n!target/vnote-server-1.0.0.jar\n',
    'Dockerfile': (root/'Dockerfile.runtime').read_bytes(),
    'target/'+jar.name: jar.read_bytes()
}
for name in ['baseline.sql','02-business.sql','03-domain.sql','install.sh','backup.sh','compose.yaml','Linux服务端安装部署手册.md']:
    text = (root/name).read_text(encoding='utf-8')
    if name=='compose.yaml':
        # 预构建 JAR 已包含桌面资源，无须在服务器上提供客户端源码目录。
        text = text.replace('      additional_contexts:\n        desktop: ../../vnote\n','')
        if 'additional_contexts:' in text:
            raise ValueError('请检查运行版构建上下文')
    files['deploy/'+name] = text.encode()
files['deploy/SHA256SUMS'] = (hashlib.sha256(files['target/'+jar.name]).hexdigest()+'  ../target/'+jar.name+'\n').encode()
with tarfile.open(target/'vnote-server-1.0.0-linux.tar.gz','w:gz',compresslevel=4) as archive:
    for name,body in files.items():
        f = tarfile.TarInfo('vnote-server/'+name)
        f.size = len(body)
        f.mode = 0o755 if name.endswith('.sh') else 0o644
        archive.addfile(f,io.BytesIO(body))
print('Linux 运行包已生成，共',len(files),'个文件')
