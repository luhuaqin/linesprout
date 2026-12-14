package dev.linesprout

import com.intellij.codeInsight.lookup.LookupManager
import com.intellij.ide.trustedProjects.TrustedProjects
import com.intellij.openapi.actionSystem.*
import com.intellij.openapi.actionSystem.ex.ActionUtil
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.options.ShowSettingsUtil
import com.intellij.openapi.project.DumbAware
import com.intellij.openapi.ui.Messages
import com.intellij.openapi.wm.*
import com.intellij.util.Consumer
import java.awt.event.MouseEvent
import javax.swing.*

abstract class PluginAction : AnAction(), DumbAware {
    override fun getActionUpdateThread() = ActionUpdateThread.BGT
    override fun update(e: AnActionEvent) { e.presentation.isEnabled = e.project != null }
}
class SignInAction : PluginAction() { override fun actionPerformed(e: AnActionEvent) { appService().signIn(e.project) } }
class SignOutAction : PluginAction() { override fun actionPerformed(e: AnActionEvent) { appService().signOut(e.project) } }
class CancelAction : PluginAction() { override fun actionPerformed(e: AnActionEvent) { appService().cancel() } }
class TriggerAction : PluginAction() {
    override fun actionPerformed(e: AnActionEvent) {
        val project = e.project ?: return
        val editor = e.getData(CommonDataKeys.EDITOR) ?: return
        val service = appService()
        if (!TrustedProjects.isProjectTrusted(project)) { service.notify(project, "请先信任当前项目。"); return }
        if (!consent().allowed) {
            if (askConsent()) {
                service.reconnect(project)
                service.notify(project, "已授权。请确认已登录后再次触发补全。")
            }
            return
        }
        if (!service.ready) { service.notify(project, "请先执行 LineSprout: 登录 ChatGPT 账号，或检查连接。"); return }
        if (service.busy) { service.notify(project, "请等待当前登录或账号操作完成。"); return }
        val file = e.getData(CommonDataKeys.VIRTUAL_FILE)
        if (file != null && Completion.sensitive(file.path)) { service.notify(project, "当前文件属于敏感文件，已排除补全。"); return }
        val action = ActionManager.getInstance().getAction("CallInlineCompletionAction")
        if (action == null) {
            service.notify(project, "此 IDE 未提供手动行内补全动作，请使用自动补全。", true)
            return
        }
        LookupManager.getActiveLookup(editor)?.hideLookup(true)
        editor.putUserData(MANUAL_REQUEST, System.currentTimeMillis())
        ActionUtil.invokeAction(action, e.dataContext, e.place, e.inputEvent, null)
    }
}
class ToggleAction : PluginAction() {
    override fun actionPerformed(e: AnActionEvent) {
        settings().automatic = !settings().automatic
        appService().configurationChanged(false)
        appService().notify(e.project, if (settings().automatic) "已开启自动补全。" else "已关闭自动补全，仍可手动触发。")
    }
}
class StatusAction : PluginAction() {
    override fun actionPerformed(e: AnActionEvent) {
        val project = e.project
        appService().task(project) {
            refresh()
            val limits = backend.limits().obj("rateLimits")
            val windows = listOf("primary", "secondary").mapNotNull { key ->
                limits?.obj(key)?.let { window -> "${window.get("windowDurationMins")?.asInt ?: 0} 分钟窗口已用 ${window.get("usedPercent")?.asDouble?.toInt() ?: 0}%" }
            }.joinToString("；")
            notify(project, "ChatGPT 连接正常。" + windows.ifEmpty { "暂无额度窗口信息。" })
        }
    }
}
class RestartAction : PluginAction() {
    override fun actionPerformed(e: AnActionEvent) {
        appService().task(e.project) { ready = false; backend.close(); refresh(); notify(e.project, "补全服务已重新连接。") }
    }
}
class ModelAction : PluginAction() {
    override fun actionPerformed(e: AnActionEvent) {
        val project = e.project
        appService().task(project) {
            refresh()
            val available = models.toList()
            ApplicationManager.getApplication().invokeLater {
                if (project?.isDisposed == true) return@invokeLater
                val labels = arrayOf("账号默认模型", *available.map { "${it.label} (${it.id})" }.toTypedArray())
                val selected = Messages.showChooseDialog(project, "选择补全模型", "LineSprout", null, labels, labels.first())
                if (selected >= 0) { settings().model = if (selected == 0) "" else available[selected - 1].id; configurationChanged(false) }
            }
        }
    }
}
class SettingsAction : PluginAction() {
    override fun actionPerformed(e: AnActionEvent) { ShowSettingsUtil.getInstance().showSettingsDialog(e.project, LineSproutConfigurable::class.java) }
}
class LogsAction : PluginAction() {
    override fun actionPerformed(e: AnActionEvent) {
        val text = appService().log.joinToString("\n").ifEmpty { "暂无日志。日志只记录状态、耗时、模型和字符数。" }
        val area = JTextArea(text, 20, 85).apply { isEditable = false }
        JOptionPane.showMessageDialog(null, JScrollPane(area), "LineSprout 日志", JOptionPane.INFORMATION_MESSAGE)
    }
}
class WidgetFactory : StatusBarWidgetFactory {
    override fun getId() = "LineSprout"
    override fun getDisplayName() = "LineSprout"
    override fun isAvailable(project: com.intellij.openapi.project.Project) = true
    override fun createWidget(project: com.intellij.openapi.project.Project) = Widget(project)
    override fun disposeWidget(widget: StatusBarWidget) { widget.dispose() }
    override fun canBeEnabledOn(statusBar: StatusBar) = true
}
class Widget(private val project: com.intellij.openapi.project.Project) : StatusBarWidget, StatusBarWidget.TextPresentation {
    override fun ID() = "LineSprout"
    override fun getPresentation() = this
    override fun getText() = "LineSprout ${appService().status}"
    override fun getAlignment() = 0.5f
    override fun getTooltipText() = "行内补全 · 点击打开设置；操作命令在 Tools → LineSprout"
    override fun getClickConsumer() = Consumer<MouseEvent> { ShowSettingsUtil.getInstance().showSettingsDialog(project, LineSproutConfigurable::class.java) }
    override fun install(statusBar: StatusBar) {}
    override fun dispose() {}
}
