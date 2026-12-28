package net.clovernotebook.ide;

import com.google.gson.JsonObject;
import com.intellij.openapi.actionSystem.ActionManager;
import com.intellij.openapi.actionSystem.ActionPlaces;
import com.intellij.openapi.actionSystem.KeyboardShortcut;
import com.intellij.openapi.keymap.KeymapManager;
import java.awt.event.InputEvent;
import java.awt.event.KeyEvent;
import javax.swing.JComponent;
import javax.swing.KeyStroke;

/** Runs the IDE's action for a shortcut that Clover Notebook does not use. */
final class Keys {
  static void press(JsonObject key, JComponent component) {
    var modifiers = 0;
    if (key.get("ctrlKey").getAsBoolean()) modifiers |= InputEvent.CTRL_DOWN_MASK;
    if (key.get("shiftKey").getAsBoolean()) modifiers |= InputEvent.SHIFT_DOWN_MASK;
    if (key.get("altKey").getAsBoolean()) modifiers |= InputEvent.ALT_DOWN_MASK;
    if (key.get("metaKey").getAsBoolean()) modifiers |= InputEvent.META_DOWN_MASK;
    var code = javaCode(key.get("keyCode").getAsInt());
    var shortcut = new KeyboardShortcut(KeyStroke.getKeyStroke(code, modifiers), null);
    var actions = ActionManager.getInstance();
    for (var id : KeymapManager.getInstance().getActiveKeymap().getActionIdList(shortcut)) {
      var action = actions.getAction(id);
      if (action == null) continue;
      var done = actions.tryToExecute(action, null, component, ActionPlaces.KEYBOARD_SHORTCUT, true);
      if (!done.isRejected()) return;
    }
  }

  // Letters, digits and F keys are the same in browsers and Java.
  private static int javaCode(int code) {
    return switch (code) {
      case 13 -> KeyEvent.VK_ENTER;
      case 45 -> KeyEvent.VK_INSERT;
      case 46 -> KeyEvent.VK_DELETE;
      case 186 -> KeyEvent.VK_SEMICOLON;
      case 187 -> KeyEvent.VK_EQUALS;
      case 188 -> KeyEvent.VK_COMMA;
      case 189 -> KeyEvent.VK_MINUS;
      case 190 -> KeyEvent.VK_PERIOD;
      case 191 -> KeyEvent.VK_SLASH;
      case 192 -> KeyEvent.VK_BACK_QUOTE;
      case 219 -> KeyEvent.VK_OPEN_BRACKET;
      case 220 -> KeyEvent.VK_BACK_SLASH;
      case 221 -> KeyEvent.VK_CLOSE_BRACKET;
      case 222 -> KeyEvent.VK_QUOTE;
      default -> code;
    };
  }

  private Keys() {}
}
