# The guide to Clover Notebook

Everything the online IDE does, one subject per page.

Clover Notebook is a local-first C and C++ workspace for the browser. Edit a C or C++ program or a notebook (`.ccnb` for C, `.cppcnb` for C++), compile it with Clang 22, and run it with interactive standard input. The site serves static files. Source, input and build results stay in your browser, unless you connect your GitHub account to [sync your workspaces](github.md#sync-between-devices) or [commit to a repository](github.md#open-a-github-repository), or [code together](together.md) with people you let in. The [desktop app](https://github.com/clover-notebook/desktop-ide) opens the same notebooks and projects, and runs programs directly on your computer.

**Start here**

- [First steps](first-steps.md): the start page, the tutorials, your first program and notebook
- [Make it yours](look.md): themes, fonts, zoom and motion

**Every day**

- [Write code](editor.md): suggestions, fixes, search, renaming, Vim
- [Shortcuts](shortcuts.md)
- [Files and projects](files.md): folders, history, tabs, and where your work is kept
- [Code together](together.md): several people in one workspace, with a link
- [Every file type, and printing](file-types.md): pictures, PDF, Markdown, JSON, tables
- [GitHub](github.md): sync between devices, commit to a repository, links that open code

**C and C++**

- [Compiler, C and C++](compiler.md): versions, warnings, and what doesn’t work in a browser
- [Libraries, charts, pictures and sound](included-libraries.md)
- [Add your own libraries](libraries.md)
- [Project settings](project.md): header folders and defines

**Look inside a program**

- [Debugger, checks, visualizer, coverage and profiler](debugging.md)
- [Try a function](try-a-function.md): call one function with sliders and see its answers as a graph
- [Code map and visual editor](visual.md)

**Notebooks**

- [The notebook format](ccnb.md): cells, sessions and the file
- [Notebooks in VS Code, CLion and Code::Blocks](editors.md)

**Behind the scenes**

- [Build and host it yourself](development.md), and the [builds that were published](https://github.com/clover-notebook/website-ide/actions/workflows/pages.yml)
- [How “Sign in with GitHub” was set up](github-sign-in.md)
- [Put the relay for coding together online](together-relay.md)
