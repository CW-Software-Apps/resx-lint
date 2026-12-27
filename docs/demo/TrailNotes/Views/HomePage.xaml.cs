using TrailNotes.Resources;

namespace TrailNotes.Views;

public partial class HomePage
{
    string Welcome(string name) => string.Format(AppResources.HomeWelcome, name);

    // Missing on purpose: the key was renamed to NoteDeleteConfirm.
    string AskBeforeDeleting() => AppResources.NoteDeleteQuestion;
}
