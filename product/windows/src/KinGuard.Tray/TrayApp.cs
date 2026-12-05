using KinGuard.Core.Contract;
using KinGuard.Core.Ipc;
using KinGuard.Core.Localization;

namespace KinGuard.Tray;

/// <summary>
/// The always-visible KinGuard tray icon. Deliberately has no "Exit" item: the icon is the child's constant reminder
/// that monitoring is on (disclosure principle) and their way to ask for more time. If the process is killed, the
/// service relaunches it and alerts the parent after repeated kills.
/// </summary>
internal sealed class TrayApp : ApplicationContext
{
    private readonly NotifyIcon _icon = new() { Icon = SystemIcons.Shield, Visible = true };
    private readonly ContextMenuStrip _menu = new();
    private readonly PipeClient _pipe = new();
    private readonly ForegroundSampler _sampler;
    private readonly SynchronizationContext _ui;
    private StatusMessage? _status;
    private bool _connected;
    private BlockedForm? _blockedForm;

    public TrayApp()
    {
        _ui = SynchronizationContext.Current ?? new WindowsFormsSynchronizationContext();
        _icon.ContextMenuStrip = _menu;
        _icon.DoubleClick += (_, _) => ShowMonitored();
        _icon.Click += (_, e) => { if (e is MouseEventArgs { Button: MouseButtons.Left }) _icon.ShowBalloonTip(3000, UiText.T(Strings.AppName), StatusLine(), ToolTipIcon.Info); };
        _pipe.Message += env => _ui.Post(_ => OnMessage(env), null);
        _pipe.ConnectionChanged += c => _ui.Post(_ => { _connected = c; Rebuild(); }, null);
        UiText.LanguageChanged += Rebuild;
        _sampler = new ForegroundSampler(_pipe);
        Rebuild();
        _pipe.Start();

        _ui.Post(_ =>
        {
            if (!DisclosureForm.Acknowledged())
            {
                using var f = new DisclosureForm();
                f.ShowDialog();
                _pipe.Send(IpcTypes.DisclosureAck, new DisclosureAckMessage(Environment.UserName, DateTimeOffset.UtcNow));
            }
            _icon.ShowBalloonTip(5000, UiText.T(Strings.StatusActive), UiText.T(Strings.TrayTooltip), ToolTipIcon.Info);
        }, null);
    }

    private string StatusLine()
    {
        if (!_connected || _status is null) return UiText.T(Strings.StatusOffline);
        if (!_status.Paired) return UiText.T(Strings.StatusNotPaired);
        if (_status.Locked) return UiText.T(Strings.StatusLocked);
        return _status.MinutesRemaining is { } m ? UiText.T(Strings.TimeLeft, UiText.Minutes(m)) : UiText.T(Strings.TimeUnlimited);
    }

    private void Rebuild()
    {
        _menu.Items.Clear();
        UiText.Apply(_menu);
        _menu.Items.Add(new ToolStripLabel(UiText.T(Strings.StatusActive)) { Font = new Font("Segoe UI", 9f, FontStyle.Bold) });
        _menu.Items.Add(new ToolStripLabel(StatusLine()));
        if (_status is not null)
        {
            _menu.Items.Add(new ToolStripLabel(UiText.T(Strings.UsedToday, UiText.Minutes(_status.UsedMinutesToday))));
            if (_status.NextScheduleName is { } n && _status.NextScheduleStart is { } at && at - DateTimeOffset.UtcNow < TimeSpan.FromHours(12))
                _menu.Items.Add(new ToolStripLabel(UiText.T(Strings.NextSchedule, n, UiText.LocalTime(at))));
        }
        _menu.Items.Add(new ToolStripSeparator());
        _menu.Items.Add(UiText.T(Strings.AskMoreTime), null, (_, _) => AskForTime());
        _menu.Items.Add(UiText.T(Strings.WhatIsMonitored), null, (_, _) => ShowMonitored());
        _menu.Items.Add(UiText.T(Strings.Language), null, (_, _) => UiText.Toggle());

        // NotifyIcon.Text is limited to 127 chars.
        var tip = UiText.T(Strings.AppName) + " — " + StatusLine();
        _icon.Text = tip.Length > 127 ? tip[..127] : tip;
    }

