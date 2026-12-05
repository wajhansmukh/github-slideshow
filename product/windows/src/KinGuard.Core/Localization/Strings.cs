using System.Globalization;

namespace KinGuard.Core.Localization;

/// <summary>
/// UI strings for the tray app and block screens, English + Arabic (UAE launch). Kept in code rather than .resx so
/// they are shared by Service and Tray, unit-tested for completeness, and buildable on any OS.
/// Arabic text is a first draft (Modern Standard Arabic) and MUST be reviewed by a native speaker before release.
/// Placeholders use string.Format syntax ({0}); Western digits are used throughout (common in UAE UI).
/// </summary>
public static class Strings
{
    public const string AppName = "app_name";
    public const string TrayTooltip = "tray_tooltip";
    public const string StatusActive = "status_active";
    public const string StatusLocked = "status_locked";
    public const string StatusNotPaired = "status_not_paired";
    public const string StatusOffline = "status_offline";
    public const string TimeLeft = "time_left";
    public const string TimeUnlimited = "time_unlimited";
    public const string UsedToday = "used_today";
    public const string NextSchedule = "next_schedule";
    public const string AskMoreTime = "ask_more_time";
    public const string AskMoreTimeTitle = "ask_more_time_title";
    public const string MinutesLabel = "minutes_label";
    public const string MessageLabel = "message_label";
    public const string Send = "send";
    public const string Cancel = "cancel";
    public const string Close = "close";
    public const string RequestSent = "request_sent";
    public const string RequestApproved = "request_approved";
    public const string RequestDenied = "request_denied";
    public const string WhatIsMonitored = "what_is_monitored";
    public const string Language = "language";
    public const string DisclosureTitle = "disclosure_title";
    public const string DisclosureIntro = "disclosure_intro";
    public const string DisclosureAccept = "disclosure_accept";
    public const string BlockedAppTitle = "blocked_app_title";
    public const string BlockedAppBody = "blocked_app_body";
    public const string BlockedSiteTitle = "blocked_site_title";
    public const string BlockedSiteBody = "blocked_site_body";
    public const string LockedTitle = "locked_title";
    public const string LockedUntil = "locked_until";
    public const string AskToUnblock = "ask_to_unblock";
    public const string WarningMinutesLeft = "warning_minutes_left";
    public const string ReasonPaused = "reason_paused";
    public const string ReasonManualLock = "reason_manual_lock";
    public const string ReasonSchedule = "reason_schedule";
    public const string ReasonBudget = "reason_budget";
    public const string ReasonAppBlocked = "reason_app_blocked";
    public const string ReasonAppLimit = "reason_app_limit";
    public const string ReasonApproval = "reason_approval";
    public const string ReasonNotAllowList = "reason_not_allow_list";
    public const string ReasonBrowser = "reason_browser";
    public const string ReasonVpn = "reason_vpn";
    public const string ReleasedTitle = "released_title";
    public const string ReleasedBody = "released_body";
    public const string ReasonNewApp = "reason_new_app";
    public const string Disclosure1 = "disclosure_1";
    public const string Disclosure2 = "disclosure_2";
    public const string Disclosure3 = "disclosure_3";
    public const string Disclosure4 = "disclosure_4";
    public const string Disclosure5 = "disclosure_5";
    public const string Disclosure6 = "disclosure_6";
    public const string Disclosure7 = "disclosure_7";

    public static readonly string[] DisclosureKeys = { Disclosure1, Disclosure2, Disclosure3, Disclosure4, Disclosure5, Disclosure6, Disclosure7 };

