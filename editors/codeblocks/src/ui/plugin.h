// The plugin itself: opens notebooks in Code::Blocks.
#pragma once
#include <cbplugin.h>
#include <memory>

namespace clover {
class ButtonFilter;
}

class NotebookPlugin : public cbMimePlugin {
public:
    NotebookPlugin();
    ~NotebookPlugin() override;

    bool CanHandleFile(const wxString &filename) const override;
    int OpenFile(const wxString &filename) override;
    bool HandlesEverything() const override { return false; }

    int GetConfigurationGroup() const override { return cgEditor; }
    cbConfigurationPanel *GetConfigurationPanel(wxWindow *parent) override;

protected:
    void OnAttach() override;
    void OnRelease(bool appShutDown) override;

private:
    void BuildMenu(wxMenuBar *menuBar) override;
    void onNew(wxCommandEvent &event);
    void onActivated(CodeBlocksEvent &event);
    void onSettings(CodeBlocksEvent &event);
    void onProject(CodeBlocksEvent &event);

    std::unique_ptr<clover::ButtonFilter> filter;
};
