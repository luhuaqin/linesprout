"""Build an installable IntelliJ plugin against a local IDE SDK, without modifying that IDE.
Usage: python build.py --ide-home <IDE directory> [--skip-tests]
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
from zipfile import ZipFile, ZIP_DEFLATED
from xml.etree import ElementTree as ET

root = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument("--ide-home", required=True)
parser.add_argument("--skip-tests", action="store_true")
parser.add_argument("--check-codex", action="append", metavar="BINARY", help="Check a real Codex binary in an empty profile without calling a model")
parser.add_argument("--compiler-ide", help="Use compiler and JBR from a separate local IDE when checking a library-only SDK")
args = parser.parse_args()
if args.skip_tests and args.check_codex:
    parser.error("--check-codex requires tests")
ide = Path(args.ide_home).resolve()
info_path = ide / "product-info.json"
if not info_path.exists():
    info_path = ide / "Resources/product-info.json"
info = json.loads(info_path.read_text(encoding="utf-8"))
tools_ide = Path(args.compiler_ide).resolve() if args.compiler_ide else ide
java = tools_ide / ("jbr/bin/java.exe" if os.name == "nt" else "jbr/Contents/Home/bin/java")
if not java.exists():
    java = tools_ide / "jbr/bin/java"
compiler_home = tools_ide / "plugins/Kotlin/kotlinc"
compiler = compiler_home / "lib/kotlin-compiler.jar"
if not compiler.exists():
    raise SystemExit("The local IDE must include the Kotlin compiler under plugins/Kotlin/kotlinc.")
build = root / "build"
build.mkdir(exist_ok=True)
classpath = os.pathsep.join(str(p) for p in (ide / "lib").glob("*.jar"))
compiler_classpath = os.pathsep.join(str(p) for p in (compiler_home / "lib").glob("*.jar"))
def run(command):
    command = [str(p) for p in command]
    if len(" ".join(command)) > 12000:
        java_args = build / "java-run.args"
        java_args.write_text("\n".join('"' + value.replace("\\", "/").replace('"', '\\"') + '"' for value in command[1:]), encoding="utf-8")
        command = [command[0], "@" + str(java_args)]
    result = subprocess.run(command, cwd=root)
    if result.returncode:
        raise SystemExit(result.returncode)
def compile_jar(sources, target, extra=""):
    # Inherit the IDE's JVM interface defaults instead of emitting bridges to internal SDK methods.
    options = ["-jvm-target", "21", "-jvm-default=no-compatibility", "-language-version", "2.2", "-api-version", "2.2",
               "-no-stdlib", "-no-reflect", "-classpath", classpath + (os.pathsep + extra if extra else ""),
               "-d", str(target)] + [str(p) for p in sources]
    if extra:
        options.append('-Xfriend-paths=' + extra)
    argfile = build / "compiler.args"
    argfile.write_text("\n".join('"' + str(p).replace("\\", "/").replace('"', '\\"') + '"' for p in options), encoding="utf-8")
    run([java, "-Xmx2g", "-cp", compiler_classpath, "org.jetbrains.kotlin.cli.jvm.K2JVMCompiler", "@" + str(argfile)])
jar = build / "linesprout.jar"
compile_jar(sorted((root / "src/main/kotlin").rglob("*.kt")), jar)
with ZipFile(jar, "a", ZIP_DEFLATED) as archive:
    for file in (root / "src/main/resources").rglob("*"):
        if file.is_file():
            archive.write(file, file.relative_to(root / "src/main/resources").as_posix())
    archive.write(root.parent / "LICENSE", "META-INF/LICENSE")
    archive.write(root / "PRIVACY.md", "META-INF/linesprout-privacy.md")
if not args.skip_tests:
    tests = build / "tests.jar"
    compile_jar(sorted((root / "src/test/kotlin").rglob("*.kt")), tests, str(jar))
    run([java, "-Djava.awt.headless=true", "-cp", os.pathsep.join([str(tests), str(jar), classpath]), "dev.linesprout.Tests"])
    if args.check_codex:
        run([java, "-Djava.awt.headless=true", "-cp", os.pathsep.join([str(tests), str(jar), classpath]), "dev.linesprout.NativeSmoke", *args.check_codex])
xml = ET.parse(root / "src/main/resources/META-INF/plugin.xml").getroot()
version = xml.findtext("version")
output = build / "distributions" / f"linesprout-jetbrains-{version}.zip"
output.parent.mkdir(exist_ok=True)
with ZipFile(output, "w", ZIP_DEFLATED) as archive:
    archive.write(jar, "linesprout/lib/linesprout.jar")
    for name in ["README.md", "PRIVACY.md", "CHANGELOG.md"]:
        if (root / name).exists():
            archive.write(root / name, "linesprout/" + name)
    archive.write(root.parent / "LICENSE", "linesprout/LICENSE")
with ZipFile(jar) as archive:
    for element in xml.iter():
        for attribute in ["implementation", "instance", "class"]:
            name = element.attrib.get(attribute)
            if name:
                assert name.replace(".", "/") + ".class" in archive.namelist(), f"Missing registered class: {name}"
digest = hashlib.sha256(output.read_bytes()).hexdigest()
output.with_suffix(".zip.sha256").write_text(f"{digest}  {output.name}\n", encoding="utf-8")
report = {"artifact": output.name, "sha256": digest, "compiledWith": info["version"], "build": info["buildNumber"],
          "declaredRange": xml.find("idea-version").attrib, "testsRun": not args.skip_tests,
          "note": "Declared compatibility is not proof of runtime compatibility; validate each supported IDE family before Marketplace publishing."}
output.with_suffix(".report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
(build / ("validation-" + info["version"] + ".json")).write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
print("BUILD OK", output)
