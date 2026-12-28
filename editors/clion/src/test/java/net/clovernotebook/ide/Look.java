package net.clovernotebook.ide;

import com.intellij.ide.ui.laf.UiThemeProviderListManager;
import com.intellij.ide.ui.laf.darcula.DarculaLaf;
import com.intellij.openapi.editor.colors.EditorColorsManager;
import com.intellij.openapi.util.IconLoader;
import com.intellij.ui.ExperimentalUI;
import com.intellij.ui.IconManager;
import com.intellij.ui.JBColor;
import com.intellij.ui.icons.CoreIconManager;
import javax.swing.UIManager;
import kotlin.coroutines.EmptyCoroutineContext;
import kotlinx.coroutines.BuildersKt;

/**
 * Gives the windows of tests the look that CLion has for people. For pictures of them, and for what
 * doesn't show without it.
 */
final class Look {
  private Look() {}

  /** Tests draw no icons otherwise. Before anything loads one. */
  static void showIcons() {
    IconManager.Companion.activate(new CoreIconManager());
    IconLoader.activate();
  }

  static void use(boolean dark) throws Exception {
    BuildersKt.runBlocking(
        EmptyCoroutineContext.INSTANCE,
        (scope, next) -> ExperimentalUI.getInstance().installIconPatcher(next));
    JBColor.setDark(dark);
    UIManager.setLookAndFeel(new DarculaLaf());
    var theme =
        UiThemeProviderListManager.Companion.getInstance()
            .findThemeById(dark ? "Islands Dark" : "Islands Light");
    theme.installTheme(UIManager.getLookAndFeelDefaults());
    JBColor.setDark(dark);
    var colors = EditorColorsManager.getInstance();
    theme.installEditorScheme(colors.getGlobalScheme());
    for (var scheme : colors.getAllSchemes())
      if (scheme.getName().endsWith(theme.getEditorSchemeId())) colors.setGlobalScheme(scheme);
  }
}
