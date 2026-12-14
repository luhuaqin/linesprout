"""Fetch only the public IDE SDK library entries from an official JetBrains ZIP using HTTP ranges."""
import argparse
import io
import json
import re
import time
import urllib.request
from pathlib import Path
from zipfile import ZipFile

parser = argparse.ArgumentParser()
parser.add_argument("--version-prefix", default="2025.3")
parser.add_argument("--output", required=True)
args = parser.parse_args()
with urllib.request.urlopen("https://data.services.jetbrains.com/products/releases?code=IIU&latest=false&type=release", timeout=30) as response:
    releases = json.load(response)["IIU"]
release = next(item for item in releases if item.get("version", "").startswith(args.version_prefix))
download = release["downloads"]["windowsZip"]
url, total = download["link"], download["size"]
class RemoteZip(io.RawIOBase):
    def __init__(self): self.position = 0
    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.position
    def seek(self, offset, whence=0):
        self.position = offset if whence == 0 else self.position + offset if whence == 1 else total + offset
        return self.position
    def read(self, size=-1):
        count = min(size if size >= 0 else total - self.position, total - self.position)
        if count <= 0: return b""
        start, end = self.position, self.position + count - 1
        request = urllib.request.Request(url, headers={"Range": f"bytes={start}-{end}", "User-Agent": "LineSprout-SDK-Check"})
        for attempt in range(3):
            try:
                with urllib.request.urlopen(request, timeout=120) as response:
                    if response.status != 206 or not response.headers.get("Content-Range", "").startswith(f"bytes {start}-"):
                        raise RuntimeError("Server did not honor the requested byte range; refusing a full IDE download")
                    data = response.read()
                if len(data) != count: raise IOError("Incomplete HTTP range")
                self.position += len(data)
                return data
            except Exception:
                if attempt == 2: raise
                time.sleep(1)
output = Path(args.output).resolve()
output.mkdir(parents=True, exist_ok=True)
print("Fetching SDK libraries for", release["version"], flush=True)
with ZipFile(RemoteZip()) as archive:
    entries = [entry for entry in archive.infolist() if re.fullmatch(r"(?:idea[^/]*/)?lib/[^/]+\.jar", entry.filename) or entry.filename.endswith("product-info.json")]
    for index, entry in enumerate(entries):
        relative = "product-info.json" if entry.filename.endswith("product-info.json") else "lib/" + Path(entry.filename).name
        target = output / relative
        target.parent.mkdir(exist_ok=True)
        if not target.exists() or target.stat().st_size != entry.file_size:
            target.write_bytes(archive.read(entry))
        if index % 15 == 0: print(f"{index + 1}/{len(entries)} SDK entries", flush=True)
(output / "sdk-origin.json").write_text(json.dumps({"url": url, "version": release["version"], "build": release["build"], "scope": "root lib jars and product metadata; ZIP CRC checked"}, indent=2), encoding="utf-8")
print("SDK ready:", output, flush=True)
