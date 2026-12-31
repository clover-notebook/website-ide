// These four come first, in this order, because import order sets the order of
// their styles in the bundle.
import { BrandMark } from "./ui/Brand";
import { ImportPreview } from "./ui/ImportPreview";
import { Variables } from "./ui/Variables";
import { DebuggerPanel } from "./ui/Debugger";
import { DebugBar } from "./workbench/DebugBar";
import {
  useBreakpoints,
  useDebugger,
  type Mark,
} from "./workbench/useDebugger";
import { listenForHints } from "./editor/hints";
import "./ui/focus.css";
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { ChartSpline, CloudCheck, LoaderCircle, Minimize } from "lucide-react";
import { included, includeLine } from "./catalog";
import { clangFormat } from "./editor/clangFormat";
import { onSymbol } from "./editor/symbols";
import { historyLimit, type Cause } from "./history";
import {
  allFolders,
  isC23,
  newDoc,
  unique,
  type Doc,
  type Kind,
  type Settings,
  type Workspace,
} from "./model";
import { Notice } from "./workbench/Notice";
import { viewOf } from "./ui/childWindow";
import { rememberLook } from "./loading/look";
import { motionScale } from "./motionSpeed";
import {
  isHeader,
  isCodeFile,
  languageOf,
  workspaceLanguage,
  type Language,
} from "./language";
import { cellIndex, type Problem } from "./notebook";
import { err } from "./runtime/protocol";
import { useRunner, type WantedRun } from "./runtime/useRunner";
import type { Project, Saved } from "./storage";
import type { Source } from "./runtime/protocol";
import { trust } from "./links/place";
import type { UserLibrary } from "./userLibraries/library";
import type { Account } from "./sync/github";
import { chooseTheme } from "./theme";
import { themes } from "./themes";
import { codeActions } from "./ui/codeMenu";
import "./ui/codeMap/map.css";
import { fixesFor } from "./workbench/fixes";
import { rem } from "./ui/scale";
import { FileIcon, IconButton, TextOnly } from "./ui/common";
import { Editor, type EditorProps } from "./ui/Editor";
import { FileContents, useFileViews } from "./ui/fileViews";
import {
  fade,
  moveTerminal,
  relayout,
  resizeAll,
  reveal,
  rise,
  useMotionSpeed,
} from "./ui/motion";
import { useCodeFont } from "./ui/CodeFontControl";
import { useMinimapLook } from "./ui/MinimapControls";
import { NavigationRail } from "./ui/NavigationRail";
import { ExecutionModeDialog, Notebook } from "./ui/Notebook";
import { Preferences } from "./ui/Preferences";
import { RenameSymbol } from "./ui/RenameSymbol";
import { Sidebar, type Location, type Side } from "./ui/Sidebar";
import { Terminal } from "./ui/Terminal";
import { useFileSelection, useFileTree } from "./ui/useFileTree";
import { useSearchShortcuts } from "./ui/useSearchShortcuts";
import { ThemePalette, useTheme } from "./ui/useTheme";
import { canStayOnTop } from "./ui/childWindow";
import {
  AboutDialog,
  ClearHistoryDialog,
  DeleteDialog,
  MoveDialog,
  NameDialog,
  PinTerminalDialog,
  ReferencesDialog,
  ShortcutsDialog,
  WorkspacesDialog,
} from "./workbench/dialogs";
import { isKept } from "./keepFiles";
import { pickFolder } from "./ui/pickFolder";
import { Menu, useMenu } from "./workbench/Menu";
import {
  applicationMenus,
  programActions,
  exportActions,
  fileActions,
  folderActions,
  minimapActions,
  paletteActions,
  accountActions,
  repositoryActions,
  workspaceActions,
} from "./workbench/menus";
import { CommitPanel } from "./workbench/CommitPanel";
import { CommitsDialog } from "./workbench/CommitsDialog";
import { ClashDialog } from "./workbench/ClashDialog";
import { ForgetAsideDialog } from "./workbench/ForgetAsideDialog";
import { committedPath, useAuthors } from "./workbench/useAuthors";
import { takeVersion, versionProblem } from "./repositories/undo";
import { AddKeyDialog } from "./workbench/AddKeyDialog";
import { AccountPicture } from "./workbench/GitHubAccount";
import { GitHubPanel } from "./workbench/GitHubPanel";
import { basename } from "./paths";
import { useLiveCheck } from "./runtime/useLiveCheck";
import { ProjectDialog } from "./workbench/ProjectDialog";
import { changePrograms, changeProject } from "./project/changeProject";
import type { BuildOptions } from "./project/buildOptions";
import { chosenProgram, programsOf, type Program } from "./project/programs";
import { projectOptions } from "./project/projectOptions";
import { NewBranchDialog } from "./workbench/NewBranchDialog";
import { NewRepositoryDialog } from "./workbench/NewRepositoryDialog";
import { RemoveRepositoryDialog } from "./workbench/RemoveRepositoryDialog";
import { Palette } from "./workbench/Palette";
import { isPrintable } from "./print/sections";
import { DesktopDialog } from "./workbench/DesktopDialog";
import { OpenLinkDialog } from "./workbench/OpenLinkDialog";
import { TrustBar, TrustDialog } from "./workbench/Trust";
import { NewsDialog } from "./workbench/news/NewsDialog";
import { GuideDialog } from "./workbench/StartDialogs";
import { StartPage } from "./workbench/StartPage";
import { StatusBar } from "./workbench/StatusBar";
import { SwitchBranchDialog } from "./workbench/SwitchBranchDialog";
import { SyncDialog } from "./workbench/SyncDialog";
import { TabBar } from "./workbench/TabBar";
import { TopBar } from "./workbench/TopBar";
import {
  CloverAccountButton,
  cloverAccountActions,
  cloverAccountMenu,
} from "./workbench/CloverAccount";
import {
  useCloverAccount,
  type CloverAccount,
} from "./workbench/useCloverAccount";
import { Tour } from "./workbench/tour/Tour";
import { useTogether, type Together } from "./workbench/together/useTogether";
import {
  othersOf,
  useBench,
  useSharedWorkspace,
} from "./workbench/together/useSharedWorkspace";
import { TogetherButton } from "./workbench/together/People";
import { AskingBar, TogetherDialog } from "./workbench/together/TogetherDialog";
import { JoinDialog } from "./workbench/together/JoinDialog";
import { VisitBar } from "./workbench/together/VisitBar";
import { useSettled } from "./workbench/together/useSettled";
import { largestShared, mostSharedFiles, sizeOf } from "./together/limits";
import { mergeCells } from "./mergeCells";
import { TourInvite } from "./workbench/tour/TourInvite";
import {
  menuButtons,
  type Action,
  type Commands,
  type Dialog,
  type MenuName,
} from "./workbench/types";
import { loadTutorial } from "./tutorial/load";
import { tutorialNames } from "./tutorial/tutorial";
import { SideBySide } from "./workbench/SideBySide";
import { counterpart } from "./counterpart";
import { closeSide, fileBeside, openBeside, toggleSides } from "./sideBySide";
import { useReplaceText } from "./workbench/useReplaceText";
import { useAutosave } from "./workbench/useAutosave";
import { useConnection, type ConnectionState } from "./workbench/useConnection";
import { useEditorNavigation } from "./workbench/useEditorNavigation";
import { useFileCommands } from "./workbench/useFileCommands";
import { useHistory } from "./workbench/useHistory";
import { useImports } from "./workbench/useImports";
import { useMarkdownExport } from "./workbench/useMarkdownExport";
import {
  linkCopier,
  useLinks,
  useOpenedLink,
  type LinkState,
} from "./workbench/useLinks";
import { useNaming } from "./workbench/useNaming";
import { useNarrow } from "./workbench/useNarrow";
import { SetupDialog } from "./workbench/setup/SetupDialog";
import { StorageDialog } from "./workbench/StorageDialog";
import {
  useStorageSpace,
  type StorageSpace,
} from "./workbench/useStorageSpace";
import { useNotice } from "./workbench/useNotice";
import { ChangesBar } from "./workbench/ChangesBar";
import { LanguageOffer } from "./workbench/LanguageOffer";
import { DeletedFileDialog } from "./workbench/DeletedFileDialog";
import { NotebookChanges } from "./workbench/NotebookChanges";
import { useFileChanges } from "./workbench/useFileChanges";
import { useRepository } from "./workbench/useRepository";
import {
  useRepositoryKeys,
  type RepositoryKeys,
} from "./workbench/useRepositoryKeys";
import {
  useRepositoryList,
  type RepositoryList,
} from "./workbench/useRepositoryList";
import { useShortcuts } from "./workbench/useShortcuts";
import { useTrial } from "./workbench/useTrial";
import { useVim } from "./workbench/useVim";
import { useGitHubAccount } from "./workbench/useGitHubAccount";
import { useSignIn, type SignInState } from "./workbench/useSignIn";
import { useSync } from "./workbench/useSync";
import { useSymbolCommands } from "./workbench/useSymbolCommands";
import {
  terminalWindowAvailable,
  useTerminalWindow,
  type TerminalWindow,
} from "./workbench/useTerminalWindow";
import { useZoom } from "./workbench/useZoom";
import {
  useHeaderDocs,
  useLibraryChecks,
  useUserLibraries,
  type UserLibraries,
} from "./workbench/useUserLibraries";
import { RemoveLibraryDialog } from "./workbench/RemoveLibraryDialog";
import { exampleLibrary, libraryDocs } from "./userLibraries/copy";
import {
  closeTabs,
  copyFolder,
  emptyWorkspace,
  freeWorkspaceName,
  filesInside,
  insertFile,
  isCEditor,
  cppName,
  isCSource,
  isMarkdown,
  isRunnable,
  moveTabs,
  openTabs,
  prependLine,
  patchDoc,
  sameSource,
  withCells,
} from "./workspace";
import { changeZoom } from "./zoom";
import { formatNumber, t } from "./i18n/translate";
import { useLanguage } from "./i18n/useLanguage";