    public static readonly IReadOnlyDictionary<string, string> En = new Dictionary<string, string>
    {
        [AppName] = "KinGuard",
        [TrayTooltip] = "KinGuard is active — your parent can see app and website use",
        [StatusActive] = "KinGuard is active",
        [StatusLocked] = "This computer is locked",
        [StatusNotPaired] = "Not set up yet",
        [StatusOffline] = "Offline — rules still apply",
        [TimeLeft] = "Time left today: {0}",
        [TimeUnlimited] = "No daily limit",
        [UsedToday] = "Used today: {0}",
        [NextSchedule] = "{0} starts at {1}",
        [AskMoreTime] = "Ask for more time…",
        [AskMoreTimeTitle] = "Ask your parent for more time",
        [MinutesLabel] = "Minutes",
        [MessageLabel] = "Message (optional)",
        [Send] = "Send",
        [Cancel] = "Cancel",
        [Close] = "Close",
        [RequestSent] = "Your request was sent to your parent.",
        [RequestApproved] = "Your parent approved your request ({0} min).",
        [RequestDenied] = "Your parent said no this time.",
        [WhatIsMonitored] = "What is monitored?",
        [Language] = "العربية",
        [DisclosureTitle] = "This computer is protected by KinGuard",
        [DisclosureIntro] = "Your parent set up KinGuard on this computer. Here is exactly what it does:",
        [DisclosureAccept] = "I understand",
        [BlockedAppTitle] = "App blocked",
        [BlockedAppBody] = "{0} can't be used right now. Reason: {1}",
        [BlockedSiteTitle] = "Website blocked",
        [BlockedSiteBody] = "{0} is blocked by your family's rules.",
        [LockedTitle] = "Time to take a break",
        [LockedUntil] = "Available again at {0}",
        [AskToUnblock] = "Ask parent",
        [WarningMinutesLeft] = "{0} minutes left. Save your work.",
        [ReasonPaused] = "Paused by your parent",
        [ReasonManualLock] = "Locked by your parent",
        [ReasonSchedule] = "Scheduled time: {0}",
        [ReasonBudget] = "Daily screen time used up",
        [ReasonAppBlocked] = "Blocked by your parent",
        [ReasonAppLimit] = "Daily limit for this app reached",
        [ReasonApproval] = "Needs your parent's approval",
        [ReasonNotAllowList] = "Only approved apps during {0}",
        [ReasonBrowser] = "Please use Microsoft Edge, Chrome or Firefox",
        [ReasonVpn] = "VPN and proxy apps are not allowed",
        [ReasonNewApp] = "New apps need your parent's approval",
        [ReleasedTitle] = "Monitoring removed",
        [ReleasedBody] = "Your parent removed KinGuard from this computer. Apps, websites and screen time are no longer monitored or limited.",
        [Disclosure1] = "Which apps you use and for how long (app names only).",
        [Disclosure2] = "Which websites you visit (website names only — never full addresses, searches or page content).",
        [Disclosure3] = "Screen-time limits, bedtime and school schedules set by your parent.",
        [Disclosure4] = "Blocked apps and websites chosen by your parent, including other browsers and VPN apps.",
        [Disclosure5] = "Attempts to turn off or get around KinGuard (your parent is alerted).",
        [Disclosure6] = "KinGuard never records keystrokes, screenshots, messages, passwords or your camera/microphone.",
        [Disclosure7] = "This icon stays in the taskbar whenever KinGuard is active. You can ask for more time from it.",
    };

