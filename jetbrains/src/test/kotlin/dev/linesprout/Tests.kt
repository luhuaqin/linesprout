package dev.linesprout

import com.google.gson.JsonObject
import com.google.gson.JsonParser
import kotlinx.coroutines.*
import java.io.*
import java.nio.file.Files
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.concurrent.thread

class FakeProcess(var accountType: String = "chatgpt", var stall: Boolean = false, var confirm: Boolean = true) : Process() {
    var agentConfigError: String? = null
    var completion = "return 1;"
    val calls = CopyOnWriteArrayList<JsonObject>()
    val input = PipedInputStream(65536)
    private val server = PipedOutputStream(input).bufferedWriter()
    private val requests = PipedInputStream(65536)
    private val output = PipedOutputStream(requests)
    @Volatile var killed = false
    init {
        thread(isDaemon = true, name = "LineSprout-fake-backend") {
            runCatching {
                requests.bufferedReader().useLines { lines -> lines.forEach { line ->
                    val request = JsonParser.parseString(line).asJsonObject
                    calls.add(request)
                    val method = request.str("method")
                    if (!request.has("id") || method.isEmpty()) return@forEach
                    if (method == "thread/start" && agentConfigError != null && request.obj("params")?.obj("config")?.has("agents") == true) {
                        send(json("id" to request.get("id"), "error" to json("code" to -32600, "message" to agentConfigError)))
                        return@forEach
                    }
                    val result = when (method) {
                        "account/read" -> json("account" to mapOf("type" to accountType))
                        "account/login/start" -> {
                            send(json("method" to "account/login/completed", "params" to mapOf("loginId" to "login-1", "success" to true)))
                            json("loginId" to "login-1", "authUrl" to "https://auth.openai.com/example")
                        }
                        "account/logout" -> { accountType = "none"; JsonObject() }
                        "model/list" -> json("data" to listOf(mapOf("model" to "test-model", "displayName" to "Test", "isDefault" to true,
                            "supportedReasoningEfforts" to listOf(mapOf("reasoningEffort" to "low")))), "nextCursor" to null)
                        "thread/start" -> json("thread" to mapOf("id" to "thread-1"))
                        "turn/start" -> {
                            send(json("method" to "turn/started", "params" to mapOf("threadId" to "thread-1", "turn" to mapOf("id" to "turn-1"))))
                            if (!stall) {
                                send(json("method" to "item/completed", "params" to mapOf("threadId" to "other-thread", "item" to mapOf("type" to "agentMessage", "text" to "WRONG"))))
                            send(json("method" to "item/completed", "params" to mapOf("threadId" to "thread-1", "item" to mapOf("type" to "agentMessage", "text" to json("completion" to completion).toString()))))
                                finished("completed")
                            }
                            json("turn" to mapOf("id" to "turn-1"))
                        }
                        "turn/interrupt" -> { if (confirm) finished("interrupted"); JsonObject() }
                        "test/error" -> { send(json("id" to request.get("id"), "error" to mapOf("code" to -1, "message" to "PRIVATE-RAW-DATA"))); return@forEach }
                        else -> JsonObject()
                    }
                    send(json("id" to request.get("id"), "result" to result))
                } }
            }
        }
    }
    @Synchronized fun send(data: JsonObject) { server.write(data.toString()); server.newLine(); server.flush() }
    fun finished(status: String) = send(json("method" to "turn/completed", "params" to mapOf("threadId" to "thread-1", "turn" to mapOf("status" to status, "items" to emptyList<String>()))))
    fun count(method: String) = calls.count { it.str("method") == method }
    override fun getOutputStream(): OutputStream = output
    override fun getInputStream(): InputStream = input
    override fun getErrorStream(): InputStream = ByteArrayInputStream(byteArrayOf())
    override fun waitFor(): Int = 0
    override fun exitValue(): Int = if (killed) 0 else throw IllegalThreadStateException()
    override fun destroy() { killed = true; runCatching { output.close() }; runCatching { server.close() }; runCatching { input.close() }; runCatching { requests.close() } }
}
object Tests {
    @JvmStatic fun main(args: Array<String>) = runBlocking {
        var passed = 0
        suspend fun test(name: String, block: suspend () -> Unit) {
            withTimeout(6000) { block() }; passed++; println("PASS $name")
        }
        suspend fun backend(fake: FakeProcess, block: suspend (Backend) -> Unit) {
            val storage = Files.createTempDirectory("linesprout-jb-test-")
            val service = Backend(storage, { "/synthetic/codex" }, { builder ->
                check(builder.environment()["CODEX_HOME"] == storage.resolve("codex-home").toString())
                check(!builder.environment().containsKey("OPENAI_API_KEY"))
                check(builder.directory().toPath() == storage.resolve("empty-workspace"))
                fake
            })
            try { block(service) } finally { service.close(); storage.toFile().deleteRecursively() }
        }
        val model = Model("test-model", "Test", "low", true)
        test("consent defaults off, checks the policy version and persists revocation") {
            val first = Consent()
            check(!first.allowed && privacyText().contains("huaqinlu69@gmail.com"))
            first.grant()
            val restored = Consent()
            restored.loadState(first.getState().copy())
            check(restored.allowed)
            restored.revoke()
            check(!restored.allowed && restored.getState().acceptedVersion == 0)
            restored.loadState(ConsentState(999))
            check(!restored.allowed)
        }
        test("consent withdrawn after creating a thread prevents the model turn") {
            val fake = FakeProcess()
            backend(fake) { service ->
                val result = runCatching {
                    service.complete("synthetic", model, 1000) { fake.count("thread/start") == 0 }
                }
                check(result.exceptionOrNull() is CancellationException)
                check(fake.count("thread/start") == 1 && fake.count("turn/start") == 0)
            }
        }
        test("secret files are excluded on Windows and macOS") {
            listOf("C:\\repo\\.env.local", "/repo/.aws/config", "/repo/auth.json", "/repo/id_ed25519", "/repo/client.key").forEach { check(Completion.sensitive(it)) }
            check(!Completion.sensitive("/repo/src/User.java"))
        }
        test("context budget and edit history remain bounded and isolated") {
            val history = EditHistory()
            repeat(7) { history.record("file-$it", EditHint(1, "x".repeat(300), 0, 1000)) }
            check(history.get("file-0", 1001).isEmpty())
            check(history.get("file-6", 1001).single().inserted.length == 160)
            check(history.get("file-6", 47000).isEmpty())
            val context = Completion.context("x".repeat(20000), 15000, 1000, history.get("file-6", 1001))
            check(context.prefix.length + context.suffix.length + context.fileHeader.length + context.recentEdits.sumOf { it.inserted.length } <= 1000)
            check(!Completion.prompt(context, "JAVA", "C:\\repo\\User.java", 3).contains("C:\\repo"))
        }
        test("completion parsing removes duplicate suffix and rejects malformed output") {
            check(Completion.parse("{\"completion\":\"return 1;\\n}\"}", "\n}", 8) == "return 1;")
            check(Completion.parse("not JSON", "", 8).isEmpty())
            check(Completion.parse("{\"completion\":123}", "", 8).isEmpty())
        }
        test("ChatGPT completion is isolated, handles early notifications and unsubscribes") {
            val fake = FakeProcess()
            backend(fake) {
                check(it.complete("synthetic code", model, 1000) == "{\"completion\":\"return 1;\"}")
                check(fake.count("thread/unsubscribe") == 1)
                val params = fake.calls.first { it.str("method") == "thread/start" }.obj("params")!!
                check(params.get("ephemeral").asBoolean)
                check(params.str("sandbox") == "read-only")
            }
        }
        test("API-key accounts cannot start generation") {
            val fake = FakeProcess(accountType = "apiKey")
            backend(fake) {
                val error = runCatching { it.complete("synthetic", model, 1000) }.exceptionOrNull()
                check(error is LoginRequired)
                check(fake.count("thread/start") == 0)
            }
        }
        test("legacy Codex retries only rejected thread creation and remembers the supported config") {
            val fake = FakeProcess().apply {
                agentConfigError = "failed to load configuration: invalid type: boolean `false`, expected struct AgentRoleToml\nin `agents`"
            }
            backend(fake) { service ->
                repeat(2) { check(service.complete("synthetic", model, 1500).contains("return 1;")) }
                val starts = fake.calls.filter { it.str("method") == "thread/start" }.map { it.obj("params")!! }
                check(starts.size == 3 && fake.count("turn/start") == 2)
                check(starts.first().obj("config")!!.obj("agents")!!.get("enabled").asBoolean == false)
                check(starts.drop(1).all { !it.obj("config")!!.has("agents") })
                check(starts.all { it.str("sandbox") == "read-only" && it.get("ephemeral").asBoolean })
            }
        }
        test("unrelated configuration errors stay private and never retry") {
            val fake = FakeProcess().apply { agentConfigError = "failed to load configuration: PRIVATE-RAW-DATA" }
            backend(fake) { service ->
                val error = runCatching { service.complete("synthetic", model, 1500) }.exceptionOrNull()
                check(error is BackendException && !error.message.orEmpty().contains("PRIVATE-RAW-DATA"))
                check(fake.count("thread/start") == 1 && fake.count("turn/start") == 0)
            }
        }
        test("cancellation interrupts and reuses the same process") {
            val fake = FakeProcess(stall = true)
            backend(fake) { service ->
                val request = launch { service.complete("synthetic", model, 3000) }
                while (fake.count("turn/start") == 0) delay(2)
                request.cancelAndJoin()
                check(fake.count("turn/interrupt") == 1)
                check(!fake.killed)
                fake.stall = false
                check(service.complete("next synthetic", model, 1000).contains("return 1;"))
                check(fake.count("initialize") == 1)
            }
        }
        test("unconfirmed interruption kills the backend within a bounded time") {
            val fake = FakeProcess(stall = true, confirm = false)
            backend(fake) { service ->
                check(runCatching { service.complete("synthetic", model, 60) }.exceptionOrNull() is TimeoutCancellationException)
                check(fake.killed)
            }
        }
        test("login, model selection and logout use the independent backend") {
            val fake = FakeProcess()
            backend(fake) { service ->
                var opened = ""
                service.login { opened = it }
                check(opened.startsWith("https://auth.openai.com/"))
                check(service.models().single() == model)
                service.logout()
                check(fake.count("account/logout") == 1 && fake.killed)
            }
        }
        test("raw backend errors are sanitized") {
            val fake = FakeProcess()
            val rpc = Rpc(fake)
            try {
                val error = runCatching { rpc.request("test/error") }.exceptionOrNull()!!
                check(!error.message.orEmpty().contains("PRIVATE-RAW-DATA"))
            } finally { rpc.close() }
        }
        test("server tool approvals are refused") {
            val fake = FakeProcess()
            val rpc = Rpc(fake)
            try {
                fake.send(json("id" to 777, "method" to "item/commandExecution/requestApproval", "params" to emptyMap<String, String>()))
                while (fake.calls.none { it.get("id")?.asInt == 777 }) delay(2)
                check(fake.calls.first { it.get("id")?.asInt == 777 }.obj("result")?.str("decision") == "decline")
            } finally { rpc.close() }
        }
        test("extension discovery orders numeric versions and skips unrelated folders") {
            val versions = listOf("26.1123.92249", "26.1123.101703", "26.910.12000", "26.1209.21055")
                .map { java.nio.file.Path.of("openai.chatgpt-$it-win32-x64") }
            val ordered = Executable.newestFirst(versions + listOf(java.nio.file.Path.of("openai.chatgpt-temp")))
            check(ordered == listOf(versions[3], versions[1], versions[0], versions[2]))
        }
        test("Mach-O architecture selection rejects wrong CPU and scripts") {
            val header = java.nio.ByteBuffer.allocate(32).order(java.nio.ByteOrder.LITTLE_ENDIAN).putInt(0xfeedfacf.toInt()).putInt(0x0100000c).array()
            check(Executable.machO(header, "arm64"))
            check(!Executable.machO(header, "x64"))
            check(!Executable.machO("#!/usr/bin/env node".toByteArray(), "arm64"))
        }
        println("PASS $passed/$passed tests")
    }
}