const AddLibraryDialog = lazy(() =>
  import("./workbench/AddLibraryDialog").then((module) => ({
    default: module.AddLibraryDialog,
  })),
);
// Few people open it, and it brings a check for every library.
const LibraryCheck = lazy(() => import("./ui/LibraryCheck"));
// It colors code in many languages.
const PrintDialog = lazy(() => import("./workbench/PrintDialog"));

// How a workspace appears that replaces the one on screen.
type Arrival = {
  side?: Side;
  // It is not in storage, and need not be until the user changes it.
  temporary?: boolean;
  // What to say once it is there.
  notice?: string;
  visit?: Visit;
};
// While someone else's workspace is open. It is never saved in this browser.
type Visit = {
  // The user's own work, which stays in storage as it is.
  own: Saved;
  // Whether storage holds exactly that.
  kept: boolean;
  // Who shares the workspace.
  person: string;
};

const emptyProblems: Problem[] = [];
const noProjects: Project[] = [];
const CodeMap = lazy(() => import("./ui/codeMap/CodeMap"));
const TryFunction = lazy(() => import("./ui/tryout/TryFunction"));
const noMarks: Mark[] = [];

export default function App({
  initial,
  writable,
}: {
  initial: Saved;
  writable: boolean;
}) {
  // Remount the runner and editors as one boundary. No
  // worker messages, undo stacks or captured values cross workspaces.
  const [current, activate] = useState<{
    data: Saved;
    epoch: number;
    arrival?: Arrival;
  }>({ data: initial, epoch: 0 });
  // First, so that a sign-in that is finishing comes before anything that uses it.
  const signIn = useSignIn();
  const connection = useConnection();
  const repositoryKeys = useRepositoryKeys(
    connection.connection?.token,
    signIn.signedIn,
  );
  const repositoryList = useRepositoryList(repositoryKeys, signIn.fetcher);
  const account = useGitHubAccount(repositoryKeys, signIn.fetcher);
  const cloverAccount = useCloverAccount();
  const userLibraries = useUserLibraries();
  const space = useStorageSpace();
  // Here, so that it stays open when another workspace opens.
  const terminalWindow = useTerminalWindow();
  const openedLink = useOpenedLink();
  const together = useTogether();
  return (
    <Workbench
      key={current.epoch}
      initial={current.data}
      writable={writable}
      signIn={signIn}
      connection={connection}
      repositoryKeys={repositoryKeys}
      repositoryList={repositoryList}
      account={account}
      cloverAccount={cloverAccount}
      userLibraries={userLibraries}
      space={space}
      terminalWindow={terminalWindow}
      switched={current.epoch > 0}
      arrival={current.arrival}
      openedLink={openedLink}
      together={together}
      activate={(data, arrival) =>
        activate({ data, arrival, epoch: current.epoch + 1 })
      }
    />
  );
}