    private void OnMessage(IpcEnvelope env)
    {
        switch (env.Type)
        {
            case IpcTypes.Status:
                _status = env.As<StatusMessage>();
                Rebuild();
                break;
            case IpcTypes.Warning when env.As<WarningMessage>() is { } w:
                _icon.ShowBalloonTip(10000, UiText.T(Strings.AppName), UiText.T(Strings.WarningMinutesLeft, w.MinutesLeft), ToolTipIcon.Warning);
                break;
            case IpcTypes.Blocked when env.As<BlockedMessage>() is { } b:
                ShowBlocked(b);
                break;
            case IpcTypes.Released:
                // Parent removed KinGuard (v1.3 release). Tell the child plainly, then go away for good.
                _icon.ShowBalloonTip(10000, UiText.T(Strings.ReleasedTitle), UiText.T(Strings.ReleasedBody), ToolTipIcon.Info);
                using (var f = new BlockedForm(UiText.T(Strings.ReleasedTitle), UiText.T(Strings.ReleasedBody), null, canAsk: false))
                    f.ShowDialog();
                _icon.Visible = false;
                ExitThread();
                break;
            case IpcTypes.RequestAnswered when env.As<RequestAnsweredMessage>() is { } r:
                _icon.ShowBalloonTip(8000, UiText.T(Strings.AppName),
                    r.Approved ? UiText.T(Strings.RequestApproved, r.Minutes ?? 0) : UiText.T(Strings.RequestDenied),
                    r.Approved ? ToolTipIcon.Info : ToolTipIcon.None);
                break;
        }
    }

    private void ShowBlocked(BlockedMessage b)
    {
        _blockedForm?.Close();
        var reason = b.ReasonArg is null ? UiText.T(b.ReasonKey) : UiText.T(b.ReasonKey, b.ReasonArg);
        string title, body;
        string? footer = null;
        switch (b.Kind)
        {
            case "site":
                title = UiText.T(Strings.BlockedSiteTitle);
                body = UiText.T(Strings.BlockedSiteBody, b.Target ?? "");
                break;
            case "lock":
                title = UiText.T(Strings.LockedTitle);
                body = reason;
                if (DateTimeOffset.TryParse(b.Target, out var until)) footer = UiText.T(Strings.LockedUntil, UiText.LocalTime(until));
                break;
            default:
                title = UiText.T(Strings.BlockedAppTitle);
                body = UiText.T(Strings.BlockedAppBody, b.Target ?? "", reason);
                break;
        }
        _blockedForm = new BlockedForm(title, body, footer, b.CanRequest);
        _blockedForm.AskRequested += () =>
        {
            var kind = b.Kind switch { "site" => RequestKinds.UnblockSite, "app" => RequestKinds.UnblockApp, _ => RequestKinds.MoreTime };
            if (kind == RequestKinds.MoreTime) AskForTime();
            else Request(new RequestMessage(kind, b.Target, null, null));
        };
        _blockedForm.FormClosed += (_, _) => _blockedForm = null;
        _blockedForm.Show();
        _blockedForm.Activate();
    }

    private void AskForTime()
    {
        using var f = new AskTimeForm();
        if (f.ShowDialog() == DialogResult.OK) Request(new RequestMessage(RequestKinds.MoreTime, null, f.Minutes, f.Message));
    }

    private void Request(RequestMessage m)
    {
        var ok = _pipe.Send(IpcTypes.Request, m);
        _icon.ShowBalloonTip(5000, UiText.T(Strings.AppName), ok ? UiText.T(Strings.RequestSent) : UiText.T(Strings.StatusOffline), ToolTipIcon.Info);
    }

    private static void ShowMonitored()
    {
        using var f = new MonitoredInfoForm();
        f.ShowDialog();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _icon.Visible = false;
            _icon.Dispose();
            _sampler.Dispose();
            _pipe.Dispose();
            _menu.Dispose();
        }
        base.Dispose(disposing);
    }
}
