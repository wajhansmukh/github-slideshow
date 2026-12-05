using KinGuard.Core.Localization;
using Microsoft.Win32;

namespace KinGuard.Tray;

/// <summary>Shared layout helpers so every window gets the same look and RTL behaviour.</summary>
internal static class Ui
{
    public static FlowLayoutPanel Column(Form f)
    {
        var panel = new FlowLayoutPanel
        {
            Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoScroll = true,
            Padding = new Padding(16),
        };
        f.Controls.Add(panel);
        return panel;
    }

    public static Label Text(string text, float size = 10f, bool bold = false, int width = 440) => new()
    {
        Text = text, AutoSize = true, MaximumSize = new Size(width, 0), Margin = new Padding(0, 0, 0, 8),
        Font = new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular),
    };

    public static void Setup(Form f, string title, int width = 480)
    {
        f.Text = title;
        f.Icon = SystemIcons.Shield;
        f.StartPosition = FormStartPosition.CenterScreen;
        f.FormBorderStyle = FormBorderStyle.FixedDialog;
        f.MaximizeBox = f.MinimizeBox = false;
        f.AutoSize = true;
        f.AutoSizeMode = AutoSizeMode.GrowAndShrink;
        f.MinimumSize = new Size(width, 0);
        UiText.Apply(f);
    }
}

/// <summary>
/// First-run disclosure, shown to the child at each logon until they press "I understand" (stored per user and per
/// disclosure version, so changing what we monitor re-shows it). Cannot be skipped by closing the window.
/// </summary>
internal sealed class DisclosureForm : Form
{
    public const int Version = 1;
    private const string Key = @"Software\KinGuard";

    public static bool Acknowledged()
    {
        using var k = Registry.CurrentUser.OpenSubKey(Key);
        return k?.GetValue("DisclosureVersion") is int v && v >= Version;
    }

    public DisclosureForm()
    {
        Ui.Setup(this, UiText.T(Strings.DisclosureTitle), 520);
        TopMost = true;
        ControlBox = false;
        var col = Ui.Column(this);
        col.Controls.Add(Ui.Text(UiText.T(Strings.DisclosureTitle), 14f, bold: true));
        col.Controls.Add(Ui.Text(UiText.T(Strings.DisclosureIntro)));
        foreach (var line in Strings.DisclosureLines(UiText.Language)) col.Controls.Add(Ui.Text("•  " + line));
        var ok = new Button { Text = UiText.T(Strings.DisclosureAccept), AutoSize = true, Padding = new Padding(12, 4, 12, 4) };
        ok.Click += (_, _) =>
        {
            using (var k = Registry.CurrentUser.CreateSubKey(Key)) k.SetValue("DisclosureVersion", Version);
            DialogResult = DialogResult.OK;
            Close();
        };
        col.Controls.Add(ok);
        AcceptButton = ok;
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (DialogResult != DialogResult.OK && e.CloseReason == CloseReason.UserClosing) e.Cancel = true;
        base.OnFormClosing(e);
    }
}

/// <summary>"What is monitored?" — same text as the disclosure, closable, always reachable from the tray menu.</summary>
internal sealed class MonitoredInfoForm : Form
{
    public MonitoredInfoForm()
    {
        Ui.Setup(this, UiText.T(Strings.WhatIsMonitored), 520);
        var col = Ui.Column(this);
        col.Controls.Add(Ui.Text(UiText.T(Strings.WhatIsMonitored), 13f, bold: true));
        foreach (var line in Strings.DisclosureLines(UiText.Language)) col.Controls.Add(Ui.Text("•  " + line));
        var close = new Button { Text = UiText.T(Strings.Close), AutoSize = true, DialogResult = DialogResult.OK };
        col.Controls.Add(close);
        AcceptButton = close;
    }
}

internal sealed class AskTimeForm : Form
{
    public int Minutes => (int)_minutes.Value;
    public string? Message => string.IsNullOrWhiteSpace(_message.Text) ? null : _message.Text.Trim();
    private readonly NumericUpDown _minutes = new() { Minimum = 5, Maximum = 240, Increment = 5, Value = 15, Width = 100 };
    private readonly TextBox _message = new() { Width = 400, MaxLength = 300 };

    public AskTimeForm()
    {
        Ui.Setup(this, UiText.T(Strings.AskMoreTimeTitle));
        var col = Ui.Column(this);
        col.Controls.Add(Ui.Text(UiText.T(Strings.AskMoreTimeTitle), 13f, bold: true));
        col.Controls.Add(Ui.Text(UiText.T(Strings.MinutesLabel)));
        col.Controls.Add(_minutes);
        col.Controls.Add(Ui.Text(UiText.T(Strings.MessageLabel)));
        col.Controls.Add(_message);
        var buttons = new FlowLayoutPanel { AutoSize = true, FlowDirection = UiText.Rtl ? FlowDirection.RightToLeft : FlowDirection.LeftToRight };
        var send = new Button { Text = UiText.T(Strings.Send), AutoSize = true, DialogResult = DialogResult.OK };
        var cancel = new Button { Text = UiText.T(Strings.Cancel), AutoSize = true, DialogResult = DialogResult.Cancel };
        buttons.Controls.AddRange(new Control[] { send, cancel });
        col.Controls.Add(buttons);
        AcceptButton = send;
        CancelButton = cancel;
    }
}

/// <summary>Block screen: topmost notice for a blocked app/site or an imminent lock, with an "Ask parent" button.</summary>
internal sealed class BlockedForm : Form
{
    public event Action? AskRequested;

    public BlockedForm(string title, string body, string? footer, bool canAsk)
    {
        Ui.Setup(this, title, 460);
        TopMost = true;
        ShowInTaskbar = true;
        var col = Ui.Column(this);
        col.Controls.Add(Ui.Text(title, 15f, bold: true));
        col.Controls.Add(Ui.Text(body, 11f));
        if (footer is not null) col.Controls.Add(Ui.Text(footer));
        var buttons = new FlowLayoutPanel { AutoSize = true, FlowDirection = UiText.Rtl ? FlowDirection.RightToLeft : FlowDirection.LeftToRight };
        if (canAsk)
        {
            var ask = new Button { Text = UiText.T(Strings.AskToUnblock), AutoSize = true };
            ask.Click += (_, _) => { AskRequested?.Invoke(); Close(); };
            buttons.Controls.Add(ask);
        }
        var close = new Button { Text = UiText.T(Strings.Close), AutoSize = true, DialogResult = DialogResult.OK };
        buttons.Controls.Add(close);
        col.Controls.Add(buttons);
        AcceptButton = close;
    }
}
