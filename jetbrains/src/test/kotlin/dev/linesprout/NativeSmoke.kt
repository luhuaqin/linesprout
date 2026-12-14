package dev.linesprout

import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import java.nio.file.Files
import java.nio.file.Path

/** Uses a fresh profile, never signs in and stops before sending any model input. */
object NativeSmoke {
    @JvmStatic fun main(args: Array<String>) = runBlocking {
        for (binary in args) {
            val temp = Files.createTempDirectory(Path.of("build"), "native-smoke-").toAbsolutePath()
            Backend(temp, { Executable.resolve(binary).toString() }).use { backend ->
                withTimeout(30000) {
                    val client = backend.start()
                    val config = checkNotNull(client.request("config/read").obj("config"))
                    check(config.str("forced_login_method") == "chatgpt")
                    check(config.obj("features")?.get("shell_tool")?.asBoolean == false)
                    val listed = client.request("model/list", json("limit" to 100)).getAsJsonArray("data")
                    val id = listed.first { it.asJsonObject.get("isDefault").asBoolean }.asJsonObject.str("model")
                    repeat(2) {
                        val response = backend.startThread(client, Model(id, id, "low", true))
                        val thread = checkNotNull(response.obj("thread")).str("id")
                        check(thread.isNotEmpty())
                        client.request("thread/unsubscribe", json("threadId" to thread))
                    }
                    println("PASS real Codex config, model/list, two ephemeral threads and unsubscribe")
                }
            }
        }
    }
}
