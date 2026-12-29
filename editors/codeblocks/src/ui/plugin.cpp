#include "plugin.h"
#include "notebooktab.h"
#include "settings.h"
#include <sdk.h>
#ifndef CB_PRECOMP
#include <cbproject.h>
#include <editormanager.h>
#include <filefilters.h>
#include <globals.h>
#include <manager.h>
#include <projectmanager.h>
#endif
#include <wx/eventfilter.h>
#include <wx/menu.h>
#include <wx/xrc/xmlres.h>

using namespace clover;

namespace {
PluginRegistrant<NotebookPlugin> registrant("Notebooks");
const int idNewC = wxNewId(), idNewCpp = wxNewId();
} // namespace

namespace clover {

/** Without an open project, Build and Run of Code::Blocks are about the open
    file. This makes them so for notebooks too. */
class ButtonFilter : public wxEventFilter {
public:
    ButtonFilter()
        : run(XRCID("idCompilerMenuRun")), buildAndRun(XRCID("idCompilerMenuCompileAndRun")),
          abort(XRCID("idCompilerMenuKillProcess")) {
        wxEvtHandler::AddFilter(this);
    }
    ~ButtonFilter() override { wxEvtHandler::RemoveFilter(this); }

    int FilterEvent(wxEvent &event) override {
        const wxEventType type = event.GetEventType();
        if (type != wxEVT_MENU && type != wxEVT_UPDATE_UI) return Event_Skip;
        const int id = event.GetId();
        if (id != run && id != buildAndRun && id != abort) return Event_Skip;
        if (Manager::IsAppShuttingDown()) return Event_Skip;
        NotebookTab *tab = NotebookTab::active();
        if (!tab || Manager::Get()->GetProjectManager()->GetActiveProject()) return Event_Skip;
        if (type == wxEVT_UPDATE_UI) {
            static_cast<wxUpdateUIEvent &>(event).Enable(tab->running() == (id == abort));
            return Event_Processed;
        }
        if (id == abort) tab->stop();
        else if (id == run) tab->runActive();
        else tab->runAll();
        return Event_Processed;
    }

private:
    const int run, buildAndRun, abort;
};

} // namespace clover

NotebookPlugin::NotebookPlugin() = default;
NotebookPlugin::~NotebookPlugin() = default;

bool NotebookPlugin::CanHandleFile(const wxString &filename) const { return NotebookTab::isNotebook(filename); }

int NotebookPlugin::OpenFile(const wxString &filename) { return NotebookTab::open(filename) ? 0 : -1; }

cbConfigurationPanel *NotebookPlugin::GetConfigurationPanel(wxWindow *parent) { return settingsPanel(parent); }

void NotebookPlugin::OnAttach() {
    FileFilters::Add(_("C and C++ notebooks"), "*.ccnb;*.cppcnb");
    filter = std::make_unique<ButtonFilter>();
    Bind(wxEVT_MENU, &NotebookPlugin::onNew, this, idNewC);
    Bind(wxEVT_MENU, &NotebookPlugin::onNew, this, idNewCpp);
    using Sink = cbEventFunctor<NotebookPlugin, CodeBlocksEvent>;
    Manager *manager = Manager::Get();
    manager->RegisterEventSink(cbEVT_EDITOR_ACTIVATED, new Sink(this, &NotebookPlugin::onActivated));
    manager->RegisterEventSink(cbEVT_SETTINGS_CHANGED, new Sink(this, &NotebookPlugin::onSettings));
    for (const wxEventType type : {cbEVT_PROJECT_ACTIVATE, cbEVT_PROJECT_CLOSE, cbEVT_PROJECT_OPTIONS_CHANGED,
                                   cbEVT_PROJECT_TARGETS_MODIFIED, cbEVT_BUILDTARGET_SELECTED})
        manager->RegisterEventSink(type, new Sink(this, &NotebookPlugin::onProject));
}

void NotebookPlugin::OnRelease(bool appShutDown) {
    filter.reset();
    if (!appShutDown) {
        // Tabs can't stay without the code that draws them, so nothing here can be canceled.
        EditorManager *editors = Manager::Get()->GetEditorManager();
        for (int i = editors->GetEditorsCount() - 1; i >= 0; --i)
            if (auto *tab = dynamic_cast<NotebookTab *>(editors->GetEditor(i))) {
                while (tab->GetModified() &&
                       cbMessageBox(wxString::Format(_("%s closes together with the plugin.\n\nSave the changes?"), tab->GetShortName()),
                                    _("Save file"), wxYES_NO | wxICON_QUESTION | wxSTAY_ON_TOP) == wxID_YES &&
                       !tab->Save()) {
                }
                editors->Close(tab, true);
            }
    }
    removeWorkFolder();
}

void NotebookPlugin::BuildMenu(wxMenuBar *menuBar) {
    // Below the files that File > New already has
    wxMenu *menu = nullptr;
    wxMenuItem *file = menuBar->FindItem(XRCID("idFileNewFile"), &menu);
    if (!file || !menu) return;
    std::size_t at = 0;
    for (const wxMenuItem *item : menu->GetMenuItems()) {
        ++at;
        if (item == file) break;
    }
    menu->Insert(at, idNewC, _("C notebook"), _("Create a notebook with cells of C"));
    menu->Insert(at + 1, idNewCpp, _("C++ notebook"), _("Create a notebook with cells of C++"));
}

void NotebookPlugin::onNew(wxCommandEvent &event) {
    NotebookTab::create(event.GetId() == idNewC ? Language::c : Language::cpp);
}

void NotebookPlugin::onActivated(CodeBlocksEvent &event) {
    if (auto *tab = dynamic_cast<NotebookTab *>(event.GetEditor())) tab->CallAfter([tab] { tab->checkFile(); });
    event.Skip();
}

void NotebookPlugin::onSettings(CodeBlocksEvent &event) {
    EditorManager *editors = Manager::Get()->GetEditorManager();
    for (int i = 0; i < editors->GetEditorsCount(); ++i)
        if (auto *tab = dynamic_cast<NotebookTab *>(editors->GetEditor(i))) {
            tab->restyle();
            tab->projectChanged();
        }
    event.Skip();
}

void NotebookPlugin::onProject(CodeBlocksEvent &event) {
    if (!Manager::IsAppShuttingDown() && ProjectManager::CanShutdown())
        CallAfter([] {
            EditorManager *editors = Manager::Get()->GetEditorManager();
            for (int i = 0; i < editors->GetEditorsCount(); ++i)
                if (auto *tab = dynamic_cast<NotebookTab *>(editors->GetEditor(i))) tab->projectChanged();
        });
    event.Skip();
}
