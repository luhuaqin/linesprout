package dev.linesprout

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.*
import java.awt.Component
import javax.swing.*

data class ConsentState(@Volatile var acceptedVersion: Int = 0)

@Service(Service.Level.APP)
@State(name = "LineSproutPrivacy", storages = [Storage("linesprout-privacy.xml", roamingType = RoamingType.DISABLED)])
class Consent : PersistentStateComponent<ConsentState> {
    @Volatile private var decision = ConsentState()
    override fun getState() = decision
    override fun loadState(state: ConsentState) { decision = state }
    val allowed get() = decision.acceptedVersion == POLICY_VERSION
    fun grant() { decision.acceptedVersion = POLICY_VERSION }
    fun revoke() { decision.acceptedVersion = 0 }

    // Ask again if the scope of data processing changes, independently of plugin updates.
    private companion object { const val POLICY_VERSION = 1 }
}

fun consent(): Consent = ApplicationManager.getApplication().getService(Consent::class.java)

internal fun privacyText(): String = checkNotNull(Consent::class.java.getResourceAsStream("/META-INF/linesprout-privacy.md"))
    .bufferedReader(Charsets.UTF_8).use { it.readText() }

internal fun showPolicy(parent: Component?) {
    val text = JTextArea(privacyText(), 22, 62).apply {
        isEditable = false
        lineWrap = true
        wrapStyleWord = true
        caretPosition = 0
    }
    JOptionPane.showMessageDialog(parent, JScrollPane(text), "LineSprout · 隐私政策 / Privacy", JOptionPane.PLAIN_MESSAGE)
}

internal fun askConsent(parent: Component? = null): Boolean {
    if (consent().allowed) return true
    val choices = arrayOf("暂不启用 / Cancel", "隐私政策 / Privacy", "同意并启用 / Agree")
    val notice = """
        LineSprout 通过本机 Codex 向 OpenAI 发送文件名、语言、光标附近代码、
        文件头和近期编辑。内容可能含个人信息或机密，请仅在获准时使用。
        对本机此 IDE 的所有受信任项目生效。默认停顿后自动请求，消耗账号额度。
        登录凭据由 Codex 存在本地文件中。可在 Settings → Tools → LineSprout 撤回。

        Codex sends the file name, language, nearby code, header and recent edits
        to OpenAI for suggestions. Only share data you have permission to send.
        Covers trusted projects in this IDE. Automatic requests are on by default
        and use your account quota. Codex stores credentials in a local file.
        Withdraw in Settings → Tools → LineSprout.
    """.trimIndent()
    while (true) {
        when (JOptionPane.showOptionDialog(parent, notice, "LineSprout · 数据授权 / Consent",
            JOptionPane.DEFAULT_OPTION, JOptionPane.QUESTION_MESSAGE, null, choices, choices.first())) {
            1 -> showPolicy(parent)
            2 -> { consent().grant(); return true }
            else -> return false
        }
    }
}
