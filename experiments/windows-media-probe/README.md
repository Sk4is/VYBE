# Isolated Windows Spotify session probe

This is **not** a VYBE Desktop release. It is a standalone, read-only Windows GSMTC experiment. It does not import VYBE source code, access Neon, call Spotify APIs, authenticate with Spotify, control playback or modify the production app.

## Run on Windows

Install the .NET 8 SDK and open PowerShell in this folder:

```powershell
dotnet restore
dotnet run -- --watch
```

Open the official Spotify desktop application and start playing a track. The probe prints Spotify media-session metadata and available controls. Stop with Ctrl+C. Run again with a Free account and a Premium account, and compare the results. Windows 10 build 19041+ is required.

**Important:** this code has not been compiled or run in a Windows environment by the assistant. The NuGet SDK reference and WinRT projection may require adjustments for your installed .NET/Windows SDK. Record compiler errors rather than assuming success.

## Validation checklist

- Spotify session appears when the desktop app is playing.
- Title, artist, album and artwork availability are correct.
- Paused/playing and timeline values change when expected.
- Free account playback and advertisements do not produce misleading track records.
- Multiple media sessions and switching output devices are handled.
- The probe works without Spotify Developer OAuth or API credentials.

## Limitations

GSMTC does **not** provide Spotify search, playlist management, arbitrary track selection, Spotify account identity or guaranteed playback history. This experiment must not be presented as a solution for those features. No changes to `main` or to VYBE's existing Spotify services are required.
