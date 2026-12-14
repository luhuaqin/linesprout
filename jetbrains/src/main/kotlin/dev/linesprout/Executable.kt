package dev.linesprout

import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.file.Files
import java.nio.file.Path
import kotlin.io.path.*

object Executable {
    // The VS Code extension's numeric build can grow from five digits to six.
    internal fun newestFirst(paths: List<Path>): List<Path> {
        val version = Regex("""^openai\.chatgpt-(\d+)\.(\d+)\.(\d+)(?:-|$)""")
        return paths.mapNotNull { path ->
            val fields = version.find(path.name)?.groupValues ?: return@mapNotNull null
            path to fields.drop(1).map { it.toLongOrNull() ?: return@mapNotNull null }
        }.sortedWith(compareByDescending<Pair<Path, List<Long>>> { it.second[0] }
            .thenByDescending { it.second[1] }.thenByDescending { it.second[2] }
            .thenByDescending { it.first.name }).map { it.first }
    }
    fun machO(header: ByteArray, arch: String): Boolean {
        val cpu = when (arch) { "aarch64", "arm64" -> 0x0100000c; "amd64", "x86_64", "x64" -> 0x01000007; else -> return false }
        if (header.size < 8) return false
        val buffer = ByteBuffer.wrap(header)
        val magic = buffer.int.toUInt()
        if (magic == 0xcffaedfeu) return buffer.order(ByteOrder.LITTLE_ENDIAN).getInt(4) == cpu
        if (magic == 0xfeedfacfu) return buffer.getInt(4) == cpu
        if (magic !in listOf(0xcafebabeu, 0xcafebabfu, 0xbebafecau, 0xbfbafecau)) return false
        if (magic == 0xbebafecau || magic == 0xbfbafecau) buffer.order(ByteOrder.LITTLE_ENDIAN)
        val stride = if (magic == 0xcafebabfu || magic == 0xbfbafecau) 32 else 20
        val count = buffer.getInt(4)
        if (count !in 1..64 || 8 + count * stride > header.size) return false
        return (0 until count).any { buffer.getInt(8 + it * stride) == cpu }
    }
    fun resolve(configured: String): Path {
        val os = System.getProperty("os.name").lowercase()
        val windows = os.startsWith("windows")
        val mac = os.contains("mac")
        val name = if (windows) "codex.exe" else "codex"
        fun valid(file: Path): Boolean {
            if (!file.isAbsolute || !Files.isRegularFile(file) || Regex("\\.(js|cmd|bat|ps1)$", RegexOption.IGNORE_CASE).containsMatchIn(file.name)) return false
            if (!windows && !Files.isExecutable(file)) return false
            if (mac) {
                val header = Files.newInputStream(file).use { it.readNBytes(4096) }
                if (!machO(header, System.getProperty("os.arch"))) return false
            }
            return true
        }
        fun usable(file: Path) = runCatching { if (valid(file)) file else null }.getOrNull()
        fun find(root: Path): Path? {
            if (!root.isDirectory()) return null
            return runCatching { Files.walk(root, 9).use { paths -> paths.filter { it.fileName.toString() == name }.filter { usable(it) != null }.findFirst().orElse(null) } }.getOrNull()
        }
        if (configured.isNotBlank()) {
            val path = Path.of(configured)
            return usable(path) ?: throw BackendException("Codex 路径不可用：请选择有执行权限且匹配当前 IDE 架构的原生程序（不是 npm 脚本）。")
        }
        val home = Path.of(System.getProperty("user.home"))
        // Match the VS Code edition: an older npm CLI may fall back to a stale model catalog.
        val extensions = home.resolve(".vscode/extensions")
        val bundled = runCatching {
            Files.list(extensions).use { paths ->
                newestFirst(paths.filter { it.name.startsWith("openai.chatgpt-") }.toList())
            }
        }.getOrDefault(emptyList())
        for (extension in bundled) {
            find(extension.resolve("bin"))?.let { return it }
        }
        val dirs = (System.getenv("PATH") ?: "").split(java.io.File.pathSeparator)
            .mapNotNull { runCatching { Path.of(it.trim().removeSurrounding("\"")) }.getOrNull() }.toMutableList()
        dirs.add(home.resolve(".local/bin"))
        if (mac) dirs.addAll(listOf(Path.of("/opt/homebrew/bin"), Path.of("/usr/local/bin")))
        if (windows) System.getenv("APPDATA")?.let { dirs.add(Path.of(it).resolve("npm")) }
        for (dir in dirs.distinct().filter { it.isAbsolute }) {
            val direct = dir.resolve(name)
            usable(direct)?.let { return it }
            val roots = mutableListOf(dir.resolve("node_modules/@openai"), dir.resolve("../lib/node_modules/@openai").normalize())
            runCatching { direct.toRealPath().parent?.parent }.getOrNull()?.takeIf { it.name == "codex" && it.parent?.name == "@openai" }?.let { roots.add(it.parent) }
            for (root in roots) find(root)?.let { return it }
        }
        throw BackendException("未找到本机 Codex。请安装 Codex 原生程序，并在 Settings → Tools → LineSprout 配置路径。")
    }
}
