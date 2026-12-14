package dev.linesprout

import com.intellij.codeInsight.inline.completion.*
import com.intellij.codeInsight.inline.completion.elements.InlineCompletionGrayTextElement
import com.intellij.codeInsight.inline.completion.suggestion.InlineCompletionSingleSuggestion
import com.intellij.codeInsight.inline.completion.suggestion.InlineCompletionSuggestion
import com.intellij.ide.trustedProjects.TrustedProjects
import com.intellij.openapi.application.readAction
import com.intellij.openapi.util.Key

val MANUAL_REQUEST = Key.create<Long>("linesprout.manual.request")
class InlineProvider : InlineCompletionProvider {
    override val id = InlineCompletionProviderID("dev.linesprout.inline")
    override fun isEnabled(event: InlineCompletionEvent): Boolean {
        val service = appService()
        if (!consent().allowed || !service.ready || service.busy) return false
        val request = event.toRequest() ?: return false
        val project = request.editor.project ?: return false
        if (!TrustedProjects.isProjectTrusted(project) || request.editor.isViewer || !request.document.isWritable || request.editor.selectionModel.hasSelection()) return false
        if (Completion.sensitive(request.file.virtualFile?.path ?: request.file.name)) return false
        if (request.file.fileType.name.uppercase() in setOf("PLAIN_TEXT", "LOG", "GIT COMMIT MESSAGE")) return false
        val manual = request.editor.getUserData(MANUAL_REQUEST)?.let { System.currentTimeMillis() - it < 2000 } == true
        return manual || settings().automatic
    }
    override suspend fun getSuggestion(request: InlineCompletionRequest): InlineCompletionSuggestion =
        InlineCompletionSingleSuggestion.build {
            val snapshot = readAction {
                if (!consent().allowed) return@readAction null
                val project = request.editor.project ?: return@readAction null
                if (project.isDisposed || request.editor.isDisposed || !TrustedProjects.isProjectTrusted(project)) return@readAction null
                val manual = request.editor.getUserData(MANUAL_REQUEST)?.let { System.currentTimeMillis() - it < 2000 } == true
                request.editor.putUserData(MANUAL_REQUEST, null)
                val uri = request.file.virtualFile?.url ?: request.file.name
                // DocumentChange spans the newly typed text; insertion starts at its end.
                val source = Completion.context(request.document.text, request.endOffset, settings().contextChars, appService().history.get(uri))
                Snapshot(project, source, request.document.modificationStamp, request.file.language.id,
                    request.file.virtualFile?.path ?: request.file.name, manual)
            } ?: return@build
            val text = appService().generate(snapshot.project, snapshot.source, snapshot.language, snapshot.filename, snapshot.manual)
            val current = readAction {
                !request.editor.isDisposed && !snapshot.project.isDisposed &&
                    request.document.modificationStamp == snapshot.stamp && request.editor.caretModel.offset == request.endOffset &&
                    TrustedProjects.isProjectTrusted(snapshot.project)
            }
            if (current && consent().allowed && text.isNotEmpty()) emit(InlineCompletionGrayTextElement(text))
        }
    private data class Snapshot(val project: com.intellij.openapi.project.Project, val source: SourceContext,
        val stamp: Long, val language: String, val filename: String, val manual: Boolean)
}
