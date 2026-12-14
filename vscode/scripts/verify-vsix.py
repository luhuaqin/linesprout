"""Audit the exact upload artifact without reading any local login data."""
from pathlib import Path
from zipfile import ZipFile
import hashlib
import json
import re
import sys
from xml.etree import ElementTree as ET

root = Path(__file__).resolve().parents[1]
target = Path(sys.argv[1]).resolve()
platform = sys.argv[2] if len(sys.argv) > 2 else 'win32-x64'
assert platform in ['win32-x64', 'darwin-arm64', 'darwin-x64']
manifest = json.loads((root / "package.json").read_text(encoding="utf-8"))
runtime = {"extension/src/" + p.name for p in (root / "src").glob("*.js")}
runtime |= {"extension/media/settings." + suffix for suffix in ["html", "js", "css"]}
# vsce normalizes README/CHANGELOG to lowercase and ships LICENSE as LICENSE.txt.
allowed = runtime | {"extension/" + name for name in ["package.json", "readme.md", "changelog.md", "LICENSE.txt", "PRIVACY.md", "SUPPORT.md", "media/icon.png"]} | {"extension.vsixmanifest", "[Content_Types].xml"}
with ZipFile(target) as archive:
    entries = [entry.filename for entry in archive.infolist() if not entry.is_dir()]
    assert len(entries) == len(set(entries)), "Duplicate ZIP entries"
    assert set(entries) == allowed, f"Unexpected/missing files: {set(entries) ^ allowed}"
    packed = json.loads(archive.read("extension/package.json"))
    for key in ["name", "publisher", "version", "license", "icon"]:
        assert packed[key] == manifest[key], f"Manifest mismatch: {key}"
    ns = {"v": "http://schemas.microsoft.com/developer/vsx-schema/2011"}
    xml = ET.fromstring(archive.read("extension.vsixmanifest"))
    identity = xml.find("v:Metadata/v:Identity", ns)
    assert identity.attrib["TargetPlatform"] == platform
    for key, field in [("Id", "name"), ("Publisher", "publisher"), ("Version", "version")]:
        assert identity.attrib[key] == manifest[field]
    properties = {p.attrib["Id"]: p.attrib["Value"] for p in xml.findall("v:Metadata/v:Properties/v:Property", ns)}
    flags = xml.findtext("v:Metadata/v:GalleryFlags", default="", namespaces=ns).split()
    assert packed.get("preview") is False and "Preview" not in flags and "Public" in flags, "Expected public non-preview package"
    assert properties.get("Microsoft.VisualStudio.Code.PreRelease", "false") == "false", "Unexpected pre-release package"
    assets = {p.attrib["Type"] for p in xml.findall("v:Assets/v:Asset", ns)}
    assert "Microsoft.VisualStudio.Services.Icons.Default" in assets
    assert "Microsoft.VisualStudio.Services.Content.License" in assets
    for name in entries:
        if name.endswith(".png"):
            continue
        data = archive.read(name).decode("utf-8-sig")
        assert not re.search(r"sk-(?:proj-)?[A-Za-z0-9_-]{32,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----", data), f"Potential secret in {name}"
        assert not re.search(r"[CD]:[\\/]Users[\\/]User[\\/]|D:[\\/]self[\\/]nest_project", data, re.I), f"Development path in {name}"
digest = hashlib.sha256(target.read_bytes()).hexdigest()
target.with_suffix(".vsix.sha256").write_text(f"{digest}  {target.name}\n", encoding="utf-8")
report = {"file": target.name, "extensionId": f'{manifest["publisher"]}.{manifest["name"]}', "version": manifest["version"], "target": platform, "preRelease": False, "preview": False, "sha256": digest, "files": sorted(entries), "checks": ["exact file allowlist", "manifest identity", "stable release and target platform", "icon and license assets", "potential secret and development path scan"], "publisherOwnershipVerified": False, "published": False}
target.with_suffix(".report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print(f"VSIX audit passed: {len(entries)} files; SHA-256 {digest}")
