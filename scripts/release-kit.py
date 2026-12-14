"""Bundle reviewed publishing materials; never include local state or dependencies."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import hashlib
import json

root = Path(__file__).resolve().parents[1]
manifest = json.loads((root / "package.json").read_text(encoding="utf-8"))
base = f'{manifest["name"]}-{manifest["version"]}'
files = []
for platform in ['win32-x64', 'darwin-arm64', 'darwin-x64']:
    vsix = root / "artifacts" / f"{base}-{platform}.vsix"
    report = json.loads(vsix.with_suffix(".report.json").read_text(encoding="utf-8"))
    assert hashlib.sha256(vsix.read_bytes()).hexdigest() == report["sha256"], "Re-run packaging before creating kit"
    assert report['target'] == platform and report['version'] == manifest['version']
    assert report['extensionId'] == f'{manifest["publisher"]}.{manifest["name"]}'
    assert report.get("preRelease") is False and report.get("preview") is False, "Rebuild stable packages first"
    files += [vsix, vsix.with_suffix(".vsix.sha256"), vsix.with_suffix(".report.json")]
target = root / "artifacts" / f"{base}-release-kit.zip"
files += [root / file for file in ["README.md", "LICENSE", "CHANGELOG.md", "PRIVACY.md", "SUPPORT.md", "media/icon.png", "docs/PUBLISHING.md"]]
with ZipFile(target, "w", ZIP_DEFLATED) as archive:
    for file in files:
        archive.write(file, file.name)
print(target)
