package dev.linesprout

import com.intellij.ide.BrowserUtil
import com.intellij.ide.trustedProjects.TrustedProjects
import com.intellij.notification.NotificationGroupManager
import com.intellij.notification.NotificationType
import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ModalityState
import com.intellij.openapi.application.PathManager
import com.intellij.openapi.components.Service
import com.intellij.openapi.editor.EditorFactory
import com.intellij.openapi.editor.event.DocumentEvent
import com.intellij.openapi.editor.event.DocumentListener
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.project.ProjectManager
import com.intellij.openapi.startup.ProjectActivity
import com.intellij.openapi.wm.WindowManager
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.nio.file.Path
import java.time.LocalTime
import java.util.concurrent.ConcurrentLinkedDeque
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicBoolean

fun appService(): LineSproutService = ApplicationManager.getApplication().getService(LineSproutService::class.java)
@Service(Service.Level.APP)
class LineSproutService(private val scope: CoroutineScope) : Disposable {
    val backend = Backend(Path.of(PathManager.getConfigPath(), "linesprout"), executable = { Executable.resolve(settings().executable).toString() })
    val history = EditHistory()
    val log = ConcurrentLinkedDeque<String>()
    @Volatile var ready = false
    @Volatile var busy = false
    @Volatile var models = emptyList<Model>()
    @Volatile var status = if (consent().allowed) "待登录" else "待授权"
    private val firstProject = AtomicBoolean(true)
    private val operations = Mutex()
    private val requests = Mutex()
    @Volatile private var current: Job? = null
    @Volatile private var operation: Job? = null
    private val nextAutomatic = AtomicLong()
    private val nextErrorNotice = AtomicLong()
    init {
        EditorFactory.getInstance().eventMulticaster.addDocumentListener(object : DocumentListener {
            override fun documentChanged(event: DocumentEvent) {
                if (!ready || busy || !consent().allowed) return
                val file = FileDocumentManager.getInstance().getFile(event.document) ?: return
                if (Completion.sensitive(file.path)) return
                history.record(file.url, EditHint(event.document.getLineNumber(event.offset.coerceAtMost(event.document.textLength)) + 1,
                    event.newFragment.toString(), event.oldLength))
            }
        }, this)
    }
    fun updateStatus(value: String) {
        status = if (consent().allowed) value else "待授权"
        ApplicationManager.getApplication().invokeLater {
            ProjectManager.getInstance().openProjects.filterNot { it.isDisposed }.forEach {
                WindowManager.getInstance().getStatusBar(it)?.updateWidget("LineSprout")
            }
        }
    }
    fun record(message: String) {
        log.add("${LocalTime.now().withNano(0)} $message")
        while (log.size > 80) log.pollFirst()
    }
    fun notify(project: Project?, text: String, error: Boolean = false) {
        ApplicationManager.getApplication().invokeLater {
            if (project?.isDisposed == true) return@invokeLater
            NotificationGroupManager.getInstance().getNotificationGroup("LineSprout")
                .createNotification("LineSprout", text, if (error) NotificationType.WARNING else NotificationType.INFORMATION).notify(project)
        }
    }
    suspend fun refresh() {
        if (!consent().allowed) return
        backend.account()
        val available = backend.models()
        currentCoroutineContext().ensureActive()
        if (!consent().allowed) return
        models = available
        ready = true
        nextAutomatic.set(0)
        updateStatus(if (settings().automatic) "自动" else "手动")
    }
    fun task(project: Project?, onError: ((String) -> Unit)? = null, logout: Boolean = false, block: suspend LineSproutService.() -> Unit) {
        fun reportError(message: String) {
            if (onError != null) onError(message) else notify(project, message, true)
        }
        if (project == null || project.isDisposed || !TrustedProjects.isProjectTrusted(project)) {
            reportError("请先打开并信任项目，再连接 LineSprout。"); return
        }
        if (busy) { reportError("当前操作尚未完成，请稍后重试。"); return }
        if (!logout && !consent().allowed && (!ApplicationManager.getApplication().isDispatchThread || !askConsent())) {
            reportError("未授权，请在 LineSprout 设置中启用。"); return
        }
        operation = scope.launch(Dispatchers.IO) {
            operations.withLock {
                if (!logout && !consent().allowed) return@withLock
                busy = true
                try {
                    current?.cancelAndJoin()
                    if (logout || consent().allowed) block()
                }
                catch (_: TimeoutCancellationException) { updateStatus("超时"); reportError("操作超时，请检查网络、账号或 Codex 版本。") }
                catch (error: CancellationException) { onError?.invoke("登录已取消。"); throw error }
                catch (error: Exception) {
                    if (error is LoginRequired) ready = false
                    val message = if (error is BackendException || error is LoginRequired) error.message.orEmpty() else "操作失败，请检查本机 Codex 和 LineSprout 设置。"
                    record(message); updateStatus("需检查"); reportError(message)
                } finally { busy = false }
            }
        }
    }
    fun signIn(project: Project?, onResult: ((String) -> Unit)? = null) = task(project, onResult) {
        ready = false; history.clear(); updateStatus("等待登录")
        // Settings is modal. A non-modal callback would wait for the dialog to close.
        backend.login { url ->
            ApplicationManager.getApplication().invokeLater({ if (consent().allowed) BrowserUtil.browse(url) }, ModalityState.any())
        }
        refresh()
        onResult?.invoke("已登录 ChatGPT")
        notify(project, "ChatGPT 已登录。停顿输入或按 Ctrl+Alt+Space（Mac: Control+Option+Space）请求补全。")
    }
    fun signOut(project: Project?) = task(project, logout = true) {
        ready = false; history.clear(); models = emptyList()
        backend.logout(); updateStatus("待登录"); notify(project, "已退出 LineSprout 的独立账号登录。")
    }
    fun cancel() { operation?.cancel(); current?.cancel(); updateStatus(if (ready) "已取消" else "待登录") }
    fun revokeConsent() {
        consent().revoke()
        ready = false
        cancel()
        history.clear()
        models = emptyList()
        backend.close()
        updateStatus("待授权")
    }
    fun reconnect(project: Project) {
        if (!consent().allowed) {
            updateStatus("待授权")
            if (firstProject.getAndSet(false)) {
                notify(project, "补全已暂停。请前往 Settings → Tools → LineSprout 查看隐私政策并授权。已有账号无需重新登录。")
            }
            return
        }
        task(project) {
            try { refresh() }
            catch (_: LoginRequired) { ready = false; updateStatus("待登录") }
            catch (_: BackendException) { updateStatus("待配置") }
        }
    }
    fun configurationChanged(restart: Boolean) {
        current?.cancel()
        if (restart) { ready = false; backend.close(); models = emptyList() }
        updateStatus(if (!ready) "待连接" else if (settings().automatic) "自动" else "手动")
    }
    suspend fun generate(project: Project, source: SourceContext, language: String, filename: String, manual: Boolean): String {
        if (!consent().allowed) return ""
        val job = currentCoroutineContext()[Job]!!
        val previous = current
        current = job
        if (previous != job) previous?.cancelAndJoin()
        return try {
            requests.withLock {
                if (!consent().allowed || !ready || busy || project.isDisposed || !TrustedProjects.isProjectTrusted(project)) return@withLock ""
                val state = settings().copy()
                if (!manual) {
                    if (!state.automatic) return@withLock ""
                    delay(maxOf(state.debounceMs.toLong(), nextAutomatic.get() - System.currentTimeMillis()))
                    if (!settings().automatic) return@withLock ""
                }
                currentCoroutineContext().ensureActive()
                if (!consent().allowed || source.prefix.isBlank()) return@withLock ""
                val model = if (state.model.isBlank()) models.firstOrNull { it.default } ?: models.firstOrNull() else models.firstOrNull { it.id == state.model }
                if (model == null) throw BackendException("模型不可用，请运行 LineSprout: 选择补全模型。")
                val maxLines = if (manual) state.maxLines.coerceIn(1, 30) else minOf(3, state.maxLines.coerceAtLeast(1))
                nextAutomatic.set(System.currentTimeMillis() + state.minIntervalMs.coerceAtLeast(1000))
                updateStatus("补全中")
                val started = System.currentTimeMillis()
                val raw = backend.complete(Completion.prompt(source, language, filename, maxLines), model, state.timeoutMs.coerceIn(3000, 120000).toLong()) { consent().allowed }
                val text = Completion.parse(raw, source.suffix, maxLines)
                record("补全 ${System.currentTimeMillis() - started}ms；${text.length} 字符；模型 ${model.id}")
                updateStatus(if (text.isEmpty()) "暂无建议" else "Tab 接受")
                if (manual && text.isEmpty()) notify(project, "模型未返回可插入建议，请补充代码或说明后重试。")
                text
            }
        } catch (_: TimeoutCancellationException) {
            nextAutomatic.set(System.currentTimeMillis() + 30000)
            updateStatus("补全超时")
            if (manual) notify(project, "补全超时，可在 LineSprout 设置调整超时时间。", true)
            ""
        } catch (error: CancellationException) { throw error }
        catch (error: Exception) {
            if (error is LoginRequired) ready = false
            val message = if (error is BackendException || error is LoginRequired) error.message.orEmpty() else "补全失败，请检查账号、模型和 Codex 版本。"
            val now = System.currentTimeMillis()
            record(message); updateStatus("补全失败"); nextAutomatic.set(now + 30000)
            if (manual || now >= nextErrorNotice.get()) {
                nextErrorNotice.set(now + 300000)
                notify(project, message, true)
            }
            ""
        } finally { if (current == job) current = null }
    }
    override fun dispose() { cancel(); history.clear(); backend.close() }
}
class Startup : ProjectActivity {
    override suspend fun execute(project: Project) {
        if (!TrustedProjects.isProjectTrusted(project)) return
        appService().reconnect(project)
    }
}
