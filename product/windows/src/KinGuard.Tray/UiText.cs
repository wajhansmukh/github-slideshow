using System.Globalization;
using KinGuard.Core.Localization;
using Microsoft.Win32;

namespace KinGuard.Tray;

/// <summary>
/// Language selection (English / Arabic) and RTL layout helpers. Default follows the Windows display language;
/// the child can switch from the tray menu (stored per user in HKCU — a UI preference, not a policy).
/// </summary>
internal static class UiText
{
    private const string Key = @"Software\KinGuard";

    public static string Language { get; private set; } = Initial();

    public static event Action? LanguageChanged;

    private static string Initial()
    {
        using var k = Registry.CurrentUser.OpenSubKey(Key);
        if (k?.GetValue("Language") is string s && (s == "ar" || s == "en")) return s;
        return Strings.LanguageFor(CultureInfo.CurrentUICulture);
    }

    public static void Toggle()
    {
        Language = Language == "ar" ? "en" : "ar";
        using var k = Registry.CurrentUser.CreateSubKey(Key);
        k.SetValue("Language", Language);
        LanguageChanged?.Invoke();
    }

    public static bool Rtl => Language == "ar";

    public static string T(string key, params object[] args) => Strings.Get(Language, key, args);

    public static string Minutes(int m) => Strings.FormatMinutes(Language, m);

    /// <summary>Mirror a form for Arabic: RightToLeft + RightToLeftLayout (mirrors the whole form incl. title bar).</summary>
    public static void Apply(Form f)
    {
        f.RightToLeft = Rtl ? RightToLeft.Yes : RightToLeft.No;
        f.RightToLeftLayout = Rtl;
        f.Font = new Font(Rtl ? "Segoe UI" : "Segoe UI", 10f); // Segoe UI ships Arabic glyphs on Windows 10/11
    }

    public static void Apply(ToolStrip strip) => strip.RightToLeft = Rtl ? RightToLeft.Yes : RightToLeft.No;

    public static string LocalTime(DateTimeOffset utc) =>
        utc.ToLocalTime().ToString("t", Rtl ? new CultureInfo("ar-AE") : CultureInfo.CurrentCulture);
}
