#!/usr/bin/env python3
"""Build and sign a locally installable APK with the Android SDK and JDK 17."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent
MAIN = ROOT / "app" / "src" / "main"
WINDOWS = os.name == "nt"


def executable(folder, name):
    return folder / (name + (".exe" if WINDOWS else ""))


def run(*args):
    print("+", Path(args[0]).name, flush=True)
    subprocess.run([str(arg) for arg in args], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sdk", type=Path, default=os.environ.get("ANDROID_SDK_ROOT")
                        or os.environ.get("ANDROID_HOME"))
    parser.add_argument("--build-tools", type=Path)
    parser.add_argument("--platform", type=Path, help="Path to Android 35 android.jar")
    parser.add_argument("--java-home", type=Path, default=os.environ.get("JAVA_HOME"))
    parser.add_argument("--java", type=Path, help="Override the java executable")
    parser.add_argument("--compiler-jar", type=Path, help="Optional Eclipse Java compiler JAR")
    parser.add_argument("--output", type=Path, default=ROOT / "build" / "ISL-Sign-to-Text.apk")
    parser.add_argument("--keystore", type=Path, default=ROOT / "build" / "signtext-debug.jks")
    args = parser.parse_args()
    if args.sdk:
        args.build_tools = args.build_tools or args.sdk / "build-tools" / "35.0.0"
        args.platform = args.platform or args.sdk / "platforms" / "android-35" / "android.jar"
    if not args.build_tools or not args.platform:
        parser.error("Set ANDROID_SDK_ROOT or pass --build-tools and --platform.")
    if args.java_home:
        java_bin = args.java_home / "bin"
        java = args.java or executable(java_bin, "java")
        compiler = executable(java_bin, "javac")
        keytool = executable(java_bin, "keytool")
        jar = executable(java_bin, "jar")
    else:
        java = args.java or shutil.which("java")
        compiler = shutil.which("javac")
        keytool = shutil.which("keytool")
        jar = shutil.which("jar")
    if not java or not keytool or not (compiler or args.compiler_jar):
        parser.error("Set JAVA_HOME to a JDK 17 installation, or specify a Java compiler.")
    aapt2 = executable(args.build_tools, "aapt2")
    zipalign = executable(args.build_tools, "zipalign")
    dexer = args.build_tools / "lib" / "d8.jar"
    signer = args.build_tools / "lib" / "apksigner.jar"
    for required in (aapt2, zipalign, dexer, signer, args.platform):
        if not required.is_file():
            parser.error(f"Missing Android SDK input: {required}")

    build_root = ROOT / "build"
    build_root.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="assemble-", dir=build_root) as working:
        build = Path(working)
        classes = build / "classes"
        dex = build / "dex"
        classes.mkdir(parents=True, exist_ok=True)
        dex.mkdir(parents=True, exist_ok=True)
        resources = build / "resources.zip"
        linked = build / "resources.apk"
        unsigned = build / "unsigned.apk"
        aligned = build / "aligned.apk"
        run(aapt2, "compile", "--dir", MAIN / "res", "-o", resources)
        run(aapt2, "link", "-o", linked, "-I", args.platform, "--manifest",
            MAIN / "AndroidManifest.xml", "-A", MAIN / "assets", resources)
        sources = sorted((MAIN / "java").rglob("*.java"))
        if args.compiler_jar:
            compiler_cmd = [java, "-jar", args.compiler_jar]
        else:
            compiler_cmd = [compiler]
        run(*compiler_cmd, "-source", "8", "-target", "8", "-bootclasspath",
            args.platform, "-encoding", "UTF-8", "-d", classes, *sources)

        compiled = build / "classes.jar"
        if jar and Path(jar).is_file():
            run(jar, "cf", compiled, "-C", classes, ".")
        else:
            with zipfile.ZipFile(compiled, "w", compression=zipfile.ZIP_DEFLATED) as archive:
                for path in sorted(classes.rglob("*.class")):
                    archive.write(path, path.relative_to(classes).as_posix())
        run(java, "-cp", dexer, "com.android.tools.r8.D8", "--lib", args.platform,
            "--min-api", "26", "--output", dex, compiled)
        with zipfile.ZipFile(linked) as resources_apk, zipfile.ZipFile(
                unsigned, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            for entry in resources_apk.infolist():
                archive.writestr(entry.filename, resources_apk.read(entry), entry.compress_type)
            for item in sorted(dex.glob("classes*.dex")):
                archive.write(item, item.name)
        run(zipalign, "-f", "-p", "4", unsigned, aligned)
        args.keystore.parent.mkdir(parents=True, exist_ok=True)
        if not args.keystore.exists():
            run(keytool, "-genkeypair", "-keystore", args.keystore, "-storepass", "android",
                "-keypass", "android", "-alias", "signtext", "-keyalg", "RSA", "-keysize", "2048",
                "-validity", "10000", "-dname", "CN=ISL Sign to Text Local Build")
        args.output.parent.mkdir(parents=True, exist_ok=True)
        run(java, "-jar", signer, "sign", "--ks", args.keystore, "--ks-key-alias", "signtext",
            "--ks-pass", "pass:android", "--key-pass", "pass:android",
            "--v4-signing-enabled", "false", "--out", args.output, aligned)
        run(java, "-jar", signer, "verify", "--verbose", args.output)
        print(args.output.resolve(), flush=True)


if __name__ == "__main__":
    main()
