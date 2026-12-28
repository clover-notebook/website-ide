package net.clovernotebook.ide;

import com.intellij.extapi.psi.PsiFileBase;
import com.intellij.lang.ASTNode;
import com.intellij.lang.Commenter;
import com.intellij.lang.Language;
import com.intellij.lang.ParserDefinition;
import com.intellij.lang.PsiParser;
import com.intellij.lexer.EmptyLexer;
import com.intellij.lexer.Lexer;
import com.intellij.openapi.fileTypes.FileTypeManager;
import com.intellij.openapi.fileTypes.LanguageFileType;
import com.intellij.openapi.fileTypes.PlainSyntaxHighlighter;
import com.intellij.openapi.fileTypes.SyntaxHighlighter;
import com.intellij.openapi.fileTypes.SyntaxHighlighterFactory;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.vfs.VirtualFile;
import com.intellij.extapi.psi.ASTWrapperPsiElement;
import com.intellij.psi.FileViewProvider;
import com.intellij.psi.PsiElement;
import com.intellij.psi.PsiFile;
import com.intellij.psi.tree.IFileElementType;
import com.intellij.psi.tree.TokenSet;
import javax.swing.Icon;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

/**
 * The code of a cell. It has the colors of C++ in CLion, but is a language of its own: CLion sends
 * everything that happens in C++ to the part of it that knows the project, which knows no cells.
 */
public final class CellLanguage extends Language {
  static final CellLanguage INSTANCE = new CellLanguage();

  private CellLanguage() {
    super("CloverNotebookCell");
  }

  @Override
  public @NotNull String getDisplayName() {
    return "C/C++ notebook cell";
  }

  public static final class Type extends LanguageFileType {
    public static final Type INSTANCE = new Type();

    private Type() {
      super(CellLanguage.INSTANCE);
    }

    @Override
    public @NotNull String getName() {
      return "Clover Notebook Cell";
    }

    @Override
    public @NotNull String getDescription() {
      return "C/C++ notebook cell";
    }

    @Override
    public @NotNull String getDefaultExtension() {
      return "";
    }

    @Override
    public @Nullable Icon getIcon() {
      return NotebookFileType.INSTANCE.getIcon();
    }
  }

  private static SyntaxHighlighter cpp(@Nullable Project project) {
    var type = FileTypeManager.getInstance().getFileTypeByExtension("cpp");
    var found = SyntaxHighlighterFactory.getSyntaxHighlighter(type, project, null);
    return found == null ? new PlainSyntaxHighlighter() : found;
  }

  public static final class Colors extends SyntaxHighlighterFactory {
    @Override
    public @NotNull SyntaxHighlighter getSyntaxHighlighter(
        @Nullable Project project, @Nullable VirtualFile file) {
      return cpp(project);
    }
  }

  /** The words of the code in one flat list, which is all that the IDE needs. */
  public static final class Parser implements ParserDefinition {
    private static final IFileElementType FILE = new IFileElementType(CellLanguage.INSTANCE);

    @Override
    public @NotNull Lexer createLexer(Project project) {
      var lexer = cpp(project).getHighlightingLexer();
      return lexer == null ? new EmptyLexer() : lexer;
    }

    @Override
    public @NotNull PsiParser createParser(Project project) {
      return (root, builder) -> {
        var all = builder.mark();
        while (!builder.eof()) builder.advanceLexer();
        all.done(root);
        return builder.getTreeBuilt();
      };
    }

    @Override
    public @NotNull IFileElementType getFileNodeType() {
      return FILE;
    }

    @Override
    public @NotNull TokenSet getCommentTokens() {
      return TokenSet.EMPTY;
    }

    @Override
    public @NotNull TokenSet getStringLiteralElements() {
      return TokenSet.EMPTY;
    }

    @Override
    public @NotNull PsiElement createElement(ASTNode node) {
      return new ASTWrapperPsiElement(node);
    }

    @Override
    public @NotNull PsiFile createFile(@NotNull FileViewProvider provider) {
      return new PsiFileBase(provider, CellLanguage.INSTANCE) {
        @Override
        public com.intellij.openapi.fileTypes.@NotNull FileType getFileType() {
          return Type.INSTANCE;
        }
      };
    }
  }

  public static final class Comments implements Commenter {
    @Override
    public String getLineCommentPrefix() {
      return "//";
    }

    @Override
    public String getBlockCommentPrefix() {
      return "/*";
    }

    @Override
    public String getBlockCommentSuffix() {
      return "*/";
    }

    @Override
    public @Nullable String getCommentedBlockCommentPrefix() {
      return null;
    }

    @Override
    public @Nullable String getCommentedBlockCommentSuffix() {
      return null;
    }
  }
}
