package dev.linesprout

import com.intellij.ide.DataManager
import com.intellij.openapi.actionSystem.CommonDataKeys
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ModalityState
import com.intellij.openapi.components.*
import com.intellij.openapi.options.Configurable
import com.intellij.openapi.project.ProjectManager
import java.awt.Dimension
import java.awt.FlowLayout
import javax.swing.*

data class Preferences(
    var automatic: Boolean = true,
    var debounceMs: Int = 400,
    var minIntervalMs: Int = 1000,
    var timeoutMs: Int = 20000,
    var contextChars: Int = 6000,
    var maxLines: Int = 8,
    var executable: String = "",
    var model: String = ""
)
@Service(Service.Level.APP)
@State(name = "LineSprout", storages = [Storage("linesprout.xml")])
class Settings : PersistentStateComponent<Preferences> {
    private var preferences = Preferences()
    override fun getState() = preferences
    override fun loadState(state: Preferences) { preferences = state }
}
fun settings(): Preferences = ApplicationManager.getApplication().getService(Settings::class.java).state

class LineSproutConfigurable : Configurable {
    private var panel: JPanel? = null
    private val automatic = JCheckBox("停顿后自动请求补全（使用 ChatGPT 账号额度）")
    private val executable = JTextField(28)
    private val model = JTextField(30)
    private val debounce = JSpinner(SpinnerNumberModel(400, 300, 10000, 100))
    private val interval = JSpinner(SpinnerNumberModel(1000, 1000, 60000, 500))
    private val timeout = JSpinner(SpinnerNumberModel(20000, 3000, 120000, 1000))
    private val context = JSpinner(SpinnerNumberModel(6000, 1000, 20000, 500))
    private val lines = JSpinner(SpinnerNumberModel(8, 1, 30, 1))
    override fun getDisplayName() = "LineSprout"
    override fun createComponent(): JComponent {
        return JPanel().also { root ->
            root.layout = BoxLayout(root, BoxLayout.Y_AXIS)
            fun row(vararg components: JComponent) {
                root.add(JPanel(FlowLayout(FlowLayout.LEFT, 6, 5)).apply {
                    alignmentX = 0f
                    components.forEach { add(it) }
                    maximumSize = Dimension(Int.MAX_VALUE, preferredSize.height)
                })
            }
            val service = appService()
            val login = JButton("登录 ChatGPT 账号")
            val account = JLabel(if (service.ready) "已登录" else "待登录")
            fun project() = CommonDataKeys.PROJECT.getData(DataManager.getInstance().getDataContext(root))
                ?: ProjectManager.getInstance().openProjects.singleOrNull()
            val privacy = JButton("隐私政策 / Privacy").apply { addActionListener { showPolicy(root) } }
            val permission = JButton()
            fun syncPermission() {
                permission.text = if (consent().allowed) "撤回授权 / Withdraw" else "授权使用 / Enable"
            }
            syncPermission()
            permission.addActionListener {
                if (consent().allowed) {
                    service.revokeConsent()
                    account.text = "已停用补全，登录凭据仍保留。"
                } else if (askConsent(root)) {
                    project()?.let { service.reconnect(it) }
                    account.text = "已授权，可登录或检查连接。"
                }
                syncPermission()
            }
            login.addActionListener {
                if (executable.text.trim() != settings().executable) {
                    account.text = "程序路径已更改，请先点击 Apply（应用）再登录。"
                    return@addActionListener
                }
                login.isEnabled = false
                account.text = "请在浏览器中完成登录…"
                service.signIn(project()) { result ->
                    val showResult = Runnable {
                        if (panel === root) {
                            account.text = result
                            login.isEnabled = true
                        }
                    }
                    val app = ApplicationManager.getApplication()
                    if (app.isDispatchThread) showResult.run()
                    else app.invokeLater(showResult, ModalityState.any())
                }
                syncPermission()
            }
            row(login, account)
            row(permission, privacy, JLabel("授权变更立即生效"))
            row(automatic)
            fun row(label: String, component: JComponent) = row(JLabel(label), component)
            row("Codex 原生程序路径（留空自动查找）", executable)
            row("模型 ID（留空使用账号默认）", model)
            row("输入停止等待（ms）", debounce); row("自动请求间隔（ms）", interval)
            row("请求超时（ms）", timeout); row("上下文字符预算", context); row("手动建议最大行数", lines)
            row(JLabel("<html>自动建议最多 3 行，使用账号额度，无需 API Key。<br>仅发送当前文件有限片段和近期编辑。<br>文件凭据位于 IDE 配置目录下的 linesprout/codex-home，请勿分享。</html>"))
            root.add(Box.createVerticalGlue())
            panel = root; reset()
        }
    }
    private fun value() = Preferences(automatic.isSelected, (debounce.value as Number).toInt(),
        (interval.value as Number).toInt(), (timeout.value as Number).toInt(), (context.value as Number).toInt(),
        (lines.value as Number).toInt(), executable.text.trim(), model.text.trim())
    override fun isModified() = panel != null && value() != settings()
    override fun apply() {
        val oldExecutable = settings().executable
        ApplicationManager.getApplication().getService(Settings::class.java).loadState(value())
        appService().configurationChanged(oldExecutable != settings().executable)
    }
    override fun reset() {
        val state = settings()
        automatic.isSelected = state.automatic; executable.text = state.executable; model.text = state.model
        debounce.value = state.debounceMs.coerceIn(300, 10000); interval.value = state.minIntervalMs.coerceIn(1000, 60000)
        timeout.value = state.timeoutMs.coerceIn(3000, 120000); context.value = state.contextChars.coerceIn(1000, 20000)
        lines.value = state.maxLines.coerceIn(1, 30)
    }
    override fun disposeUIResources() { panel = null }
}