    public static readonly IReadOnlyDictionary<string, string> Ar = new Dictionary<string, string>
    {
        [AppName] = "KinGuard",
        [TrayTooltip] = "KinGuard يعمل — يمكن لوالديك رؤية استخدام التطبيقات والمواقع",
        [StatusActive] = "KinGuard يعمل",
        [StatusLocked] = "هذا الكمبيوتر مقفل",
        [StatusNotPaired] = "لم يتم الإعداد بعد",
        [StatusOffline] = "غير متصل — القواعد ما زالت مطبّقة",
        [TimeLeft] = "الوقت المتبقي اليوم: {0}",
        [TimeUnlimited] = "لا يوجد حد يومي",
        [UsedToday] = "الاستخدام اليوم: {0}",
        [NextSchedule] = "يبدأ {0} عند {1}",
        [AskMoreTime] = "اطلب وقتًا إضافيًا…",
        [AskMoreTimeTitle] = "اطلب من والديك وقتًا إضافيًا",
        [MinutesLabel] = "الدقائق",
        [MessageLabel] = "رسالة (اختياري)",
        [Send] = "إرسال",
        [Cancel] = "إلغاء",
        [Close] = "إغلاق",
        [RequestSent] = "تم إرسال طلبك إلى والديك.",
        [RequestApproved] = "وافق والداك على طلبك ({0} دقيقة).",
        [RequestDenied] = "لم يوافق والداك هذه المرة.",
        [WhatIsMonitored] = "ما الذي تتم مراقبته؟",
        [Language] = "English",
        [DisclosureTitle] = "هذا الكمبيوتر محمي بواسطة KinGuard",
        [DisclosureIntro] = "قام والداك بإعداد KinGuard على هذا الكمبيوتر. هذا بالضبط ما يقوم به:",
        [DisclosureAccept] = "فهمت",
        [BlockedAppTitle] = "التطبيق محظور",
        [BlockedAppBody] = "لا يمكن استخدام {0} الآن. السبب: {1}",
        [BlockedSiteTitle] = "الموقع محظور",
        [BlockedSiteBody] = "الموقع {0} محظور حسب قواعد عائلتك.",
        [LockedTitle] = "حان وقت الاستراحة",
        [LockedUntil] = "متاح مرة أخرى عند {0}",
        [AskToUnblock] = "اطلب من والديك",
        [WarningMinutesLeft] = "تبقّى {0} دقائق. احفظ عملك.",
        [ReasonPaused] = "أوقفه والداك مؤقتًا",
        [ReasonManualLock] = "أقفله والداك",
        [ReasonSchedule] = "وقت مجدول: {0}",
        [ReasonBudget] = "انتهى وقت الشاشة اليومي",
        [ReasonAppBlocked] = "حظره والداك",
        [ReasonAppLimit] = "تم الوصول إلى الحد اليومي لهذا التطبيق",
        [ReasonApproval] = "يحتاج إلى موافقة والديك",
        [ReasonNotAllowList] = "التطبيقات المعتمدة فقط خلال {0}",
        [ReasonBrowser] = "يرجى استخدام Microsoft Edge أو Chrome أو Firefox",
        [ReasonVpn] = "تطبيقات VPN والبروكسي غير مسموح بها",
        [ReasonNewApp] = "التطبيقات الجديدة تحتاج إلى موافقة والديك",
        [ReleasedTitle] = "تمت إزالة المراقبة",
        [ReleasedBody] = "أزال والداك KinGuard من هذا الكمبيوتر. لم تعد التطبيقات والمواقع ووقت الشاشة خاضعة للمراقبة أو القيود.",
        [Disclosure1] = "التطبيقات التي تستخدمها ومدة استخدامها (أسماء التطبيقات فقط).",
        [Disclosure2] = "المواقع التي تزورها (أسماء المواقع فقط — وليس العناوين الكاملة أو عمليات البحث أو محتوى الصفحات).",
        [Disclosure3] = "حدود وقت الشاشة ومواعيد النوم والمدرسة التي يحددها والداك.",
        [Disclosure4] = "التطبيقات والمواقع التي يحظرها والداك، بما في ذلك المتصفحات الأخرى وتطبيقات VPN.",
        [Disclosure5] = "محاولات إيقاف KinGuard أو تجاوزه (يتم تنبيه والديك).",
        [Disclosure6] = "لا يسجّل KinGuard أبدًا ضغطات المفاتيح أو لقطات الشاشة أو الرسائل أو كلمات المرور أو الكاميرا/الميكروفون.",
        [Disclosure7] = "تبقى هذه الأيقونة في شريط المهام طالما KinGuard يعمل. يمكنك طلب وقت إضافي منها.",
    };

    public static bool IsRightToLeft(CultureInfo culture) => culture.TextInfo.IsRightToLeft;

    /// <summary>"ar" for any Arabic culture (ar-AE, ar-SA…), otherwise "en".</summary>
    public static string LanguageFor(CultureInfo culture) => culture.TwoLetterISOLanguageName == "ar" ? "ar" : "en";

    public static IReadOnlyDictionary<string, string> Table(string language) => language == "ar" ? Ar : En;

    public static string Get(string language, string key, params object[] args)
    {
        var table = Table(language);
        var text = table.TryGetValue(key, out var t) ? t : En.TryGetValue(key, out var e) ? e : key;
        return args.Length == 0 ? text : string.Format(CultureInfo.InvariantCulture, text, args);
    }

    /// <summary>"1h 25m" / "1 س 25 د".</summary>
    public static string FormatMinutes(string language, int minutes)
    {
        var h = minutes / 60; var m = minutes % 60;
        return language == "ar"
            ? (h > 0 ? $"{h} س {m} د" : $"{m} د")
            : (h > 0 ? $"{h}h {m}m" : $"{m}m");
    }

    public static IReadOnlyList<string> DisclosureLines(string language) => DisclosureKeys.Select(k => Get(language, k)).ToList();
}
