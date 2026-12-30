# GitHub: sync, commit and share

Three separate things, all optional:

- [Sync between devices](#sync-between-devices) keeps your workspaces the same on every computer.
- [Open a GitHub repository](#open-a-github-repository) to edit it, commit and switch branches.
- [Links that open code](#links-that-open-code) let others open your project with one click.

## Sync between devices

Choose **File → Sync with GitHub** or click **GitHub** in the status bar. Clover saves your workspaces and settings in a private repository on your own GitHub account, and your other devices load them from there. The browser talks to GitHub directly, so your code never passes through a server of Clover.

1. **Sign in with GitHub** and approve Clover.
2. **Create the repository.** The link fills in the name `clover-workspaces` and makes it private. You do this once.
3. **Let Clover use it.** Choose **All repositories** or only the ones you want. You also do this once.
4. Choose **Connect**. On your other devices, sign in and connect.

- **When it syncs** — A few seconds after you stop typing, every minute, and when you return to the tab. The status bar shows the state. Without a connection you keep working, and Clover sends the changes later. Only one tab syncs at a time.
- **On a new device** — If you have not changed the example workspace, one of your workspaces replaces it. Find the others in **File → Switch workspace**.
- **If two devices change the same file** — Both versions are kept. Yours keeps its name and GitHub’s version is added next to it, as `main-github.c`. If one device deletes a file that the other edits, the edit is kept. The repository’s commits keep every earlier version.
- **Which files** — Every type, including images and other files that are not text, byte for byte. Files on GitHub larger than 4 MiB, or with a name that Clover can’t use, stay there untouched and are listed in the sync window. If one device has a file where another has a folder of the same name, the file gets a new name.
- **On GitHub** — Each workspace is a folder of ordinary files. You can edit them there too. Clover leaves everything else in the repository alone. Deleting a workspace’s folder on GitHub does not delete the workspace: a connected device saves it again.
- **Settings** — Your theme and colors, language, code font, editor, compiler and print choices are the same in every browser and in the [desktop app](https://github.com/clover-notebook/desktop-ide), once **Settings and snippets** is on in its sync window. Two devices can change different settings at the same time. If both change the same one, the last to sync wins. On a new device, what is on GitHub wins. They are in `.clover-desktop/settings.json`, and what only the app or only the web IDE has stays in it untouched. To leave them out on one device, turn off **Sync my settings too** in the sync window.
- **What stays on the device** — Notebook outputs, History, and settings that fit one screen or one program: zoom, density, the position of the terminal, program arguments and **Link all source files**.
- **Privacy** — Clover refuses a public repository and checks again before every save. Clover can read and write files in the repositories you chose and create new ones when you ask. It can’t delete a repository or change its settings. A small [helper](../helper/sign-in.js) completes the sign-in. It stores nothing and never receives your code. The sign-in is kept in this browser until you choose **Sign out**, so do that on a shared computer. To end it everywhere, remove Clover under [Applications](https://github.com/settings/installations) on GitHub.
- **With a key instead** — If you can’t or don’t want to sign in, choose **Use a key instead** and follow the steps in the window.

## Open a GitHub repository

Open **GitHub** in the bar on the left and sign in. The panel lists your repositories, private ones included. Click one to open it as a workspace of its own, or choose **New repository** to create one. Edit and run it like any other workspace, then open **Commit** in the bar on the left, give your changes a title and, if you like, a description, and commit them to the branch. The top of this panel links to the repository on GitHub and names the branch you are on.

- **In Clover and On GitHub** — **In Clover** holds the repositories you opened, with the number of changes you have not committed. Click one to switch to it. The Explorer only shows the workspace you are in. **On GitHub** lists the others, and nothing of them is downloaded until you open one.
- **Removing one** — Choose **Remove from Clover** in the menu beside a repository. This deletes its workspace from this browser, with its History and notebook outputs, and changes nothing on GitHub. If you have changes that are not committed, Clover lists them first.
- **New repository** — It has a name already and is private, so **Create and open** is enough. Under **Advanced options** are a description, the owner, a README, a `.gitignore`, a license and the hash, SHA-1 or SHA-256. For a template or other settings, **Create it on GitHub** opens GitHub’s own page with what you already filled in. If GitHub says that Clover may not create repositories yet, follow the link to accept the new permission.
- **Without an account** — Any public repository opens from its link, under **Advanced options**. GitHub allows about 60 requests an hour from one internet connection, and opening a repository takes a few. You can edit and run the code, but not commit it.
- **Your account** — The panel shows the name and picture of the GitHub account you are connected with. The same picture appears above **Settings** in the bar on the left, with a menu to open your profile, choose repositories or sign out.
- **Choosing repositories** — Clover lists those you let it use on GitHub. Choose **Choose repositories** to add more, also for an organization. Its owner may have to approve this.
- **Key** — You can use a key instead of signing in. Choose **Use a key** under **Advanced options**, create one with the link in the window and choose the repositories you want to edit. A key belongs to one account or organization, chosen under **Resource owner**, so add a second key for a second organization. The key for sync also works for any repository you add to it on GitHub.
- **What changed in a file** — Click a file under **Commit** to see it. New lines are green, changed lines are yellow with the version before in red above them, and removed lines are red. You can keep editing, and the colors follow. The arrows above the code go from change to change, and **Hide changes** returns to the usual view. A notebook shows its cells as one text, without the parts that are the same. A deleted file opens in a window. Clover downloads the committed version from GitHub for this, so you need to be online.
- **Undo the changes of one file** — Point at it under **Commit** and choose the arrow. The file is then as in the last commit, and a deleted file is back. History still has your version.
- **Set changes aside** — **Set aside** takes all changes out of your files and keeps them in the Commit panel, for example to get the newest version or to work on something else first. **Bring back** puts them on top of your files as they are then, also on another branch. If the same lines changed meanwhile, the file shows both versions, and the changes stay set aside until you delete them. They are only in this browser.
- **Earlier commits** — The button at the top of Commit shows what each commit changed. **Use this version** puts a file into your workspace as it was then. For one file, right-click it or its tab and choose **Earlier commits**.
- **Who changed each line** — Right-click in a C or C++ file, or open the **View** menu. The names and dates of the last commits appear beside the lines, and a click on one shows that commit. This needs a GitHub account or key.
- **Pull requests** — On any branch but the main one, **Open pull request** at the top of Commit leads to the page on GitHub where you start one.
- **Branches** — Clover opens the default branch. Click its name at the top of Commit to see the others, and choose one to switch to it. **New branch** starts one from the files you have here, on GitHub too, and takes your uncommitted changes along.
- **Switching with uncommitted changes** — Clover asks where they go. **Leave** keeps them on their branch: the other branch opens as a second workspace, and choosing the first one again brings you back to them. **Bring** moves them to the other branch, where changes in different lines are combined.
- **What a commit contains** — Every file you added, changed, renamed or deleted since you opened the repository or last committed. Files you did not touch stay byte for byte the same. Notebooks are saved without their outputs once you edit them.
- **Newer version on GitHub** — Clover looks every few minutes and when you return to the tab. If others committed something, a message says so once, and an arrow stays beside the branch in the status bar. Your files change only when you choose **Get changes**.
- **Getting changes** — Choose **Get changes** under Commit to bring in what others committed. Changes in different lines are combined, and your own stay uncommitted on top. If the branch has changes you don’t have, Clover asks you to get them before it commits.
- **Conflicts** — If you and someone else changed the same lines, Clover asks before it changes anything. **See the conflict** puts both versions into the file. **Use GitHub’s version** replaces yours, which stays in History. **Ignore for now** leaves everything as it is until you choose **Get changes** again. To solve a conflict, choose **Keep yours**, **Keep GitHub’s** or **Keep both** above them. You can commit once every conflict is solved. For pictures and other files that are not text, GitHub’s version is added next to yours, as `logo-github.png`. If one side deleted a file that the other changed, the changed file stays.
- **Limits** — Up to 1,000 files and 128 MiB. Files over 4 MiB, links, submodules and names that Clover can’t use are listed under Commit and stay on GitHub as they are.
- **Not synced** — A repository’s workspace is not copied to `clover-workspaces`. Changes you have not committed are only in this browser.

## Links that open code

A link can prepare a workspace. Whoever opens it needs no account, and their own workspaces stay as they are.

```text
https://ide.clover-notebook.net/#repo=owner/name
https://ide.clover-notebook.net/#repo=owner/name&branch=main&file=src/main.c
```

- **Copy one** — Open the repository in Clover Notebook, right-click a file or its tab and choose **Copy link**. The menu beside a repository under **GitHub** has one for the repository itself. The link opens what is on GitHub, so commit your changes first.
- **Write one** — `branch` and `file` are optional. Without them, the default branch opens with its `main.c`. Write characters such as `&`, `#` or a space in a name as `%26`, `%23` and `%20`.
- **Which repositories** — Public ones, with the same limits as [without an account](#open-a-github-repository). GitHub allows about 60 requests an hour from one internet connection and opening takes five, so roughly a dozen people on the same network can open one within an hour. People who sign in have a limit of their own.
- **In the desktop app** — **File → Open in the desktop app…** opens the repository of the workspace there. For files that are only in this browser it makes a ZIP file, which the app opens. The same links with `clover-notebook://open` before the `#` start the app.
- **One file** — `#name=plot.c&code=…` opens a single file, with its text as UTF-8 in base64url. The documentation on the website uses this for its examples. The code is in the link itself and is never sent to a server.
- **Safety** — Nothing runs by itself. Code that is not from Clover Notebook opens with a warning, and Clover asks whether you trust it before anything in that workspace runs. Until then it is not synced to your GitHub account either. Every link with code of someone else gets a workspace of its own, with its own question.

What counts as our own code is decided in [official.ts](../src/links/official.ts), never by the link: the default branch of a repository that GitHub says belongs to our organization, or an example whose hash is in the list on our website. To check an example, Clover downloads that list from clover-notebook.net. The request is the same for every link and says nothing about the code.

---

[All pages of the guide](README.md)
