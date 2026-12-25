**No: web + Tauri + local SQLite is not inherently incompatible with synchronization between macOS and iOS.** But synchronization is not automatic: it must be designed and implemented.

### Architectures to avoid

- **One live SQLite file shared through iCloud:** not a safe synchronization strategy, particularly if both devices can modify it. SQLite’s write-ahead logging has specific file and concurrency requirements. [SQLite documentation](https://sqlite.org/wal.html).
- **Progress stored only inside each app’s local storage:** both devices can work offline, but neither will see the other’s changes without an import/export or synchronization mechanism.
- **An Electron-only native app:** Electron does not provide an iOS app. Its web interface and a compatible data format could still be reused with a different iOS solution.

### Your Tauri option

Tauri supports an iOS application, so a possible architecture is:

```text
macOS: local database ──┐
                        ├── User's cloud storage
iOS:   local database ──┘
```

Each device works offline with its **own database**. The app exchanges backups or changes through cloud storage.

The complication is file access: iOS apps cannot simply assume they can access an arbitrary cloud folder as a desktop app might. Users can select files or directories through Apple’s document picker, subject to permissions and file coordination. How well automatic synchronization works with each provider must be prototyped. [Apple directory access](https://developer.apple.com/documentation/uikit/providing-access-to-directories), [Tauri filesystem](https://v2.tauri.app/plugin/file-system/).

Alternatively, a native iOS integration could use **iCloud Documents**, but that introduces Apple-specific capabilities and does not by itself solve Windows or other cloud providers. [Apple iCloud services](https://developer.apple.com/documentation/xcode/configuring-icloud-services).

### Important distinction

- **Manual transfer:** create a backup on the Mac and restore it on iOS. Simpler, but not seamless.
- **Automatic synchronization:** exchange and merge changes safely, including when both devices have been used offline. More complex, but achievable.

For your project, I would design the **data format and stable activity IDs** with future synchronization in mind, while prototyping an iOS cloud-file exchange early. That keeps the desktop-first approach open without promising seamless synchronization prematurely.