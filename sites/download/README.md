# Download page

Everything you change is in `site.json`:

| Field | What to put |
|---|---|
| `productName`, `tagline` | Name and one line shown at the top |
| `version`, `releaseDate`, `platform` | Shown under the button |
| `fileName` | The installer's file name, used in the verify instructions |
| `downloadUrl` | The public R2 link to the installer (must start with `https://`) |
| `sizeMB` | File size, for example `84` (optional) |
| `sha256` | Checksum of the installer, 64 characters (optional; shows the "check your download" box) |
| `unsigned` | `true` shows the Windows SmartScreen help. Set `false` once the installer is code-signed |

Get the checksum on Windows: `certutil -hashfile YourApp-Setup-1.0.0.exe SHA256`

With `downloadUrl` empty the page says "Download coming soon", so it is safe to publish before the installer is ready.
Preview locally: `node build.mjs` then open `dist/index.html`.

## R2 checklist
- The bucket needs a **public access** setting: either a custom domain (best) or the `r2.dev` address, so the link opens for everyone without signing in.
- Upload with a new file name for every version (for example `Setup-1.0.1.exe`) so old links keep working and caches never serve a stale file.
- Test the link in a private browser window before publishing.