// Owns the workspace and connects the pieces. Anything that can stand on its own
// belongs in src/workbench (shell UI and hooks) or src/workspace.ts (pure rules).
function Workbench({
  initial,
  writable,
  signIn,
  connection,
  repositoryKeys,
  repositoryList,
  account,
  cloverAccount,
  userLibraries,
  space,
  terminalWindow,
  switched,
  arrival: {
    side: startSide = "Explorer",
    temporary = false,
    notice: greeting,
    visit,
  } = {},
  openedLink,
  together,
  activate,
}: {
  initial: Saved;
  writable: boolean;
  signIn: SignInState;
  connection: ConnectionState;
  repositoryKeys: RepositoryKeys;
  repositoryList: RepositoryList;
  account?: Account;
  cloverAccount?: CloverAccount;
  userLibraries: UserLibraries;
  space: StorageSpace;
  terminalWindow: TerminalWindow;
  switched: boolean;
  arrival?: Arrival;
  openedLink: LinkState;
  together: Together;
  activate: (next: Saved, arrival?: Arrival) => void;
}) {
  // Stays undefined until it changes, so that opening Clover saves nothing.
  const [savedOthers, setOthers] = useState(initial.others);
  const others = savedOthers ?? noProjects;
  const shared = useSharedWorkspace(initial.workspace, together, !!visit);
  const { workspace: w, setWorkspace, live: liveWorkspace } = shared;
  const [s, setSettings] = useState(initial.settings);
  const history = useHistory(w, setWorkspace, initial.versions);
  useZoom(s.zoom);
  const narrow = useNarrow();
  const file = w.files.find((f) => f.id === w.active);
  // A narrow screen has room for one.
  const beside = narrow ? undefined : fileBeside(w);
  const shownFiles =
    file && beside
      ? w.beside!.first
        ? [beside, file]
        : [file, beside]
      : file
        ? [file]
        : [];
  const headerDocs = useHeaderDocs(userLibraries.list);
  const liveHeaders = useRef(headerDocs);
  liveHeaders.current = headerDocs;
  useEffect(
    () =>
      listenForHints(
        () => liveWorkspace.current,
        s.parameterHelp,
        () => liveHeaders.current,
      ),
    [s.parameterHelp],
  );
  const [side, setSide] = useState<Side | null>(narrow ? null : startSide);
  useEffect(() => {
    if (narrow) setSide(null);
  }, [narrow]);
  // On small screens the sidebar covers the editor.
  const hideOverlay = () => {
    if (narrow) setSide(null);
  };
  const root = useRef<HTMLDivElement>(null);
  // Runs after the first render's own effects, so nothing slides in on load.
  useLayoutEffect(() => {
    root.current!.dataset.ready = "";
  }, []);
  const [dialog, showDialog] = useState<Dialog | null>(() =>
    // Say it at once, before the user starts to rely on the code.
    switched && initial.workspace.untrusted && !visit
      ? { type: "trust" }
      : null,
  );
  const { menu, openMenu, menuAt, menuBeside, closeMenu } = useMenu(
    s.zoom,
    s.density !== "default",
  );
  const { notice, notify, dismissNotice } = useNotice(greeting);
  useLanguage(s.language, () =>
    notify(
      t(
        "This language could not be downloaded. Check your connection, then choose it again.",
      ),
      "error",
    ),
  );
  const [dragging, setDragging] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const addCell = useRef<(kind: Kind) => void>(() => {});
  const unusedAdd = useRef<(kind: Kind) => void>(() => {});
  const unusedReveal = useRef<(id: string) => void>(() => {});
  const tree = useFileTree(w);
  const selection = useFileSelection(w, tree.rows);
  const breakpoints = useBreakpoints(w.files);
  const r = useRunner(
    w,
    setWorkspace,
    s,
    notify,
    userLibraries.list,
    (wanted) => showDialog({ type: "trust", run: wanted }),
    breakpoints.start,
  );
  // Continues with what the user wanted to run, once they trust the code.
  const wantedRun = useRef<WantedRun>(undefined);
  useEffect(() => {
    const wanted = wantedRun.current;
    wantedRun.current = undefined;
    if (wanted && !w.untrusted) r.run(...wanted);
  }, [w.untrusted]);
  const libraryChecks = useLibraryChecks(r, notify);
  const terminalView = terminalWindow.view;
  // Makes room for the editor, unless the terminal has its own window.
  const hideTerminal = () => {
    if (!terminalView) r.setPanel(null);
  };
  const save = useAutosave({
    data: visit
      ? { ...visit.own, settings: s }
      : {
          workspace: w,
          settings: s,
          versions: history.steps,
          others: savedOthers,
        },
    initial: visit
      ? visit.kept
        ? visit.own
        : undefined
      : switched && !temporary
        ? undefined
        : initial,
    temporary,
    writable,
    space,
    notify,
    dialogOpen: !!dialog,
    noticeOpen: !!notice,
  });
  // Back from github.com: continue in the window the user came from.
  const { returned, clearReturned } = signIn;
  useEffect(() => {
    if (!returned) return;
    clearReturned();
    if (returned.place === "sync") showDialog({ type: "sync" });
    else setSide("GitHub");
    if (returned.problem) notify(returned.problem, "error");
  }, [returned]);
  // Back from the sign-in page of the Clover Notebook account.
  useEffect(() => {
    if (!cloverAccount?.arrival) return;
    const { person } = cloverAccount.arrival;
    cloverAccount.clearArrival();
    if (person) notify(t("Signed in as {name}", { name: person.name }));
    else notify(t("The sign-in did not finish. Try again."), "error");
  }, [cloverAccount?.arrival]);
  const accountChoices = cloverAccount
    ? cloverAccountActions(cloverAccount, notify)
    : [];
  const sync = useSync({
    // The user's own work rests during a visit, and the visited files are the
    // host's.
    connection: visit ? { ...connection, turn: "waiting" } : connection,
    fetcher: signIn.fetcher,
    workspace: w,
    others,
    settings: s,
    setSettings,
    setWorkspace: history.because({ kind: "received" }),
    setOthers: (change) => setOthers((old) => change(old ?? noProjects)),
    onReceive: r.clearProblems,
    notify,
  });
  const textOnly = s.density === "text";
  const changeSettings = (patch: Partial<Settings>) => {
    const apply = () => setSettings((prev) => ({ ...prev, ...patch }));
    if ("density" in patch) relayout(apply);
    else if ("zoom" in patch) resizeAll(apply);
    else if ("dock" in patch) moveTerminal(apply);
    else apply();
  };
  const close = () => {
    showDialog(null);
    closeMenu();
  };

  const fileViews = useFileViews(shownFiles);
  const View = file && fileViews.of(file).View;
  // Assigned below, because showing changes needs the navigation first.
  const hideChanges = useRef<(opened: Doc) => void>(() => {});
  const navigation = useEditorNavigation({
    workspace: w,
    setWorkspace,
    file,
    onOpen: (location) => {
      fileViews.goTo(location);
      hideChanges.current(location.doc);
      if (s.dock === "Full screen") hideTerminal();
      hideOverlay();
    },
  });
  const { editors, selected, select, currentId, currentEditor, open } =
    navigation;
  shared.editors.current = editors;
  shared.onReceive.current = () => {
    if (r.busy || r.profile || r.coverage || r.problems.length)
      r.clearProblems();
  };
  shared.onRefused.current = () =>
    notify(t("You can only look here. Ask to be allowed to edit."), "hint");
  const { searchWorkspace, searchEditor } = useSearchShortcuts(
    side,
    setSide,
    currentEditor,
    !!dialog,
  );
  const symbols = useSymbolCommands({
    file,
    files: w.files,
    busy: r.busy,
    understand: r.understand,
    navigation,
    showDialog,
    notify,
  });
  const textReplacement = useReplaceText({ workspace: w, history, notify });
  // The breakpoint whose condition is being written, as "id:line".
  const [condition, setCondition] = useState<string>();
  const debug = useDebugger({
    kept: breakpoints,
    runner: r,
    workspace: w,
    file,
    notify,
    // On a narrow screen it would cover the code.
    show: () => !narrow && setSide("Debugger"),
    openFile: (doc) => open({ doc }),
  });
  const fileCommands = useFileCommands({
    workspace: w,
    setWorkspace,
    history,
    patchFile,
    open,
    file,
    selection,
    sidebarRef,
    reveal: tree.reveal,
    showDialog,
    hideOverlay,
    notify,
  });
  const markdownExport = useMarkdownExport(w.files, notify);
  // Another workspace can't take the place of this one now.
  const codingTogether = !!together.host || !!visit;
  const leaveFirst = () =>
    visit ? t("Leave this workspace first.") : t("Stop coding together first.");
  function switchTo(
    project: Project,
    {
      side,
      notice,
      workspace = project.workspace,
    }: { side?: Side; notice?: string; workspace?: Workspace } = {},
  ) {
    if (r.busy)
      return notify(t("Finish or stop the current run first."), "hint");
    if (codingTogether) return notify(leaveFirst(), "hint");
    activate(
      {
        ...project,
        workspace,
        settings: s,
        others: [
          { workspace: w, versions: history.flush() },
          ...others.filter((p) => p !== project),
        ],
      },
      { side, notice },
    );
  }
  const repository = useRepository({
    keys: repositoryKeys,
    fetcher: signIn.fetcher,
    workspace: w,
    others,
    // A repository that opens meanwhile waits in the list.
    busy: r.busy || codingTogether,
    setWorkspace: history.because({ kind: "received" }),
    changeFiles: (kind) => history.because({ kind }),
    snapshot: history.snapshot,
    addOther(project) {
      sync.restart();
      setOthers((old) => [...(old ?? noProjects), project]);
    },
    switchTo,
    onReceive: r.clearProblems,
    notify,
  });
  const links = useLinks({
    opened: openedLink,
    ready: repositoryKeys.ready && signIn.ready,
    repository,
    busy: r.busy,
    blocked: codingTogether ? leaveFirst() : undefined,
    askToJoin: together.available
      ? (invitation) => showDialog({ type: "join", invitation })
      : undefined,
    projects: () => [{ workspace: w, versions: history.flush() }, ...others],
    showSnippet(project, replaces) {
      const current = { workspace: w, versions: history.flush() };
      // Other people's code that was only looked at would pile up.
      const untouched =
        temporary &&
        w.untrusted &&
        w === initial.workspace &&
        !current.versions.length;
      activate(
        {
          ...project,
          settings: s,
          others:
            untouched || replaces?.workspace === w
              ? others.filter((p) => p !== replaces)
              : [current, ...others.filter((p) => p !== replaces)],
        },
        // Saving it at once would stop other tabs from saving their work.
        { temporary: save.healthy && !save.dirty },
      );
    },
    showOpening: (link) =>
      showDialog(link ? { type: "open-link", link } : null),
    notify,
  });
  const fileChanges = useFileChanges({
    repository,
    workspace: w,
    shown: shownFiles,
    running: !!r.busy,
    editors,
    open(doc) {
      open({ doc });
      fileViews.showText(doc);
    },
    showDeleted: (file) => showDialog({ type: "deleted-file", file }),
    notify,
  });
  const lineAuthors = useAuthors({
    repository,
    open(doc) {
      open({ doc });
      fileViews.showText(doc);
    },
    notify,
  });
  hideChanges.current = fileChanges.leaveNotebook;
  // Deletes a repository's workspace from this browser, after the user agreed.
  function removeRepository(workspace: Workspace) {
    if (workspace === w) {
      if (r.busy)
        return notify(t("Finish or stop the current run first."), "hint");
      if (codingTogether) return notify(leaveFirst(), "hint");
      const [next, ...rest] = others.length
        ? others
        : [{ workspace: emptyWorkspace(t("My workspace")), versions: [] }];
      activate({ ...next, settings: s, others: rest }, { side: "GitHub" });
    } else if (others.some((project) => project.workspace === workspace)) {
      sync.restart();
      setOthers((old) =>
        old?.filter((project) => project.workspace !== workspace),
      );
      notify(t("Removed {name} from Clover", { name: workspace.name }));
    } else notify(t("This workspace just changed. Try again."), "hint");
  }
  const { importFiles, openFolder, drop, keepWritten, applyImport } =
    useImports({
      workspace: w,
      liveWorkspace,
      others,
      history,
      busy: r.busy,
      clearProblems: r.clearProblems,
      switchTo,
      dialogOpen: !!dialog,
      showDialog,
      closeDialog: close,
      hideOverlay,
      notify,
    });

  const askingSettled = useSettled(together.host?.state.asking[0]?.connection);
  const members = (together.host ?? (visit ? together.guest : undefined))?.state
    .members;
  const memberList = members && JSON.stringify(members);
  useEffect(() => shared.drawCarets(), [memberList]);
  useEffect(() => shared.moved(currentId()), [file?.id, together.host]);
  async function shareWorkspace(name: string) {
    if (
      sizeOf(liveWorkspace.current) > largestShared ||
      liveWorkspace.current.files.length > mostSharedFiles
    )
      return t(
        "This workspace is too large. Up to {size} MB and {count} files work.",
        {
          size: largestShared / 1024 / 1024,
          count: formatNumber(mostSharedFiles),
        },
      );
    await together.start(name, () => liveWorkspace.current);
  }
  function goToMember(id: number) {
    const session = together.session.current;
    const found = session?.places.find((place) => place.id === id);
    const place = found?.place && shared.locate(found.place);
    if (!place) return;
    return () => {
      close();
      open(place);
    };
  }
  useBench(together, {
    arrive(session) {
      const person =
        session.state.members.find(({ id }) => id === 0)?.name ?? "";
      const start: Workspace = {
        ...emptyWorkspace(session.files.name || person),
        untrusted: { person },
      };
      let { workspace } = session.files.receiveAll(start);
      // Begins where the other person is.
      const at = session.places.find(({ id }) => id === 0)?.place?.file;
      const shown = workspace.files.find(({ id }) => id === at);
      if (shown) workspace = openTabs(workspace, shown);
      const versions = history.flush();
      const own = {
        workspace: liveWorkspace.current,
        settings: s,
        versions,
        others: savedOthers,
      };
      const kept = save.healthy && !save.dirty && versions === history.steps;
      activate(
        { workspace, settings: s, versions: [] },
        { visit: { own, kept, person } },
      );
    },
    receive: shared.receive,
    places: shared.drawCarets,
  });
  // Back to the user's own work, after someone else's was open.
  function endVisit() {
    together.forget();
    activate({ ...visit!.own, settings: s });
  }
  function keepVisited() {
    const { workspace, versions, others = [] } = visit!.own;
    const names = [workspace, ...others.map((p) => p.workspace)];
    together.forget();
    activate(
      {
        workspace: {
          ...liveWorkspace.current,
          name: freeWorkspaceName(
            w.name,
            names.map(({ name }) => name),
          ),
        },
        settings: s,
        versions: history.flush(),
        others: [{ workspace, versions }, ...others],
      },
      { notice: t("Kept as a workspace of your own") },
    );
  }
  // Closing the page would end it for the others, or lose what only it has.
  const guest = visit && together.guest?.state;
  const mustStay =
    othersOf(together.host?.state.members ?? [], 0).length > 0 ||
    (!!guest && (guest.phase === "over" || !guest.connected));
  useEffect(() => {
    if (!mustStay) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [mustStay]);

  const [focused, setFocused] = useState(false);
  const touring = dialog?.type === "tour";
  // Reveal run results, interactive input, any newly opened file, and what the
  // tour shows.
  useLayoutEffect(() => {
    setFocused(false);
    // Going to the other of two files side by side opens nothing.
  }, [shownFiles.map(({ id }) => id).join(), r.busy, side, r.panel, touring]);
  function toggleFocus() {
    // Which editors are visible depends on the new layout.
    relayout(() => setFocused(!focused));
    const current = currentEditor();
    const view = current?.dom.getClientRects().length
      ? current
      : editors.current.created().find((v) => v.dom.getClientRects().length);
    view?.focus();
  }

  // Set while a command edits through the editor, which can only report text.
  const editCause = useRef<Cause>(undefined);
  // Patch the current document. A dialog can stay open while a run delivers
  // outputs, so writing back the copy it opened with would discard them.
  function patchFile(
    id: string,
    patch: (current: Doc) => Doc,
    cause = editCause.current,
  ) {
    if (r.watches.enabled(id))
      r.watches.message(id, t("Source changed. Run to refresh values."));
    const change = cause ? history.because(cause) : setWorkspace;
    change((old) => patchDoc(old, id, patch));
    if (r.busy || r.profile || r.coverage || r.problems.length)
      r.clearProblems();
  }
  const update = (f: Doc) => patchFile(f.id, () => f);
  // From an editor, which can be a moment ahead of what React has drawn.
  function writeText(file: string, cell: string | undefined, source: string) {
    if (source === shared.textNow(cell ?? file)) return;
    patchFile(file, (doc) =>
      cell && doc.cells
        ? withCells(
            doc,
            doc.cells.map((c) => (c.id === cell ? { ...c, source } : c)),
          )
        : { ...doc, source },
    );
  }
  function onProblem(p: Problem) {
    if (!p.file) {
      r.show("Terminal");
      return;
    }
    const index = cellIndex(p.file);
    const doc = w.files.find((f) =>
      index === undefined ? f.name === p.file : f.id === shownProblems.owner,
    );
    if (!doc) return r.show("Terminal");
    if (s.dock === "Full screen" || narrow) hideTerminal();
    openFromTerminal({
      doc,
      cell: index === undefined ? undefined : doc.cells?.[index]?.id,
      line: p.line,
      col: p.col,
    });
  }
  const shownProblems = useLiveCheck(w, file, s, r);
  const applyFix = fixesFor(w, patchFile, notify);
  // The program whose project settings are on show.
  const program =
    (isRunnable(file) ? file : w.files.find((f) => isRunnable(f)))?.name ?? "";
  // Bars, menus and new files follow the language of the open file.
  const language = file
    ? languageOf(file, w.files)
    : workspaceLanguage(w.files);
  const naming = useNaming({
    language,
    workspace: w,
    setWorkspace,
    because: history.because,
    notify,
    others: others.map((p) => p.workspace),
    file,
    reveal: tree.reveal,
    moveFolder: tree.moveFolder,
    onPathsChange: (changed) => {
      for (const { id } of changed)
        if (r.watches.enabled(id))
          r.watches.message(id, t("Source changed. Run to refresh values."));
      if (r.busy || r.profile || r.coverage || r.problems.length)
        r.clearProblems();
    },
    showDialog,
    openWorkspace: (workspace) => switchTo({ workspace, versions: [] }),
    onDone: (created, visual) => {
      close();
      hideOverlay();
      if (!created) return;
      if (!s.setUp && isRunnable(created))
        showDialog({
          type: "setup",
          language: languageOf(created),
          visualFile: visual ? created.id : undefined,
        });
      else if (visual)
        showDialog({ type: "code-map", unit: created.id, edit: true });
    },
  });
  // What Run starts: the program that the user chose, or the file on show. A
  // notebook always runs itself.
  const chosen = chosenProgram(w);
  const target = file?.cells ? file : (chosen?.doc ?? file);
  function saveProject(
    old: Workspace,
    options: BuildOptions,
    programs: Program[],
  ): Workspace {
    const next = changePrograms(changeProject(old, program, options), programs);
    // Who lists the first programs wants to run them.
    if (!programsOf(old.files).length && programs.length)
      return { ...next, program: programs[0].name };
    const before = chosenProgram(old);
    if (!before || programs.some(({ name }) => name === before.name))
      return next;
    // The chosen one has another name now, or is gone.
    const renamed = programs.find(({ main }) => main === before.main);
    return { ...next, program: renamed?.name };
  }
  const run = () => target && r.run(target);
  const runCurrent = () => {
    if (!file?.cells) return run();
    r.run(
      file,
      file.cells.findIndex((c) => c.id === currentId()),
    );
  };
  const trial = useTrial(w, {
    notify,
    askTrust: () => showDialog({ type: "trust" }),
  });
  async function format(id = currentId()) {
    const view = editors.current.get(id);
    if (!view || !file || !isCEditor(file, id))
      return notify(t("Select code first."), "hint");
    try {
      const formatted = await clangFormat(view, {
        indent: s.indent,
        finalNewline: !file.cells,
        cpp: language === "c++",
        apply: (change) => {
          editCause.current = { kind: "formatted" };
          view.dispatch(change);
          editCause.current = undefined;
        },
      });
      if (formatted) notify(t("Formatted with clang-format"));
      else notify(t("Code changed. Format again."), "hint");
    } catch (e) {
      notify(t("Format failed · {problem}", { problem: err(e) }), "error");
    }
  }
  function include(header: string) {
    if (!file || !isCSource(file))
      return notify(t("Select a code file or notebook first."), "hint");
    if (included(file).has(header))
      return notify(t("Header already included."), "hint");
    update(prependLine(file, includeLine(header), selected));
    notify(t("Added {name}", { name: header }));
    hideOverlay();
  }
  async function addLibrary(library: UserLibrary) {
    const remembered = await userLibraries.add(library);
    notify(
      remembered
        ? t("Added {name}. Include it with {line}", {
            name: library.name,
            line: includeLine(library.headers[0]),
          })
        : t(
            "This browser can’t store {name}. You can use it until you close this page.",
            { name: library.name },
          ),
      remembered ? "done" : "error",
    );
    void libraryChecks.check(library);
  }
  // Puts files that belong together in a new folder, and shows them.
  function addFolder(name: string, files: Source[]) {
    const { add, target } = copyFolder(
      w,
      { files: libraryDocs(name, files) },
      name,
      "",
    );
    history.because({ kind: "imported" })(add);
    setSide("Explorer");
    tree.reveal(target);
    return target;
  }
  async function startExampleLibrary(language: Language) {
    const { name, files } = await exampleLibrary(language);
    const folder = addFolder(name, files);
    notify(
      t("Added the folder {folder}. Its README explains each file.", {
        folder,
      }),
    );
  }

  async function openTerminalWindow(onTop: boolean) {
    const result = await terminalWindow.open(onTop);
    if (result === "blocked")
      return notify(
        t(
          "Your browser blocked the window. Allow pop-ups for this site, then try again.",
        ),
        "error",
      );
    if (result === "failed")
      return notify(
        t("Your browser could not keep the window on top."),
        "error",
      );
    if (result === "needs-click") {
      showDialog({ type: "pin-terminal" });
      notify(
        t("Confirm in the main window to keep the terminal on top."),
        "hint",
      );
      return window.focus();
    }
    // So that the terminal is back in its place when the window closes.
    if (!r.panel) r.show("Terminal");
  }

  function print(files: Doc[]) {
    // Markdown has a look of its own, the one of its preview.
    if (files.length === 1 && isMarkdown(files[0]))
      return markdownExport.printMarkdown(files[0]);
    const printable = files.filter(isPrintable);
    if (printable.length) showDialog({ type: "print", files: printable });
    else notify(t("There is no text or code to print here."), "hint");
  }

  const commands: Commands = {
    ...fileCommands,
    downloadWebPage: markdownExport.downloadWebPage,
    print: (files = file ? [file] : w.files) => print(files),
    printFolder: (folder) => print(filesInside(w, folder)),
    exportFile: () => fileCommands.exportFile(),
    create(purpose, ...rest) {
      if (purpose === "New workspace" && codingTogether)
        return notify(leaveFirst(), "hint");
      naming.create(purpose, ...rest);
    },
    async openTutorial(kind) {
      const name = tutorialNames[kind];
      const existing = w.files.find((f) => f.name === name);
      if (existing) open({ doc: existing });
      hideOverlay();
      if (existing) return;
      const tutorial = await loadTutorial(kind);
      setWorkspace((old) =>
        // A second click can come before the text has arrived.
        old.files.some((f) => f.name === name)
          ? old
          : insertFile(old, tutorial),
      );
    },
    startTour() {
      changeSettings({ welcomed: true });
      showDialog({ type: "tour" });
    },
    renameFolder: naming.renameFolder,
    setAllFolders: tree.setAllFolders,
    pickFiles: () => filePicker.current?.click(),
    pickFolder() {
      if (codingTogether) return notify(leaveFirst(), "hint");
      pickFolder((files) => void openFolder(files));
    },
    open,
    closeTabs: (files) => setWorkspace((old) => closeTabs(old, files)),
    openBeside: narrow
      ? undefined
      : (doc) => {
          if (openBeside(w, doc) === w)
            return notify(t("Open another file first."), "hint");
          open({ doc }, [doc], (old) => openBeside(old, doc));
        },
    openOnSide: (doc, side) =>
      open({ doc }, [doc], (old) => openTabs(openTabs(old, side), doc)),
    toggleSides: narrow
      ? undefined
      : () => {
          if (file && toggleSides(w) === w)
            return notify(t("Open another file first."), "hint");
          setWorkspace(toggleSides);
        },
    moveTabs: (files, before) =>
      setWorkspace((old) => moveTabs(old, files, before)),
    editAction: (run) => () => {
      const view = currentEditor();
      if (!view) return notify(t("Select an editor first."), "hint");
      view.focus();
      run(view);
    },
    searchEditor,
    renameSymbol: () => symbols.renameSymbol(),
    goToDefinition: () => symbols.goToDefinition(),
    switchToCounterpart:
      file && !file.cells && isCodeFile(file.name)
        ? () => {
            const other = counterpart(file, w.files);
            if (other) return open({ doc: other });
            notify(
              isHeader(file.name)
                ? t("No source file here has the name of this header.")
                : t("No header here has the name of this file."),
              "hint",
            );
          }
        : undefined,
    goBack() {
      if (!navigation.goAlong("back"))
        notify(t("There is no earlier place to go back to."), "hint");
    },
    goForward() {
      if (!navigation.goAlong("forward"))
        notify(t("There is no later place to go to."), "hint");
    },
    findReferences: () => symbols.findReferences(),
    codeMap: (unit = currentId(), offset, edit = false) =>
      showDialog({ type: "code-map", unit, offset, edit }),
    tryFunction: (offset = currentEditor()?.state.selection.main.head) =>
      void trial.start(file, offset),
    format: () => void format(),
    run,
    runCurrent,
    debug: () => {
      if (target && !r.busy && isRunnable(target))
        r.run(target, undefined, "debug");
    },
    step: debug.active ? debug.go : undefined,
    toggleBreakpoint() {
      const view = file && editors.current.get(file.id);
      if (view && isCodeFile(file.name))
        debug.toggle(
          file.id,
          view.state.doc.lineAt(view.state.selection.main.head).number,
        );
    },
    stop: () => r.stop(),
    showDialog,
    showSettings: (tab = 0) => showDialog({ type: "settings", tab }),
    showSide: setSide,
    toggleSide: (item) => setSide(side === item ? null : item),
    showRepositories: visit
      ? undefined
      : () => {
          setSide("GitHub");
          // After the panel appears and the menu has given its focus back.
          requestAnimationFrame(() =>
            (
              document.getElementById("find-repository") ??
              document.querySelector<HTMLElement>(".github-panel button")
            )?.focus(),
          );
        },
    searchWorkspace,
    toggleSidebar: () => setSide(side ? null : "Explorer"),
    togglePanel: (panel) => {
      if (terminalView) {
        if (panel) r.show(panel);
        terminalView.focus();
      } else if (panel) r.setPanel(r.panel === panel ? null : panel);
      else r.setPanel(r.panel ? null : "Terminal");
    },
    showPanel: (panel) => {
      r.show(panel);
      terminalView?.focus();
    },
    detachTerminal: terminalWindowAvailable()
      ? () => void openTerminalWindow(false)
      : undefined,
    pinTerminal:
      terminalWindowAvailable() && canStayOnTop()
        ? () => void openTerminalWindow(true)
        : undefined,
    toggleFocus,
    changeSettings,
    copyLink: (workspace = w, target) => linkCopier(workspace, target, notify),
    zoom: (step) => {
      const zoom = changeZoom(s.zoom, step);
      changeSettings({ zoom });
      notify(t("Zoom {zoom}%", { zoom }));
    },
    earlierCommits(doc) {
      const path = committedPath(repository, doc);
      return path === undefined
        ? undefined
        : () => showDialog({ type: "commits", path });
    },
    toggleAuthors: lineAuthors.toggle,
    codeTogether: together.available
      ? () => showDialog({ type: "together" })
      : undefined,
  };
  const vim = useVim({
    enabled: s.vim,
    workspace: w,
    file,
    beside,
    commands,
    navigation,
    save: save.highlight,
    notify,
  });
  const chooseProgram = programActions(
    file?.cells ? [] : programsOf(w.files),
    chosen?.name,
    (name) => setWorkspace((old) => ({ ...old, program: name })),
  );
  const menus = applicationMenus(commands, {
    workspace: w,
    file,
    settings: s,
    program: target,
    chooseProgram,
    runner: r,
    hasOthers: others.length > 0,
    hasCode: file?.cells
      ? file.cells.some((c) => c.kind !== "markdown")
      : !!file && !View,
    focused,
    authorsShown: lineAuthors.isShown(file),
  });
  const folders = allFolders(w);
  const explorerState = {
    canPaste: fileCommands.canPaste,
    hasFolders: folders.length > 0,
    canCollapse: tree.canCollapse,
    canExpand: tree.canExpand,
  };
  async function signOut() {
    await sync.stopUsingSignIn();
    await signIn.signOut();
  }
  function accountMenu(e: React.MouseEvent, from: "bar" | "panel") {
    if (!account) return;
    const actions = accountActions(
      commands,
      account,
      from,
      signIn.signedIn
        ? {
            chooseRepositories: () =>
              signIn.chooseRepositories("open-repository"),
            signOut: () => void signOut(),
          }
        : undefined,
    );
    if (from === "bar")
      menuBeside("account", actions, e.currentTarget.getBoundingClientRect());
    else menuAt("account", actions, e);
  }
  const explorerActions = (files: Doc[]) =>
    fileActions(commands, files, explorerState);
  function contextMenu(
    e: React.MouseEvent,
    id: "doc" | "explorer" | "outline" | "terminal",
    items: Action[],
  ) {
    e.preventDefault();
    e.stopPropagation();
    const bounds = e.currentTarget.getBoundingClientRect();
    openMenu(id, items, e.clientX || bounds.left, e.clientY || bounds.bottom, {
      page: viewOf(e.currentTarget),
    });
  }
  useShortcuts({
    dialogOpen: !!dialog,
    terminalView,
    commands,
    closeMenu,
    onEscape: (e) => {
      if (menu) {
        closeMenu();
        menu.view?.focus();
      } else if (focused && !dialog && !e.defaultPrevented && !e.isComposing)
        toggleFocus();
      else if (!dialog) hideOverlay();
    },
    onSave: save.highlight,
    onDownload: (target) => {
      const inExplorer =
        side === "Explorer" && sidebarRef.current?.contains(target);
      if (inExplorer && selection.files.length)
        fileCommands.downloadFiles(selection.files);
      else fileCommands.exportFile();
    },
  });

  function editor(f: Doc, i = -1): EditorProps {
    // Any C or C++ file, also a header with functions in it.
    const canStop = !f.cells && isCodeFile(f.name);
    // Only point at source that still matches the recorded run.
    const recorded = r.visualization?.file;
    const highlighted =
      r.panel === "Visualizer" && recorded && sameSource(recorded, f)
        ? r.visualization?.steps[r.stepIndex]
        : undefined;
    const c = f.cells?.[i],
      id = c?.id ?? f.id;
    return {
      identity: id,
      onLeave: navigation.leaveHere,
      onDefinition: (offset) => symbols.goToDefinition(id, offset),
      onReferences: (offset) => symbols.findReferences(id, offset),
      onFix: applyFix,
      onCodeMenu: (view, offset, x, y) => {
        const items = codeActions(view, offset, {
          rename: () => symbols.renameSymbol(id, offset),
          definition: () => symbols.goToDefinition(id, offset),
          references: () => symbols.findReferences(id, offset),
          codeMap: () => commands.codeMap(id, offset),
          editVisually: () => commands.codeMap(id, offset, true),
          tryFunction: () => commands.tryFunction(offset),
          find: () => searchEditor(view),
          format: () => format(id),
          authors: lineAuthors.toggle(f),
          busy: r.busy,
          symbol: onSymbol(c?.source ?? f.source, offset),
          notify,
        });
        openMenu("code", items, x, y, { view });
      },
      coverage:
        r.panel === "Coverage" && r.coverage?.file.id === f.id
          ? r.coverage.lines.filter((l) => l.cell === i)
          : undefined,
      playbackLine:
        (c ? undefined : debug.lineIn(f.id)) ??
        (highlighted?.cell === i ? highlighted.line : undefined),
      valueOf: c ? undefined : (name) => debug.valueOf(f.id, name),
      breakpoints: canStop ? (debug.marks[f.id] ?? noMarks) : undefined,
      onBreakpoint: (line) => debug.toggle(f.id, line),
      onMoveBreakpoints: (marks) => debug.change(f.id, marks),
      onBreakpointMenu: (line, x, y) => {
        const mark = debug.marks[f.id]?.find((mark) => mark.line === line);
        openMenu(
          "breakpoint",
          [
            {
              label: mark ? t("Remove breakpoint") : t("Add breakpoint"),
              key: "F9",
              do: () => debug.toggle(f.id, line),
            },
            {
              label: mark?.condition
                ? t("Change the condition…")
                : t("Stop only if…"),
              do: () => {
                if (!mark) debug.toggle(f.id, line);
                setCondition(`${f.id}:${line}`);
                setSide("Debugger");
              },
            },
          ],
          x,
          y,
        );
      },
      before:
        c || fileChanges.shown?.id !== f.id
          ? undefined
          : fileChanges.shown.before,
      onChangeCounts: fileChanges.setCounts,
      authors: lineAuthors.shown?.id === f.id ? lineAuthors.shown : undefined,
      onCommit: (start) =>
        showDialog({
          type: "commits",
          path: committedPath(repository, f),
          start,
        }),
      complete: (text, pos, kind) => r.complete(f, i, text, pos, kind),
      completionScope: {
        file: f,
        files: w.files,
        libraries: userLibraries.list,
      },
      text: c?.source ?? f.source,
      latest: () => shared.textNow(id),
      readOnly: !shared.mayEdit,
      name: c
        ? `cell-${i + 1}${languageOf(f) === "c++" ? ".cpp" : ".c"}`
        : f.name,
      settings: s,
      md: f.name.endsWith(".md"),
      problems:
        !c || shownProblems.owner === f.id
          ? shownProblems.problems
          : emptyProblems,
      onSleep: (wake) => editors.current.sleeps(id, wake),
      onReady: (v) => {
        if (v) {
          editors.current.ready(id, v);
          shared.drawCarets();
        } else editors.current.gone(id);
      },
      onFocus: () => {
        select(id);
      },
      vim: vim.host,
      onVimFailed: vim.onFailed,
      onPosition: (a, b) => {
        navigation.setPosition([a, b]);
        shared.moved(id);
      },
      onRun: (advance) => {
        r.run(f, c ? i : undefined);
        if (c && advance) {
          if (f.cells?.[i + 1]) navigation.focusCell(f.cells[i + 1].id);
          else addCell.current("code");
        }
      },
      onChange: (text) => writeText(f.id, c?.id, text),
    };
  }

  const fileContents = (doc: Doc) => {
    const changes =
      fileChanges.shown?.id === doc.id ? fileChanges.shown : undefined;
    if (doc.cells && changes)
      return (
        <NotebookChanges
          key={doc.id}
          file={doc}
          shown={changes}
          close={fileChanges.hide}
        />
      );
    if (doc.cells)
      return (
        <Notebook
          key={doc.id}
          file={doc}
          active={selected}
          chooseMode={() => showDialog({ type: "execution" })}
          select={select}
          change={(cells) =>
            patchFile(doc.id, (now) =>
              withCells(now, mergeCells(doc.cells!, cells, now.cells ?? [])),
            )
          }
          editor={(i) => editor(doc, i)}
          runner={r}
          // Commands from outside go to the notebook in use.
          revealRef={doc === file ? navigation.revealCell : unusedReveal}
          addRef={doc === file ? addCell : unusedAdd}
          focusCell={navigation.focusCell}
          notify={notify}
          minimap={s.minimap}
        />
      );
    return (
      <FileContents
        key={doc.id}
        file={doc}
        files={w.files}
        views={fileViews.of(doc)}
        open={open}
        showText={(line, col) => {
          fileViews.showText(doc);
          open({ doc, line, col });
        }}
        download={() => commands.exportFile()}
        editor={() => (
          <>
            {changes && (
              <ChangesBar
                shown={changes}
                counts={fileChanges.counts}
                view={() => editors.current.get(doc.id)}
                close={fileChanges.hide}
              />
            )}
            {doc.name.endsWith(".c") && (
              <LanguageOffer
                file={doc}
                newName={cppName(w, doc)}
                rename={() => naming.renameToCpp(doc)}
              />
            )}
            <Editor key="editor" {...editor(doc)} />
          </>
        )}
        exportMenu={
          isMarkdown(doc)
            ? (e) => menuAt("export", exportActions(commands, doc), e, true)
            : undefined
        }
      />
    );
  };

  const palette = useTheme(s);
  useMotionSpeed(s.motionSpeed);
  useMinimapLook(s.minimapLook);
  useCodeFont(s.codeFont);
  // The next loading screen appears before the settings can be read.
  useEffect(
    () => rememberLook({ ...palette, motion: motionScale(s.motionSpeed) }),
    [palette, s.motionSpeed],
  );
  useEffect(() => {
    document.title = (file ? file.name + " · " : "") + "CLOVER NOTEBOOK";
    const tab = document.querySelector(".tab.current");
    if (tab) reveal(tab);
  }, [file?.name, w.active]);
  // The editor can be behind the terminal's own window. Browsers may ignore
  // this, and then the user switches windows.
  const openFromTerminal = (location: Location) => {
    open(location);
    if (terminalView) window.focus();
  };
  const terminal = (
    <Terminal
      r={r}
      problems={shownProblems.problems}
      s={s}
      onProblem={onProblem}
      onFix={applyFix}
      addHeaderFolder={(folder) => {
        setWorkspace((old) => {
          const built =
            old.files.find((f) => f.id === shownProblems.owner)?.name ?? "";
          const { include, defines } = projectOptions(old.files, built);
          return changeProject(old, built, {
            include: [...include.filter((other) => other !== folder), folder],
            defines,
          });
        });
        r.clearProblems();
        notify(
          t(
            "Added {folder} to the header folders of this project. Run again.",
            {
              folder,
            },
          ),
        );
      }}
      isKept={(file) => isKept(w, file)}
      keepWritten={keepWritten}
      openSource={(doc) => openFromTerminal({ doc })}
      jumpToAnalysis={(cell, line) => {
        const source = r.coverage?.file ?? r.profile?.file;
        const doc = w.files.find((f) => f.id === source?.id);
        if (doc) openFromTerminal({ doc, cell: doc.cells?.[cell]?.id, line });
      }}
      dock={(dock) => changeSettings({ dock })}
      detach={commands.detachTerminal}
      pin={commands.pinTerminal}
      onTop={terminalWindow.onTop}
      reattach={terminalView && terminalWindow.close}
      notify={notify}
      openMenu={(e, items) => contextMenu(e, "terminal", items)}
      showPlants={(terminalLife) => changeSettings({ terminalLife })}
    />
  );
  const toast = notice && (
    <Notice notice={notice} dismiss={dismissNotice} ref={rise} />
  );
  const menuInTerminal = !!terminalView && menu?.page === terminalView;
  const openedMenu = menu && (
    <Menu
      menu={menu}
      items={
        menu.id === "minimap"
          ? minimapActions(commands, s)
          : (menus[menuButtons[menu.id] ?? (menu.id as MenuName)] ?? menu.items)
      }
      zoom={s.zoom}
      changeZoom={(step) => changeSettings({ zoom: changeZoom(s.zoom, step) })}
      close={closeMenu}
      onDismiss={() => {
        if (selection.selecting) selection.selectAll(false);
      }}
      beforeAction={() => {
        if (menu.id === "explorer") sidebarRef.current?.focus();
      }}
    />
  );
  const appearance = {
    "data-density": s.density,
    "data-ligatures": s.ligatures ? undefined : "off",
    "data-glass": s.liquidGlass ? "liquid" : undefined,
    style: {
      "--font": rem(s.font),
      "--glass-transparency": s.glassTransparency + "%",
    } as React.CSSProperties,
  };
  const layout = (
    <div
      ref={root}
      {...appearance}
      className={focused ? "app focus-view" : "app"}
      onClickCapture={(e) => {
        if (!selection.selecting || dialog) return;
        const target = e.target as Element;
        // Leave selection gestures and the Explorer menu in charge of their own state.
        if (
          target.closest(
            ".file-check, .selection-menu, .file-row .icon, .folder-row",
          )
        )
          return;
        if (menu?.id === "explorer" && target.closest('[role="menu"]')) return;
        if (
          (e.shiftKey || e.ctrlKey || e.metaKey) &&
          target.closest(".file-name")
        )
          return;
        selection.selectAll(false);
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        drop(e.dataTransfer);
      }}
    >
      <input
        type="file"
        multiple
        hidden
        ref={filePicker}
        onChange={(e) => {
          void importFiles([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
      {focused && (
        <IconButton
          className="exit-focus"
          label={t("Exit focus view (Esc)")}
          textLabel={t("Exit focus")}
          onClick={toggleFocus}
        >
          <Minimize />
        </IconButton>
      )}
      <TopBar
        file={file}
        program={target}
        programName={file?.cells ? undefined : chosen?.name}
        choosePrograms={chooseProgram}
        language={language}
        settings={s}
        runner={r}
        menus={menus}
        openMenu={menu?.id}
        menuAt={menuAt}
        commands={commands}
      >
        {together.available &&
          !(visit && together.guest?.state.phase === "over") && (
            <TogetherButton
              members={members}
              asking={together.host?.state.asking.length ?? 0}
              open={() => showDialog({ type: "together" })}
            />
          )}
        {cloverAccount && (
          <CloverAccountButton
            account={cloverAccount}
            open={menu?.id === "clover-account"}
            openMenu={(e) =>
              menuAt(
                "clover-account",
                cloverAccountMenu(cloverAccount, accountChoices),
                e,
                true,
              )
            }
          />
        )}
      </TopBar>
      <div className="workbench">
        <NavigationRail
          key={narrow ? "overlay" : "docked"}
          narrow={narrow}
          side={side}
          visiting={!!visit}
          select={(item) =>
            item === "Search" && side !== "Search"
              ? searchWorkspace()
              : commands.toggleSide(item)
          }
          shortcuts={() => showDialog({ type: "keys" })}
          nextScheme={themes[s.otherTheme].scheme}
          toggleTheme={() => changeSettings(chooseTheme(s, s.otherTheme))}
          settings={() => commands.showSettings()}
          account={
            account && {
              login: account.login,
              picture: <AccountPicture account={account} />,
              open: (e) => accountMenu(e, "bar"),
            }
          }
        />
        {side && narrow && (
          <div
            className="side-shade"
            ref={fade}
            onClick={() => setSide(null)}
          />
        )}
        {side && (
          <Sidebar
            {...textReplacement}
            side={side}
            workspace={w}
            file={file}
            c23={isC23(s.standard)}
            narrow={narrow}
            close={() => setSide(null)}
            open={open}
            create={() => naming.create()}
            createFolder={() => naming.create("New folder")}
            tree={tree}
            explorer={{
              workspaceMenu: (e) =>
                contextMenu(
                  e,
                  "explorer",
                  workspaceActions(commands, w, explorerState),
                ),
              folderMenu: (e, folder) =>
                contextMenu(
                  e,
                  "explorer",
                  folderActions(commands, folder, explorerState),
                ),
              renameFile: (f) => naming.create("Rename file", f),
              renameFolder: naming.renameFolder,
              move: (entry, folder) => {
                // Dropping is quick, so show first what it changes elsewhere.
                if (naming.moveUpdates(entry, folder).length)
                  return showDialog({ type: "move", entry, to: folder });
                const problem = naming.moveEntry(entry, folder);
                if (problem) notify(problem, "error");
              },
            }}
            functionMenu={(e, offset) =>
              contextMenu(e, "outline", [
                {
                  label: t("Try this function"),
                  icon: <ChartSpline />,
                  do: () => commands.tryFunction(offset),
                },
              ])
            }
            importFiles={commands.pickFiles}
            sidebarRef={sidebarRef}
            selection={selection}
            onFileKey={fileCommands.onFileKey}
            paste={
              fileCommands.canPaste
                ? () => fileCommands.pasteFiles()
                : undefined
            }
            fileMenu={(e, files) =>
              contextMenu(e, "explorer", explorerActions(files))
            }
            menuOpen={!!menu}
            selectionMenu={(e, files) =>
              menuAt("explorer", explorerActions(files), e)
            }
            switchWorkspace={
              others.length
                ? () => showDialog({ type: "workspaces" })
                : undefined
            }
            renameWorkspace={
              visit ? undefined : () => naming.create("Rename workspace")
            }
            userLibraries={{
              list: userLibraries.list,
              states: libraryChecks.states,
              add: () => showDialog({ type: "add-library" }),
              update: (library) =>
                showDialog({ type: "add-library", update: library }),
              check: (library) => void libraryChecks.check(library),
              copy: (library) => {
                const folder = addFolder(
                  // A folder can't end like a file.
                  library.name.replaceAll(".", "-"),
                  library.files,
                );
                notify(t("Copied to the folder {folder}", { folder }));
              },
              remove: (library) =>
                showDialog({ type: "remove-library", library }),
            }}
            insert={include}
            checkLibraries={(language, header) =>
              showDialog({ type: "library-check", language, header })
            }
            example={(name, text) => {
              setWorkspace((old) =>
                insertFile(old, newDoc(unique(name, w.files, w.folders), text)),
              );
              hideOverlay();
            }}
            history={{
              steps: history.steps,
              saveSnapshot: () => file && fileCommands.snapshot([file]),
              goBack: fileCommands.goBack,
              openCopy: (step) => fileCommands.duplicate([step.file]),
              clear: () => showDialog({ type: "clear" }),
            }}
          >
            {side === "GitHub" && (
              <GitHubPanel
                keys={repositoryKeys}
                signIn={signIn}
                account={account}
                accountMenu={(e) => accountMenu(e, "panel")}
                signOut={signOut}
                newRepository={() => showDialog({ type: "new-repository" })}
                repository={repository}
                list={repositoryList}
                busy={r.busy}
                notify={notify}
                addKey={() => showDialog({ type: "add-key" })}
                showFiles={() => setSide("Explorer")}
                menu={(e, workspace) =>
                  contextMenu(
                    e,
                    "explorer",
                    repositoryActions(commands, workspace, {
                      current: workspace === w,
                      blocked: r.busy || !!repository.opening,
                      show: () =>
                        workspace === w
                          ? setSide("Explorer")
                          : repository.show(workspace),
                      openCopy: () =>
                        void repository.open(workspace.repository!.path, {
                          copy: true,
                        }),
                    }),
                  )
                }
              />
            )}
            {side === "Commit" && (
              <CommitPanel
                repository={repository}
                open={(path, cell, line) => {
                  const doc = w.files.find((f) => f.name === path);
                  if (doc) open({ doc, cell, line });
                }}
                showChange={(change) => void fileChanges.show(change)}
                loading={fileChanges.loading}
                chooseRepository={commands.showRepositories}
                showDialog={showDialog}
              />
            )}
            {side === "Debugger" && (
              <DebuggerPanel
                debug={debug}
                files={w.files}
                start={
                  r.busy || !isRunnable(target) || target?.cells
                    ? undefined
                    : commands.debug
                }
                open={(doc, line) => open({ doc, line })}
                editing={condition}
                edit={setCondition}
              />
            )}
            {side === "Variables" && (
              <Variables
                key={file?.id}
                file={isRunnable(file) ? file : undefined}
                watches={r.watches}
                busy={r.busy}
              />
            )}
          </Sidebar>
        )}
        <main>
          <TabBar
            workspace={w}
            file={file}
            save={visit ? undefined : save}
            menus={menus}
            menuAt={menuAt}
            fileMenu={(e, files) =>
              contextMenu(e, "doc", fileActions(commands, files))
            }
            commands={commands}
          />
          {together.host && (
            <AskingBar host={together.host} settled={askingSettled} />
          )}
          {visit && together.guest && (
            <VisitBar
              guest={together.guest}
              person={visit.person}
              leave={together.stop}
              keep={keepVisited}
              close={endVisit}
            />
          )}
          {w.untrusted && (
            <TrustBar ask={() => showDialog({ type: "trust" })} />
          )}
          {debug.active && (
            <DebugBar
              debug={debug}
              stop={() => r.stop()}
              showPlace={() => {
                const doc = w.files.find(
                  ({ name }) => name === debug.frame?.file,
                );
                if (doc) open({ doc, line: debug.frame?.line });
              }}
            />
          )}
          <div
            className={"content " + (s.dock === "Right" ? "split" : "")}
            onContextMenu={(e) => {
              const map = (e.target as Element).closest(".minimap");
              if (!map) return;
              e.preventDefault();
              // Beside the map, so that every change can be seen on it.
              menuBeside(
                "minimap",
                minimapActions(commands, s),
                map.getBoundingClientRect(),
                e.clientY,
              );
            }}
          >
            {file ? (
              <div className="beside-trial">
                <SideBySide
                  shown={shownFiles}
                  active={file.id}
                  activate={(doc) => {
                    setWorkspace((old) => openTabs(old, doc));
                    navigation.showPosition(doc.id);
                  }}
                  close={(doc) => setWorkspace((old) => closeSide(old, doc))}
                >
                  {fileContents}
                </SideBySide>
                {trial.trial && trial.file && !w.untrusted && (
                  <Suspense fallback={null}>
                    <TryFunction
                      key={trial.trial.key}
                      name={trial.trial.name}
                      parameters={trial.trial.parameters}
                      file={trial.file}
                      workspace={w}
                      settings={s}
                      busy={r.busy}
                      build={r.buildAlone}
                      close={() => {
                        trial.close();
                        currentEditor()?.focus();
                      }}
                    />
                  </Suspense>
                )}
              </div>
            ) : (
              <StartPage
                workspace={w}
                language={s.language}
                commands={commands}
              />
            )}
            {r.panel && !terminalView && terminal}
          </div>
        </main>
      </div>
      <StatusBar
        file={file}
        language={language}
        editing={!View}
        settings={s}
        runner={r}
        problems={shownProblems.problems}
        position={navigation.position}
        vimMode={vim.mode}
        sync={sync.status}
        repository={repository}
        commands={commands}
      />
      {!menuInTerminal && openedMenu}
      {dialog?.type === "code-map" && file && (
        <Suspense fallback={null}>
          <CodeMap
            file={file}
            files={w.files}
            project={s.project}
            cursor={dialog}
            indent={s.indent}
            busy={r.busy}
            commit={(patch) => patchFile(file.id, patch, { kind: "visual" })}
            open={open}
            close={close}
          />
        </Suspense>
      )}
      {dialog?.type === "references" && (
        <ReferencesDialog
          files={dialog.files}
          target={dialog.target}
          close={close}
          jumpTo={(location) => {
            close();
            if (!dialog.files.every((f) => w.files.includes(f)))
              return notify(
                t("A file changed. Find references again."),
                "hint",
              );
            open(location);
          }}
        />
      )}
      {dialog?.type === "rename-symbol" && (
        <RenameSymbol
          plan={dialog.plan}
          close={close}
          commit={(changed, name) => {
            const current = w.files.filter(isCSource);
            if (
              r.busy ||
              current.length !== dialog.plan.files.length ||
              !current.every((f) => dialog.plan.files.includes(f))
            )
              throw Error(
                t("A file changed. Close this preview and try again."),
              );
            if (changed.length > historyLimit)
              throw Error(
                t(
                  "This changes {count} files, and History can only keep {historyLimit} of them.",
                  { count: changed.length, historyLimit },
                ),
              );
            const cause: Cause = {
              kind: "symbol",
              detail: `${dialog.plan.target.name} → ${name}`,
              keep: true,
            };
            for (const f of changed) patchFile(f.id, () => f, cause);
            close();
          }}
        />
      )}
      {dialog?.type === "import" && (
        <ImportPreview
          batch={dialog.batch}
          workspace={w}
          busy={r.busy}
          close={close}
          apply={(destination) => applyImport(dialog.batch, destination)}
        />
      )}
      {dialog?.type === "workspaces" && (
        <WorkspacesDialog
          current={w}
          others={others}
          busy={r.busy}
          switchTo={switchTo}
          close={close}
        />
      )}
      {dialog?.type === "name" && (
        <NameDialog
          purpose={dialog.purpose}
          initial={dialog.name}
          folder={dialog.folder}
          folders={folders}
          updates={
            dialog.purpose === "Rename file" ||
            dialog.purpose === "Rename folder"
              ? (name) => naming.nameUpdates(dialog, name)
              : undefined
          }
          submit={(name, location, skipped, visual) =>
            naming.submitName(dialog, name, location, skipped, visual)
          }
          close={close}
        />
      )}
      {dialog?.type === "move" && (
        <MoveDialog
          entry={dialog.entry}
          to={dialog.to}
          folders={folders}
          updates={(folder) => naming.moveUpdates(dialog.entry, folder)}
          submit={(folder, skipped) => {
            const problem = naming.moveEntry(dialog.entry, folder, skipped);
            if (!problem) close();
            return problem;
          }}
          close={close}
        />
      )}
      {dialog?.type === "delete" && (
        <DeleteDialog
          files={dialog.files}
          folder={dialog.folder}
          confirm={() => {
            fileCommands.confirmDelete(dialog.files, dialog.folder);
            close();
          }}
          close={close}
        />
      )}
      {dialog?.type === "clear" && (
        <ClearHistoryDialog
          confirm={() => {
            history.clear();
            close();
          }}
          close={close}
        />
      )}
      {dialog?.type === "pin-terminal" && (
        <PinTerminalDialog
          confirm={() => {
            close();
            dismissNotice();
            commands.pinTerminal?.();
          }}
          close={close}
        />
      )}
      {dialog?.type === "settings" && (
        <Preferences
          s={s}
          change={changeSettings}
          close={close}
          start={dialog.tab}
          openSetup={() => showDialog({ type: "setup", language })}
          openProject={() => showDialog({ type: "project" })}
          startTour={commands.startTour}
        />
      )}
      {dialog?.type === "project" && (
        <ProjectDialog
          workspace={w}
          program={program}
          save={(options, programs) =>
            setWorkspace((old) => saveProject(old, options, programs))
          }
          openFile={(path) => {
            const doc = w.files.find((f) => f.name === path);
            if (doc) open({ doc });
          }}
          close={close}
        />
      )}
      {dialog?.type === "setup" && (
        <SetupDialog
          settings={s}
          language={dialog.language}
          change={changeSettings}
          close={() => {
            if (file && dialog.visualFile === file.id)
              showDialog({ type: "code-map", unit: file.id, edit: true });
            else close();
          }}
        />
      )}
      {touring && (
        <Tour
          narrow={narrow}
          side={side}
          showSide={setSide}
          panel={r.panel}
          showPanel={r.setPanel}
          openTutorial={(kind) => {
            close();
            void commands.openTutorial(kind);
          }}
          close={close}
        />
      )}
      {!file && !s.welcomed && (
        <TourInvite
          accept={commands.startTour}
          decline={() => changeSettings({ welcomed: true })}
        />
      )}
      {dialog?.type === "execution" && file?.cells && (
        <ExecutionModeDialog
          file={file}
          close={close}
          change={(mode) => r.restart(file, mode)}
        />
      )}
      {dialog?.type === "palette" && (
        <Palette
          files={w.files.map((f) => ({
            label: f.name,
            do: () => open({ doc: f }),
            icon: <FileIcon name={f.name} />,
          }))}
          sources={w.files}
          open={open}
          actions={[
            ...Object.values(menus)
              .flat()
              .filter((action) => !action.zoomRow),
            ...paletteActions(commands, s),
            ...accountChoices,
          ]}
          close={close}
        />
      )}
      {dialog?.type === "storage" && (
        <StorageDialog
          space={space}
          save={save}
          exportWorkspace={commands.exportWorkspace}
          sync={() => showDialog({ type: "sync" })}
          close={close}
        />
      )}
      {dialog?.type === "desktop" && (
        <DesktopDialog
          workspace={dialog.workspace}
          exportWorkspace={commands.exportWorkspace}
          close={close}
        />
      )}
      {dialog?.type === "sync" && (
        <SyncDialog
          sync={sync}
          signIn={signIn}
          syncSettings={s.syncSettings}
          changeSettings={changeSettings}
          close={close}
        />
      )}
      {dialog?.type === "add-key" && (
        <AddKeyDialog keys={repositoryKeys} notify={notify} close={close} />
      )}
      {dialog?.type === "new-repository" && (
        <NewRepositoryDialog
          keys={repositoryKeys.all}
          signedIn={signIn.signedIn}
          login={account?.login}
          taken={(repositoryList.found ?? []).map(({ path }) => basename(path))}
          fetcher={signIn.fetcher}
          onCreate={({ path }) => {
            void repository.open(path);
            // It must be there to click on if it can't be opened yet.
            repositoryList.load();
          }}
          onGoToGitHub={() =>
            // Back from there, the new one should be in the list.
            addEventListener("focus", () => repositoryList.load(), {
              once: true,
            })
          }
          close={close}
        />
      )}
      {dialog?.type === "open-link" && (
        <OpenLinkDialog
          link={dialog.link}
          repository={repository}
          signIn={signIn}
          retry={() => void links.openRepository(dialog.link)}
          close={close}
        />
      )}
      {dialog?.type === "together" && (
        <TogetherDialog
          together={together}
          suggested={account?.login ?? ""}
          start={shareWorkspace}
          goTo={(member) => goToMember(member.id)}
          notify={notify}
          close={close}
        />
      )}
      {dialog?.type === "join" && (
        <JoinDialog
          invitation={dialog.invitation}
          together={together}
          suggested={account?.login ?? ""}
          close={close}
        />
      )}
      {dialog?.type === "trust" && w.untrusted && (
        <TrustDialog
          untrusted={w.untrusted}
          running={!!dialog.run}
          confirm={() => {
            wantedRun.current = dialog.run;
            setWorkspace(trust);
            close();
          }}
          close={close}
        />
      )}
      {dialog?.type === "deleted-file" && (
        <DeletedFileDialog file={dialog.file} close={close} />
      )}
      {dialog?.type === "commits" && (
        <CommitsDialog
          repository={repository}
          path={dialog.path}
          start={dialog.start}
          take={(version) => {
            const problem = versionProblem(w, version);
            if (problem) return notify(problem, "error");
            history.because({ kind: "restored" })((old) =>
              takeVersion(old, version),
            );
            close();
            notify(
              t("{name} is as it was in that commit. Undo it in History.", {
                name: basename(version.name),
              }),
            );
          }}
          close={close}
        />
      )}
      {dialog?.type === "forget-aside" && (
        <ForgetAsideDialog
          aside={dialog.aside}
          confirm={() => {
            repository.uncommitted.forget(dialog.aside.id);
            close();
          }}
          close={close}
        />
      )}
      {dialog?.type === "new-branch" && (
        <NewBranchDialog repository={repository} close={close} />
      )}
      {dialog?.type === "switch-branch" && (
        <SwitchBranchDialog
          repository={repository}
          branch={dialog.branch}
          close={close}
        />
      )}
      {repository.clash && (
        <ClashDialog
          files={repository.clash.clashes}
          choose={repository.settleClash}
        />
      )}
      {dialog?.type === "remove-repository" && (
        <RemoveRepositoryDialog
          workspace={dialog.workspace}
          confirm={() => {
            close();
            removeRepository(dialog.workspace);
          }}
          close={close}
        />
      )}
      {dialog?.type === "library-check" && (
        <Suspense>
          <LibraryCheck
            header={dialog.header}
            language={dialog.language}
            c23={isC23(s.standard)}
            close={close}
          />
        </Suspense>
      )}
      {dialog?.type === "print" && (
        <Suspense>
          <PrintDialog
            workspace={w}
            chosen={dialog.files}
            settings={s}
            change={(print) => changeSettings({ print })}
            notify={notify}
            close={close}
          />
        </Suspense>
      )}
      {dialog?.type === "add-library" && (
        <Suspense>
          <AddLibraryDialog
            workspace={w}
            libraries={userLibraries.list}
            update={dialog.update}
            keys={repositoryKeys.all}
            repositories={(repositoryList.found ?? []).map(({ path }) => path)}
            fetcher={signIn.fetcher}
            add={(library) => void addLibrary(library)}
            startExample={(language) => void startExampleLibrary(language)}
            close={close}
          />
        </Suspense>
      )}
      {dialog?.type === "remove-library" && (
        <RemoveLibraryDialog
          library={dialog.library}
          files={w.files}
          confirm={() => {
            void userLibraries.remove(dialog.library);
            close();
          }}
          close={close}
        />
      )}
      {dialog?.type === "keys" && <ShortcutsDialog close={close} />}
      {dialog?.type === "about" && <AboutDialog close={close} />}
      {dialog?.type === "news" && <NewsDialog id={dialog.id} close={close} />}
      {dialog?.type === "guide" && (
        <GuideDialog id={dialog.id} commands={commands} close={close} />
      )}
      {dragging && (
        <div className="drop" ref={fade}>
          <BrandMark />
          {t("Drop files to open")}
        </div>
      )}
      {r.busy && !debug.stopped && (
        <button
          className="progress"
          ref={rise}
          onClick={() => commands.showPanel("Terminal")}
        >
          <LoaderCircle className="spin" />
          {r.status}
        </button>
      )}
      {save.showTip && (
        <div className="toast save-tip" role="status" ref={rise}>
          <CloudCheck />{" "}
          {t(
            "Clover saves automatically in this browser. You can keep typing.",
          )}
        </div>
      )}
      {toast}
      {terminalView &&
        createPortal(
          <div className="app" {...appearance}>
            {terminal}
            {menuInTerminal && openedMenu}
            {toast}
          </div>,
          terminalView.document.getElementById("root")!,
        )}
    </div>
  );
  return (
    <ThemePalette value={palette}>
      <TextOnly value={textOnly}>{layout}</TextOnly>
    </ThemePalette>
  );
}
