package net.clovernotebook.ide;

import com.intellij.openapi.options.Configurable;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.ui.ComboBox;
import com.intellij.ui.components.JBCheckBox;
import com.intellij.ui.components.JBTextField;
import com.intellij.ui.components.fields.ExpandableTextField;
import com.intellij.util.ui.FormBuilder;
import com.intellij.util.xmlb.XmlSerializerUtil;
import java.awt.BorderLayout;
import java.util.Objects;
import javax.swing.JComponent;
import javax.swing.JPanel;

/** Settings | Build, Execution, Deployment | C/C++ Notebooks. */
public final class NotebookSettingsPage implements Configurable {
  private final NotebookSettings saved;

  private final ComboBox<String> c = new ComboBox<>(NotebookSettings.C);
  private final ComboBox<String> cpp = new ComboBox<>(NotebookSettings.CPP);
  private final ComboBox<NotebookSettings.Warnings> warnings =
      new ComboBox<>(NotebookSettings.Warnings.values());
  private final ComboBox<String> optimization =
      new ComboBox<>(new String[] {"0", "1", "2", "3", "s"});
  private final JBCheckBox sanitizers =
      new JBCheckBox("Stop at mistakes with memory and at undefined behavior");
  private final JBTextField compiler = new ExpandableTextField();
  private final JBTextField linker = new ExpandableTextField();
  private final JBTextField program = new ExpandableTextField();
  private final JBTextField folder = new JBTextField();
  private final JBCheckBox check = new JBCheckBox("Show mistakes while typing");

  public NotebookSettingsPage(Project project) {
    saved = NotebookSettings.of(project);
  }

  @Override
  public String getDisplayName() {
    return "C/C++ Notebooks";
  }

  @Override
  public JComponent createComponent() {
    compiler.getEmptyText().setText("Such as -DSIZE=10 -Iinclude");
    linker.getEmptyText().setText("Such as -lcurl");
    folder.getEmptyText().setText("The project folder");
    var form =
        FormBuilder.createFormBuilder()
            .addLabeledComponent("C standard:", c)
            .addLabeledComponent("C++ standard:", cpp)
            .addLabeledComponent("Warnings:", warnings)
            .addLabeledComponent("Optimization (-O):", optimization)
            .addComponent(sanitizers)
            .addTooltip("With -fsanitize=address,undefined. MinGW doesn’t have it.")
            .addLabeledComponent("Compiler options:", compiler)
            .addLabeledComponent("Linker options:", linker)
            .addSeparator()
            .addLabeledComponent("Program arguments:", program)
            .addLabeledComponent("Working directory:", folder)
            .addSeparator()
            .addComponent(check)
            .getPanel();
    var panel = new JPanel(new BorderLayout());
    panel.add(form, BorderLayout.NORTH);
    reset();
    return panel;
  }

  private NotebookSettings shown() {
    var shown = new NotebookSettings();
    shown.toolchain = saved.toolchain;
    shown.cStandard = c.getItem();
    shown.cppStandard = cpp.getItem();
    shown.warnings = warnings.getItem();
    shown.optimization = optimization.getItem();
    shown.sanitizers = sanitizers.isSelected();
    shown.compilerOptions = compiler.getText();
    shown.linkerOptions = linker.getText();
    shown.programArguments = program.getText();
    shown.workingDirectory = folder.getText();
    shown.checkWhileTyping = check.isSelected();
    return shown;
  }

  @Override
  public boolean isModified() {
    var shown = shown();
    return !Objects.equals(shown.cStandard, saved.cStandard)
        || !Objects.equals(shown.cppStandard, saved.cppStandard)
        || shown.warnings != saved.warnings
        || !Objects.equals(shown.optimization, saved.optimization)
        || shown.sanitizers != saved.sanitizers
        || !shown.compilerOptions.equals(saved.compilerOptions)
        || !shown.linkerOptions.equals(saved.linkerOptions)
        || !shown.programArguments.equals(saved.programArguments)
        || !shown.workingDirectory.equals(saved.workingDirectory)
        || shown.checkWhileTyping != saved.checkWhileTyping;
  }

  @Override
  public void apply() {
    XmlSerializerUtil.copyBean(shown(), saved);
  }

  @Override
  public void reset() {
    c.setItem(saved.cStandard);
    cpp.setItem(saved.cppStandard);
    warnings.setItem(saved.warnings);
    optimization.setItem(saved.optimization);
    sanitizers.setSelected(saved.sanitizers);
    compiler.setText(saved.compilerOptions);
    linker.setText(saved.linkerOptions);
    program.setText(saved.programArguments);
    folder.setText(saved.workingDirectory);
    check.setSelected(saved.checkWhileTyping);
  }
}
