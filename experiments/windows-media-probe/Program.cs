using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Windows.Media.Control;

namespace VybeMediaProbe;

internal static class Program
{
    // Standalone read-only proof of concept. No Spotify API, OAuth, VYBE backend or database.
    private static async Task<int> Main(string[] args)
    {
        if (!OperatingSystem.IsWindowsVersionAtLeast(10, 0, 19041))
        {
            Console.Error.WriteLine("Windows 10 build 19041 or newer is required.");
            return 2;
        }

        bool watch = args.Contains("--watch", StringComparer.OrdinalIgnoreCase);
        using var cancel = new CancellationTokenSource();
        Console.CancelKeyPress += (_, e) => { e.Cancel = true; cancel.Cancel(); };

        GlobalSystemMediaTransportControlsSessionManager manager;
        try
        {
            manager = await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine($"Unable to access Windows media sessions: {ex.Message}");
            return 1;
        }

        Console.WriteLine("VYBE Windows media-session probe (read-only). Ctrl+C to exit.");
        string? last = null;
        do
        {
            try
            {
                var sessions = manager.GetSessions();
                var spotify = sessions.Where(s =>
                    s.SourceAppUserModelId.Contains("Spotify", StringComparison.OrdinalIgnoreCase)).ToArray();
                var selected = spotify.Length > 0
                    ? spotify
                    : Array.Empty<GlobalSystemMediaTransportControlsSession>();

                var lines = new System.Collections.Generic.List<string>();
                foreach (var session in selected)
                {
                    var media = await session.TryGetMediaPropertiesAsync();
                    var playback = session.GetPlaybackInfo();
                    var timeline = session.GetTimelineProperties();
                    lines.Add($"App: {session.SourceAppUserModelId}");
                    lines.Add($"Track: {media.Title} | Artist: {media.Artist} | Album: {media.AlbumTitle}");
                    lines.Add($"State: {playback.PlaybackStatus} | Position: {timeline.Position} | Duration: {timeline.EndTime - timeline.StartTime}");
                    lines.Add($"Controls: Play={playback.Controls.IsPlayEnabled}, Pause={playback.Controls.IsPauseEnabled}, Next={playback.Controls.IsNextEnabled}, Previous={playback.Controls.IsPreviousEnabled}");
                    lines.Add($"Artwork available: {media.Thumbnail is not null}");
                    lines.Add("---");
                }
                if (selected.Length == 0) lines.Add("No Spotify Windows media session found. Start playback in Spotify desktop.");
                var snapshot = string.Join(Environment.NewLine, lines);
                if (snapshot != last) { Console.WriteLine(snapshot); last = snapshot; }
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine($"Media-session read failed: {ex.Message}");
            }

            if (!watch) break;
            try { await Task.Delay(1500, cancel.Token); }
            catch (OperationCanceledException) { break; }
        } while (!cancel.IsCancellationRequested);

        return 0;
    }
}
