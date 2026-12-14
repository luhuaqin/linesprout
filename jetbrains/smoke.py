"""Load the built plugin in an isolated headless IDE. Never uses the user's IDE profile."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import time
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument("--ide-home", required=True)
parser.add_argument("--media", action="store_true", help="Render isolated UI examples for the listing")
args = parser.parse_args()
ide = Path(args.ide_home).resolve()
info_path = ide / "product-info.json"
if not info_path.exists():
    info_path = ide / "Resources/product-info.json"
info = json.loads(info_path.read_text(encoding="utf-8"))
launch = next(item for item in info["launch"] if item["os"] == ("Windows" if os.name == "nt" else "macOS"))
sandbox = root / ".local" / ("smoke-" + str(time.time_ns()))
lib = sandbox / "plugins/linesprout/lib"
lib.mkdir(parents=True)
for directory in ["config", "system", "log"]:
    (sandbox / directory).mkdir()
with ZipFile(root / "build/linesprout.jar") as source, ZipFile(lib / "linesprout.jar", "w", ZIP_DEFLATED) as target:
    for entry in source.infolist():
        data = source.read(entry.filename)
        if entry.filename == "META-INF/plugin.xml":
            data = data.decode("utf-8").replace("</extensions>", '<appStarter id="linesprout-self-test" implementation="dev.linesprout.SmokeStarter"/></extensions>').encode("utf-8")
        target.writestr(entry, data)
shutil.copy2(root / "build/tests.jar", lib / "tests.jar")
result = sandbox / "result.txt"
options = [value.replace("%IDE_HOME%", str(ide)) for value in launch.get("additionalJvmArguments", []) if value.startswith("--add-opens=") or value.startswith("-Xbootclasspath/")] + [
    "-Xmx1536m", "-Djava.awt.headless=true", "-Didea.platform.prefix=Idea",
    "-Didea.home.path=" + str(ide), "-Didea.config.path=" + str(sandbox / "config"),
    "-Didea.system.path=" + str(sandbox / "system"), "-Didea.log.path=" + str(sandbox / "log"),
    "-Didea.plugins.path=" + str(sandbox / "plugins"), "-Dlinesprout.smoke.result=" + str(result),
    "-Didea.initially.ask.config=false", "-Dide.no.platform.update=true",
    "-Djava.system.class.loader=com.intellij.util.lang.PathClassLoader",
    "-Djava.nio.file.spi.DefaultFileSystemProvider=com.intellij.platform.core.nio.fs.MultiRoutingFileSystemProvider",
    "--add-opens=java.base/java.lang=ALL-UNNAMED", "--add-opens=java.base/java.nio=ALL-UNNAMED",
    "--add-opens=java.desktop/java.awt=ALL-UNNAMED", "--add-opens=java.desktop/javax.swing=ALL-UNNAMED",
    "--enable-native-access=ALL-UNNAMED",
    "-cp", os.pathsep.join(str(ide / "lib" / name) for name in launch["bootClassPathJarNames"]),
    "com.intellij.idea.Main", "linesprout-self-test"
]
if args.media:
    options.insert(0, "-Dlinesprout.media=" + str(root / "build/media"))
argfile = sandbox / "launch.args"
argfile.write_text("\n".join('"' + value.replace("\\", "/").replace('"', '\\"') + '"' for value in options), encoding="utf-8")
log = sandbox / "console.log"
with log.open("w", encoding="utf-8") as output:
    try:
        process = subprocess.run([str(ide / launch["javaExecutablePath"]), "@" + str(argfile)], stdout=output, stderr=subprocess.STDOUT,
                                 timeout=100, creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0)
    except subprocess.TimeoutExpired:
        print("SMOKE TIMEOUT; log:", log)
        raise SystemExit(1)
if process.returncode or not result.exists():
    print(log.read_text(encoding="utf-8", errors="replace")[-14000:])
    print("SMOKE FAILED; log:", log)
    raise SystemExit(1)
report = {"jarSha256": hashlib.sha256((root / "build/linesprout.jar").read_bytes()).hexdigest(), "ide": info["version"], "build": info["buildNumber"], "result": result.read_text(encoding="utf-8").strip(),
          "scope": "Headless loading only; real login, typing and Tab/Esc require user acceptance.", "sandbox": str(sandbox)}
(root / "build" / ("smoke-" + info["version"] + ".json")).write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
print(report["result"])
print("SMOKE OK", info["version"])
