A desktop-first design can keep progress local and use the user’s existing cloud folder for an independent copy. The important distinction is between backup and safe multi-device synchronization.

Searched the web for `site:sqlite.org use SQLite database directly cloud sync folder dropbox onedri...`
Completed with input: {
  "query": "site:sqlite.org use SQLite database directly cloud sync folder dropbox onedrive concurrent database corruption WAL network filesystem"
}

Searched the web for `site:support.apple.com iCloud Drive desktop documents Mac files sync offline ...`
Completed with input: {
  "query": "site:support.apple.com iCloud Drive desktop documents Mac files sync offline available download backup version"
}

Searched the web for `site:support.microsoft.com onedrive files on demand sync icons status cloud a...`
Completed with input: {
  "query": "site:support.microsoft.com onedrive files on demand sync icons status cloud available offline mac windows"
}

Searched the web for `site:support.google.com drive desktop files offline available sync preference...`
Completed with input: {
  "query": "site:support.google.com drive desktop files offline available sync preferences stream mirror changes conflict files"
}

Searched the web for `site:support.apple.com advanced data protection icloud drive end-to-end encry...`
Completed with input: {
  "query": "site:support.apple.com advanced data protection icloud drive end-to-end encryption optional recovery key"
}

Searched the web for `site:learn.microsoft.com onedrive sync conflict copies file names sync status...`
Completed with input: {
  "query": "site:learn.microsoft.com onedrive sync conflict copies file names sync status cannot program determine uploaded file local"
}

Searched the web for `sqlite transaction atomic commit backup api online backup consistent snapshot...`
Completed with input: {
  "query": "sqlite transaction atomic commit backup api online backup consistent snapshot write ahead log backup"
}

Searched the web for `site:v2.tauri.app plugin dialog file picker folder directory desktop write pe...`
Completed with input: {
  "query": "site:v2.tauri.app plugin dialog file picker folder directory desktop write permissions security scope fs scope"
}

That points to a **desktop-first, local-first architecture** with backups in the user’s own cloud storage.

## Proposed design

```text
Application
   │
   ├── Local SQLite database ──► works offline
   │
   └── Versioned backup snapshots
              │
              ▼
       User-selected folder
       iCloud / OneDrive / Google Drive
              │
              ▼
       User's cloud account
```

The application would not need its own server, user accounts or access to users’ cloud credentials. The user’s existing cloud application would synchronize the selected folder.

### Everyday use

1. The user completes exercises; progress is saved to a **local SQLite database**.
2. The app regularly creates a consistent backup snapshot in the selected cloud-synced folder.
3. The cloud provider uploads it when connected.
4. The app shows when it last created a backup and warns if that fails.

A backup written to the folder is **not necessarily uploaded yet**. Without integrating each provider’s API, the app cannot promise that cloud synchronization has completed. The user would check the provider’s sync status.

The live database should **not** itself be shared between computers through a cloud folder. Instead, the app creates separate snapshots using a safe SQLite backup mechanism. SQLite explains why copying an active database can lose committed changes, especially with a write-ahead log: [SQLite WAL](https://sqlite.org/wal.html), [backup API](https://sqlite.org/backup.html).

### Recovering a device

On a replacement computer, the user installs the app, connects their cloud storage and selects a backup to restore. The app validates it before replacing anything and keeps the existing local data until the restore succeeds.

Recovery is limited to the latest backup that actually reached the cloud. Offline work after that point can still be lost if the device fails.

## Using multiple devices

Cloud backups make **manual transfer** feasible for a first release:

1. Finish on computer A and let its backup synchronize.
2. On computer B, restore that backup before continuing.

This is **not automatic two-way synchronization**. If both computers are used offline, they may have different progress; blindly selecting the newest snapshot could discard valid work. The app should preserve both versions and warn rather than overwrite either.

Automatic merging is possible later, but it requires a deliberate synchronization and conflict-resolution design. I would not treat cloud-folder syncing alone as sufficient.

## Privacy and reliability

- The maintainer receives no user progress or cloud credentials in this design.
- **That does not automatically mean the cloud provider cannot read backups.** If “only the user” must exclude the provider too, backups need suitable end-to-end encryption and a recovery-key plan. Losing that key can make backups unrecoverable.
- Keep **multiple backup versions**: cloud synchronization can propagate accidental deletion or corruption.
- Test restoration regularly, including older app versions and interrupted updates.
- Warn about unavailable folders, failed writes and stale backups. Cloud storage quotas and provider failures remain possible.
- Keep browser support secondary: browser storage has different durability limitations and needs its own backup design.

Apple, Microsoft and Google document their folder synchronization and offline behavior: [iCloud Drive](https://support.apple.com/en-gb/109344), [OneDrive](https://support.microsoft.com/en-gb/onedrive/what-do-the-onedrive-icons-mean), [Google Drive](https://support.google.com/drive/answer/13401938?hl=en-na).

**Recommendation:** make local SQLite, automatic versioned snapshots, explicit backup status and tested restore part of the **first desktop release**. Treat seamless multi-device merging as a later feature rather than claiming snapshots already provide it.