// Between the texts of wxWidgets and ours, which are UTF-8.
#pragma once
#include <string>
#include <wx/string.h>

namespace clover {

inline std::string toUtf8(const wxString &text) {
    const wxScopedCharBuffer bytes = text.utf8_str();
    return std::string(bytes.data(), bytes.length());
}
/** Bytes that are not UTF-8 are shown too, as what they mean in Latin-1. */
inline wxString fromUtf8(const std::string &text) {
    wxString found = wxString::FromUTF8(text.data(), text.size());
    if (found.empty() && !text.empty()) found = wxString(text.data(), wxConvISO8859_1, text.size());
    return found;
}

} // namespace clover
