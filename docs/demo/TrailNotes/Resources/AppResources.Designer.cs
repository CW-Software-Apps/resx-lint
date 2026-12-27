using System.Globalization;
using System.Resources;

namespace TrailNotes.Resources;

public class AppResources
{
    public static ResourceManager ResourceManager { get; } =
        new("TrailNotes.Resources.AppResources", typeof(AppResources).Assembly);
    static CultureInfo? resourceCulture;

    public static string AppTitle {
        get {
            return ResourceManager.GetString("AppTitle", resourceCulture);
        }
    }

    public static string HomeWelcome {
        get {
            return ResourceManager.GetString("HomeWelcome", resourceCulture);
        }
    }

    public static string HomeNextHike {
        get {
            return ResourceManager.GetString("HomeNextHike", resourceCulture);
        }
    }

    public static string HomeNoHikes {
        get {
            return ResourceManager.GetString("HomeNoHikes", resourceCulture);
        }
    }

    public static string TrailDistance {
        get {
            return ResourceManager.GetString("TrailDistance", resourceCulture);
        }
    }

    public static string TrailElevation {
        get {
            return ResourceManager.GetString("TrailElevation", resourceCulture);
        }
    }

    public static string TrailDifficulty {
        get {
            return ResourceManager.GetString("TrailDifficulty", resourceCulture);
        }
    }

    public static string TrailEasy {
        get {
            return ResourceManager.GetString("TrailEasy", resourceCulture);
        }
    }

    public static string TrailModerate {
        get {
            return ResourceManager.GetString("TrailModerate", resourceCulture);
        }
    }

    public static string TrailHard {
        get {
            return ResourceManager.GetString("TrailHard", resourceCulture);
        }
    }

    public static string TrailStart {
        get {
            return ResourceManager.GetString("TrailStart", resourceCulture);
        }
    }

    public static string TrailFinish {
        get {
            return ResourceManager.GetString("TrailFinish", resourceCulture);
        }
    }

    public static string NoteAdd {
        get {
            return ResourceManager.GetString("NoteAdd", resourceCulture);
        }
    }

    public static string NotePhoto {
        get {
            return ResourceManager.GetString("NotePhoto", resourceCulture);
        }
    }

    public static string NoteSaved {
        get {
            return ResourceManager.GetString("NoteSaved", resourceCulture);
        }
    }

    public static string NoteDeleteConfirm {
        get {
            return ResourceManager.GetString("NoteDeleteConfirm", resourceCulture);
        }
    }

    public static string WeatherTitle {
        get {
            return ResourceManager.GetString("WeatherTitle", resourceCulture);
        }
    }

    public static string WeatherRain {
        get {
            return ResourceManager.GetString("WeatherRain", resourceCulture);
        }
    }

    public static string OfflineMap {
        get {
            return ResourceManager.GetString("OfflineMap", resourceCulture);
        }
    }

    public static string OfflineReady {
        get {
            return ResourceManager.GetString("OfflineReady", resourceCulture);
        }
    }

    public static string SettingsLanguage {
        get {
            return ResourceManager.GetString("SettingsLanguage", resourceCulture);
        }
    }

    public static string SettingsUnits {
        get {
            return ResourceManager.GetString("SettingsUnits", resourceCulture);
        }
    }

    public static string TermsAndPrivacy {
        get {
            return ResourceManager.GetString("TermsAndPrivacy", resourceCulture);
        }
    }

    public static string ActionCancel {
        get {
            return ResourceManager.GetString("ActionCancel", resourceCulture);
        }
    }

    public static string ActionSave {
        get {
            return ResourceManager.GetString("ActionSave", resourceCulture);
        }
    }
}
