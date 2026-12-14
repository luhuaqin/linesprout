package dev.linesprout

import com.google.gson.Gson
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeout
import java.io.Closeable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicLong
import kotlin.concurrent.thread

internal val gson = Gson()
internal fun json(vararg fields: Pair<String, Any?>): JsonObject = gson.toJsonTree(mapOf(*fields)).asJsonObject
internal fun JsonObject.obj(key: String) = get(key)?.takeIf { it.isJsonObject }?.asJsonObject
internal fun JsonObject.str(key: String) = get(key)?.takeIf { it.isJsonPrimitive }?.asString.orEmpty()
class BackendException(message: String) : Exception(message)
internal class LegacyAgentConfig : Exception()
class LoginRequired : Exception("请执行 LineSprout: 登录 ChatGPT 账号。此插件不使用 API Key。")

class Rpc(private val process: Process) : Closeable {
    private val pending = ConcurrentHashMap<Long, CompletableDeferred<JsonObject>>()
    private val listeners = CopyOnWriteArrayList<(String, JsonObject) -> Unit>()
    private val sequence = AtomicLong()
    private val writer = process.outputStream.bufferedWriter(Charsets.UTF_8)
    @Volatile var closed = false
        private set
    init {
        thread(name = "LineSprout-rpc", isDaemon = true) {
            try {
                process.inputStream.bufferedReader(Charsets.UTF_8).useLines { lines -> lines.forEach(::receive) }
            } catch (_: Exception) { } finally { close() }
        }
        // Upstream stderr can contain source or authentication details; drain without logging it.
        thread(name = "LineSprout-stderr", isDaemon = true) {
            runCatching { process.errorStream.use { stream -> val data = ByteArray(4096); while (stream.read(data) >= 0) Unit } }
        }
    }
    @Synchronized fun send(message: JsonObject) {
        if (closed) throw BackendException("Codex 服务未连接。")
        try { writer.write(message.toString()); writer.newLine(); writer.flush() }
        catch (_: Exception) { close(); throw BackendException("Codex 通信管道已关闭。") }
    }
    suspend fun request(method: String, params: JsonObject = JsonObject(), timeout: Long = 15000): JsonObject {
        val id = sequence.incrementAndGet()
        val result = CompletableDeferred<JsonObject>()
        pending[id] = result
        try {
            send(json("id" to id, "method" to method, "params" to params))
            return withTimeout(timeout) { result.await() }
        } finally { pending.remove(id) }
    }
    fun listen(callback: (String, JsonObject) -> Unit): Closeable {
        listeners.add(callback)
        return Closeable { listeners.remove(callback) }
    }
    private fun receive(line: String) {
        val message = runCatching { JsonParser.parseString(line).asJsonObject }.getOrNull() ?: return
        val method = message.str("method")
        if (method.isNotEmpty() && message.has("id")) {
            val result = when (method) {
                "item/commandExecution/requestApproval", "item/fileChange/requestApproval" -> json("decision" to "decline")
                "item/permissions/requestApproval" -> json("permissions" to emptyMap<String, String>(), "scope" to "turn")
                "item/tool/requestUserInput" -> json("answers" to emptyMap<String, String>())
                "item/tool/call" -> json("contentItems" to listOf(mapOf("type" to "inputText", "text" to "Tools are disabled.")), "success" to false)
                else -> null
            }
            val reply = JsonObject().apply {
                add("id", message.get("id"))
                if (result != null) add("result", result)
                else add("error", json("code" to -32601, "message" to "Unsupported by completion client"))
            }
            runCatching { send(reply) }
        } else if (message.has("id")) {
            val id = runCatching { message.get("id").asLong }.getOrNull() ?: return
            val result = pending.remove(id) ?: return
            if (message.has("error")) {
                val error = message.obj("error")
                val detail = error?.str("message").orEmpty()
                val failure = when {
                    error?.str("code") == "-32600" && detail.contains("AgentRoleToml") &&
                        detail.contains("in `agents`") -> LegacyAgentConfig()
                    detail.contains("failed to load configuration", ignoreCase = true) ->
                        BackendException("Codex 无法加载补全配置，请更新 LineSprout 或检查 Codex 版本。")
                    else -> BackendException("Codex 请求失败，请检查账号、版本或模型设置。")
                }
                result.completeExceptionally(failure)
            }
            else result.complete(message.obj("result") ?: JsonObject())
        } else if (method.isNotEmpty()) {
            for (listener in listeners) runCatching { listener(method, message.obj("params") ?: JsonObject()) }
        }
    }
    @Synchronized override fun close() {
        if (closed) return
        closed = true
        pending.values.forEach { it.completeExceptionally(BackendException("Codex 服务已关闭。")) }
        pending.clear()
        listeners.forEach { runCatching { it("linesprout/closed", JsonObject()) } }
        listeners.clear()
        process.destroy()
    }
}
