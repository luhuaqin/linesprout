package dev.linesprout

import com.intellij.codeInsight.inline.completion.InlineCompletionProvider
import com.intellij.codeInsight.inline.completion.InlineCompletionRequest
import com.intellij.codeInsight.inline.completion.elements.InlineCompletionGrayTextElement
import kotlinx.coroutines.flow.single
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import com.intellij.ide.plugins.PluginManagerCore
import com.intellij.openapi.actionSystem.ActionManager
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ApplicationStarter
import com.intellij.openapi.extensions.PluginId
import java.nio.file.Files
import java.nio.file.Path
import com.intellij.codeInsight.inline.completion.InlineCompletionEvent
import com.intellij.codeInsight.inline.completion.TypingEvent
import com.intellij.ide.trustedProjects.TrustedProjects
import com.intellij.openapi.editor.EditorFactory
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.fileTypes.FileTypeManager
import com.intellij.openapi.project.ProjectManager
import com.intellij.testFramework.LightVirtualFile
import javax.swing.JButton
import javax.swing.JLabel
import javax.swing.JPanel
import javax.swing.JTextField
import kotlin.system.exitProcess

/** Registered only by smoke.py inside its isolated test sandbox. */
class SmokeStarter : ApplicationStarter {
    override val isHeadless = true
    override val requiredModality = ApplicationStarter.NOT_IN_EDT
    override fun main(args: List<String>) {
        try {
            check(PluginManagerCore.isLoaded(PluginId.getId("dev.linesprout.inline")))
            val provider = InlineCompletionProvider.EP_NAME.extensionList.filterIsInstance<InlineProvider>().single()
            val manager = ActionManager.getInstance()
            checkNotNull(manager.getAction("CallInlineCompletionAction"))
            for (id in listOf("SignIn", "Status", "Trigger", "Toggle", "Model", "Cancel", "Restart", "SignOut", "Settings", "Logs")) {
                checkNotNull(manager.getAction("LineSprout.$id"))
            }
            check(settings().contextChars == 6000)
            check(!appService().ready)
            check(!consent().allowed && appService().status == "待授权")
            val media = System.getProperty("linesprout.media")?.let { MarketMedia(Path.of(it)) }
            lateinit var request: InlineCompletionRequest
            ApplicationManager.getApplication().invokeAndWait {
                val configurable = LineSproutConfigurable()
                val page = configurable.createComponent()
                configurable.reset()
                check(!configurable.isModified)
                media?.settings(page)
                val rows = page.components.filterIsInstance<JPanel>()
                val login = rows.first().components.filterIsInstance<JButton>().single()
                val feedback = rows.first().components.filterIsInstance<JLabel>().single()
                check(login.text == "登录 ChatGPT 账号")
                val path = rows.flatMap { it.components.toList() }.filterIsInstance<JTextField>().first()
                path.text = "unsaved-codex-path"
                login.doClick(0)
                check(feedback.text.contains("Apply") && settings().executable.isEmpty())
                configurable.reset()
                login.doClick(0)
                check(login.isEnabled && feedback.text.contains("信任项目"))
                configurable.disposeUIResources()
                val project = ProjectManager.getInstance().defaultProject
                TrustedProjects.setProjectTrusted(project, true)
                val prefix = "public class Employee {\n    private Long id;\n    private String name;\n\n    @Schema(description = \"职称\")\n    private "
                val file = LightVirtualFile("LineSproutSmoke.java", FileTypeManager.getInstance().getFileTypeByExtension("java"), prefix + "\n}")
                val document = checkNotNull(FileDocumentManager.getInstance().getDocument(file))
                val factory = EditorFactory.getInstance()
                val editor = factory.createEditor(document, project, file, false)
                val typing = TypingEvent.OneSymbol(' ', prefix.lastIndex)
                editor.caretModel.moveToOffset(prefix.length)
                val event = InlineCompletionEvent.DocumentChange(typing, editor)
                request = checkNotNull(event.toRequest())
                check(request.endOffset == prefix.length && request.endOffset > request.startOffset)
                appService().ready = true
                check(!provider.isEnabled(event))
                editor.putUserData(MANUAL_REQUEST, System.currentTimeMillis())
                check(!provider.isEnabled(event))
                editor.putUserData(MANUAL_REQUEST, null)
                consent().grant()
                check(provider.isEnabled(event)) { "Typing event must enable automatic completion" }
                settings().automatic = false
                check(!provider.isEnabled(event))
                editor.putUserData(MANUAL_REQUEST, System.currentTimeMillis())
                check(provider.isEnabled(event)) { "Manual completion must work with automatic mode off" }
                editor.putUserData(MANUAL_REQUEST, null)
                settings().automatic = true
            }
            val fake = FakeProcess().apply { completion = "String title;" }
            try {
                Rpc(fake).use { client ->
                    // Replace only the sandbox's transport. Exercise the registered provider and real service.
                    Backend::class.java.getDeclaredField("rpc").apply {
                        isAccessible = true
                        set(appService().backend, client)
                    }
                    runBlocking {
                        withTimeout(8000) {
                            appService().refresh()
                            val element = provider.getSuggestion(request).getVariants().single().elements.single()
                            check(element is InlineCompletionGrayTextElement && element.text == fake.completion)
                            check(fake.count("turn/start") == 1)
                            ApplicationManager.getApplication().invokeAndWait {
                                media?.example(request, element)
                                val page = LineSproutConfigurable()
                                val buttons = page.createComponent().components.filterIsInstance<JPanel>()
                                    .flatMap { it.components.filterIsInstance<JButton>() }
                                buttons.single { it.text.startsWith("撤回授权") }.doClick(0)
                                check(buttons.any { it.text.startsWith("授权使用") })
                                page.disposeUIResources()
                            }
                            check(!consent().allowed && !appService().ready && fake.killed)
                            val blocked = provider.getSuggestion(request).getVariants().single().elements
                            check(blocked.toList().isEmpty() && fake.count("turn/start") == 1)
                        }
                    }
                }
            } finally {
                ApplicationManager.getApplication().invokeAndWait {
                    appService().ready = false
                    EditorFactory.getInstance().releaseEditor(request.editor)
                }
            }
            Files.writeString(Path.of(System.getProperty("linesprout.smoke.result")), "PASS plugin, 10 actions, services, settings login, project guards, consent, withdrawal, typing/manual events and Java gray text from simulated Codex\n")
            println("LINESPROUT_SMOKE_OK")
            exitProcess(0)
        } catch (error: Throwable) {
            error.printStackTrace()
            exitProcess(1)
        }
    }
}
