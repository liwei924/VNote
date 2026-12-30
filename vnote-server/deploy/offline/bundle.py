"""用已验证的 1.0.0 镜像归档创建独立离线包，不包含本机 .env 或数据卷。"""
import hashlib
import io
import sys
import tarfile
from pathlib import Path

here = Path(__file__).resolve().parent
deploy = here.parent
images, output = map(Path, sys.argv[1:])
digest = "4a3b19e14d1c004471f1e7a89514e1bc9fd4d5cc7e634da1db764e464fcfbe1d"
files = {
    "install.sh": here / "setup.sh",
    "backup.sh": deploy / "disk/backup.sh",
    "compose.yaml": here / "compose.yaml",
    "Linux离线安装手册.md": here / "Linux离线安装手册.md",
    **{name: deploy / name for name in ("baseline.sql", "02-business.sql", "03-domain.sql")},
}
with images.open("rb") as source:
    if hashlib.file_digest(source, "sha256").hexdigest() != digest:
        raise ValueError("镜像归档与已验证版本不符")
with tarfile.open(output, "x:gz", compresslevel=3) as bundle:
    bundle.add(images, "vnote-server/deploy/images.tar")
    sums = [digest + "  images.tar"]
    for name, path in files.items():
        data = path.read_bytes().replace(b"\r\n", b"\n")
        if name == "compose.yaml":
            data = data.replace(b"127.0.0.1:${VNOTE_PORT", b"${VNOTE_BIND:-127.0.0.1}:${VNOTE_PORT")
        sums.append(hashlib.sha256(data).hexdigest() + "  " + name)
        info = tarfile.TarInfo("vnote-server/deploy/" + name)
        info.mode = 0o755 if name.endswith(".sh") else 0o644
        info.size = len(data)
        bundle.addfile(info, io.BytesIO(data))
    data = ("\n".join(sums) + "\n").encode()
    info = tarfile.TarInfo("vnote-server/deploy/SHA256SUMS")
    info.size = len(data)
    bundle.addfile(info, io.BytesIO(data))
