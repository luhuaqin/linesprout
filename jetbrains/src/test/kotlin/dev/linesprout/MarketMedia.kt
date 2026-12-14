package dev.linesprout

import com.intellij.codeInsight.inline.completion.InlineCompletionRequest
import com.intellij.codeInsight.inline.completion.elements.InlineCompletionGrayTextElement
import com.intellij.openapi.actionSystem.ActionManager
import com.intellij.openapi.util.Disposer
import java.awt.*
import java.awt.image.BufferedImage
import java.nio.file.Files
import java.nio.file.Path
import javax.imageio.ImageIO
import javax.swing.*

/** Optional, rendered on the EDT inside the isolated IDE using synthetic data. */
internal class MarketMedia(private val directory: Path) {
    private val ink = Color(0x102f2a)
    private val accent = Color(0x086552)

    private fun layout(c: Component) {
        if (c is Container) {
            c.doLayout()
            c.components.forEach(::layout)
        }
    }
    private fun card(number: Int, title: String, note: String, component: JComponent, w: Int, h: Int) {
        val image = BufferedImage(1600, 1000, BufferedImage.TYPE_INT_RGB)
        val g = image.createGraphics()
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON)
        g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON)
        g.color = Color(0xeff5f1)
        g.fillRect(0, 0, 1600, 1000)
        g.color = accent
        g.font = Font("Segoe UI", Font.BOLD, 28)
        g.drawString("LineSprout   /   0$number", 84, 80)
        g.color = ink
        g.font = Font("Segoe UI", Font.BOLD, 60)
        g.drawString(title, 80, 162)
        g.font = Font("Segoe UI", Font.PLAIN, 30)
        g.drawString(note, 84, 222)
        g.color = component.background ?: Color.WHITE
        g.fillRoundRect(80, 274, 1440, 650, 36, 36)
        component.setSize(w, h)
        layout(component)
        // Font metrics can differ at print scale, especially for CJK fallback fonts.
        for (row in component.components.filterIsInstance<JPanel>()) {
            var padding = 0
            for (child in row.components) {
                val extra = if (child is JLabel || child is JCheckBox) 28 else 0
                child.setBounds(child.x + padding, child.y, child.width + extra, child.height)
                padding += extra
            }
        }
        val scale = minOf(1320.0 / w, 586.0 / h)
        g.translate(800 - w * scale / 2, 599 - h * scale / 2)
        g.scale(scale, scale)
        g.clipRect(0, 0, w, h)
        component.printAll(g)
        g.dispose()
        Files.createDirectories(directory)
        ImageIO.write(image, "png", directory.resolve("linesprout-0$number.png").toFile())
    }

    fun settings(component: JComponent) {
        card(2, "Review privacy before signing in", "Settings  /  Tools  /  LineSprout     ·     Read the policy offline. Opt in to enable suggestions.",
            component, maxOf(component.preferredSize.width, 650), component.preferredSize.height)
    }

    fun example(request: InlineCompletionRequest, element: InlineCompletionGrayTextElement) {
        val editor = request.editor
        val preview = element.toPresentable()
        try {
            preview.render(editor, request.endOffset)
            card(1, "Complete a Java field inline", "Simulated suggestion in the IDE     ·     Tab to accept     /     Esc to dismiss",
                editor.component, 545, 210)
        } finally { Disposer.dispose(preview) }
        val manager = ActionManager.getInstance()
        val menu = JPanel(GridLayout(0, 2, 20, 8))
        val translations = listOf("Sign in with ChatGPT", "Check connection and quota", "Suggest now", "Toggle automatic suggestions",
            "Select model", "Cancel current operation", "Restart completion service", "Sign out", "Settings", "View log").iterator()
        for (name in listOf("SignIn", "Status", "Trigger", "Toggle", "Model", "Cancel", "Restart", "SignOut", "Settings", "Logs")) {
            val action = checkNotNull(manager.getAction("LineSprout.$name"))
            menu.add(JLabel(action.templatePresentation.text.substringAfter(": ")).apply { foreground = ink })
            menu.add(JLabel(translations.next()).apply { foreground = accent })
        }
        card(3, "Choose a model and check quota", "Tools  /  LineSprout     ·     Command guide in Chinese and English",
            menu, menu.preferredSize.width + 24, menu.preferredSize.height)
    }
}
