use std::{
    fs::{self, File, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

const SETTINGS_FILE_NAME: &str = "backup-folder.json";
const PROBE_DIRECTORY_NAME: &str = "math-trainer";
const PROBE_FILE_NAME: &str = "essai-mathbff.txt";
const TEMP_FILE_ATTEMPTS: usize = 32;

static NEXT_TEMP_FILE: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Serialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum BackupFolderCommandError {
    SettingsUnavailable,
    SettingsWriteFailed,
    InvalidFolderPath,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum ProbeFailure {
    NoFolderChosen,
    FolderUnavailable,
    WriteFailed,
    ReadFailed,
    ReadMismatch,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "status", rename_all = "lowercase")]
pub(crate) enum BackupFolderProbeResult {
    Success,
    Failure { reason: ProbeFailure },
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Settings {
    backup_folder: Option<String>,
}

#[tauri::command]
pub(crate) async fn get_remembered_backup_folder(
    app: AppHandle,
) -> Result<Option<String>, BackupFolderCommandError> {
    let settings_path = settings_path(&app)?;
    Ok(load_settings(&settings_path).and_then(|path| path.into_os_string().into_string().ok()))
}

#[tauri::command]
pub(crate) async fn choose_backup_folder(
    app: AppHandle,
    window: tauri::WebviewWindow,
) -> Result<Option<String>, BackupFolderCommandError> {
    let picked_folder = app
        .dialog()
        .file()
        .set_parent(&window)
        .blocking_pick_folder();
    let Some(picked_folder) = picked_folder else {
        return Ok(None);
    };
    let folder = picked_folder
        .into_path()
        .map_err(|_| BackupFolderCommandError::InvalidFolderPath)?;
    let folder_string = folder
        .to_str()
        .ok_or(BackupFolderCommandError::InvalidFolderPath)?
        .to_owned();

    let settings_path = settings_path(&app)?;
    save_settings(&settings_path, &folder)
        .map_err(|_| BackupFolderCommandError::SettingsWriteFailed)?;

    Ok(Some(folder_string))
}

#[tauri::command]
pub(crate) async fn probe_remembered_backup_folder(
    app: AppHandle,
) -> Result<BackupFolderProbeResult, BackupFolderCommandError> {
    let settings_path = settings_path(&app)?;
    let Some(folder) = load_settings(&settings_path) else {
        return Ok(BackupFolderProbeResult::Failure {
            reason: ProbeFailure::NoFolderChosen,
        });
    };

    Ok(write_and_read_probe(&folder, &timestamp_utc()))
}

fn settings_path(app: &AppHandle) -> Result<PathBuf, BackupFolderCommandError> {
    app.path()
        .app_config_dir()
        .map(|directory| directory.join(SETTINGS_FILE_NAME))
        .map_err(|_| BackupFolderCommandError::SettingsUnavailable)
}

fn load_settings(path: &Path) -> Option<PathBuf> {
    let file_type = fs::symlink_metadata(path).ok()?.file_type();
    if file_type.is_symlink() || !file_type.is_file() {
        return None;
    }

    let contents = fs::read_to_string(path).ok()?;
    let settings: Settings = serde_json::from_str(&contents).ok()?;
    settings
        .backup_folder
        .filter(|folder| !folder.is_empty())
        .map(PathBuf::from)
}

fn save_settings(path: &Path, folder: &Path) -> Result<(), BackupFolderCommandError> {
    let parent = path
        .parent()
        .ok_or(BackupFolderCommandError::SettingsWriteFailed)?;
    fs::create_dir_all(parent).map_err(|_| BackupFolderCommandError::SettingsWriteFailed)?;

    if fs::symlink_metadata(path).is_ok_and(|metadata| metadata.file_type().is_symlink()) {
        return Err(BackupFolderCommandError::SettingsWriteFailed);
    }

    let folder = folder
        .to_str()
        .ok_or(BackupFolderCommandError::InvalidFolderPath)?;
    let contents = serde_json::to_vec(&Settings {
        backup_folder: Some(folder.to_owned()),
    })
    .map_err(|_| BackupFolderCommandError::SettingsWriteFailed)?;

    let (mut file, mut temporary_file) = create_temporary_file(parent, "backup-folder-settings")
        .map_err(|_| BackupFolderCommandError::SettingsWriteFailed)?;
    file.write_all(&contents)
        .map_err(|_| BackupFolderCommandError::SettingsWriteFailed)?;
    file.sync_all()
        .map_err(|_| BackupFolderCommandError::SettingsWriteFailed)?;
    drop(file);
    fs::rename(&temporary_file.path, path)
        .map_err(|_| BackupFolderCommandError::SettingsWriteFailed)?;
    temporary_file.committed = true;

    Ok(())
}

fn write_and_read_probe(folder: &Path, timestamp: &str) -> BackupFolderProbeResult {
    match write_and_read_probe_file(folder, timestamp) {
        Ok(()) => BackupFolderProbeResult::Success,
        Err(reason) => BackupFolderProbeResult::Failure { reason },
    }
}

fn write_and_read_probe_file(folder: &Path, timestamp: &str) -> Result<(), ProbeFailure> {
    let folder_metadata = fs::metadata(folder).map_err(|_| ProbeFailure::FolderUnavailable)?;
    if !folder_metadata.is_dir() {
        return Err(ProbeFailure::FolderUnavailable);
    }

    let probe_directory = folder.join(PROBE_DIRECTORY_NAME);
    match fs::symlink_metadata(&probe_directory) {
        Ok(metadata) if metadata.file_type().is_symlink() || !metadata.is_dir() => {
            return Err(ProbeFailure::WriteFailed);
        }
        Ok(_) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            fs::create_dir(&probe_directory).map_err(|_| ProbeFailure::WriteFailed)?;
        }
        Err(_) => return Err(ProbeFailure::WriteFailed),
    }

    let probe_file = probe_directory.join(PROBE_FILE_NAME);
    match fs::symlink_metadata(&probe_file) {
        Ok(metadata) if metadata.file_type().is_symlink() || !metadata.is_file() => {
            return Err(ProbeFailure::WriteFailed);
        }
        Ok(_) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(_) => return Err(ProbeFailure::WriteFailed),
    }

    let contents = probe_contents(timestamp);
    let (mut file, mut temporary_file) = create_temporary_file(&probe_directory, "essai-mathbff")
        .map_err(|_| ProbeFailure::WriteFailed)?;
    file.write_all(contents.as_bytes())
        .map_err(|_| ProbeFailure::WriteFailed)?;
    file.sync_all().map_err(|_| ProbeFailure::WriteFailed)?;
    drop(file);

    if fs::symlink_metadata(&probe_file).is_ok_and(|metadata| metadata.file_type().is_symlink()) {
        return Err(ProbeFailure::WriteFailed);
    }
    fs::rename(&temporary_file.path, &probe_file).map_err(|_| ProbeFailure::WriteFailed)?;
    temporary_file.committed = true;

    let file_metadata = fs::symlink_metadata(&probe_file).map_err(|_| ProbeFailure::ReadFailed)?;
    if file_metadata.file_type().is_symlink() || !file_metadata.is_file() {
        return Err(ProbeFailure::ReadFailed);
    }
    let read_back = fs::read_to_string(&probe_file).map_err(|_| ProbeFailure::ReadFailed)?;
    if read_back != contents {
        return Err(ProbeFailure::ReadMismatch);
    }

    Ok(())
}

fn probe_contents(timestamp: &str) -> String {
    format!("Essai MathBFF du dossier de sauvegarde.\nHorodatage UTC : {timestamp}\n")
}

fn timestamp_utc() -> String {
    match SystemTime::now().duration_since(UNIX_EPOCH) {
        Ok(duration) => format!(
            "{}.{:09} s depuis l’époque Unix",
            duration.as_secs(),
            duration.subsec_nanos()
        ),
        Err(_) => "horloge antérieure à l’époque Unix".to_owned(),
    }
}

fn create_temporary_file(directory: &Path, prefix: &str) -> std::io::Result<(File, TemporaryFile)> {
    for _ in 0..TEMP_FILE_ATTEMPTS {
        let sequence = NEXT_TEMP_FILE.fetch_add(1, Ordering::Relaxed);
        let path = directory.join(format!(".{prefix}.{}.{}.tmp", std::process::id(), sequence));
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(file) => {
                return Ok((
                    file,
                    TemporaryFile {
                        path,
                        committed: false,
                    },
                ));
            }
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(error) => return Err(error),
        }
    }

    Err(std::io::Error::new(
        std::io::ErrorKind::AlreadyExists,
        "could not create a unique temporary file",
    ))
}

struct TemporaryFile {
    path: PathBuf,
    committed: bool,
}

impl Drop for TemporaryFile {
    fn drop(&mut self) {
        if !self.committed {
            let _ = fs::remove_file(&self.path);
        }
    }
}

#[cfg(test)]
mod tests {
    use std::{
        fs,
        path::{Path, PathBuf},
        sync::atomic::{AtomicU64, Ordering},
    };

    use super::{
        BackupFolderProbeResult, ProbeFailure, load_settings, save_settings, write_and_read_probe,
    };

    static NEXT_DIRECTORY: AtomicU64 = AtomicU64::new(0);

    struct TestDirectory(PathBuf);

    impl TestDirectory {
        fn new() -> Self {
            let id = NEXT_DIRECTORY.fetch_add(1, Ordering::Relaxed);
            let path = std::env::temp_dir()
                .join(format!("mathbff-backup-probe-{}-{id}", std::process::id()));
            fs::create_dir(&path).expect("test directory should be created");
            Self(path)
        }

        fn path(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for TestDirectory {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn remembered_folder_survives_settings_reload() {
        let directory = TestDirectory::new();
        let settings_path = directory.path().join("settings.json");
        let first_folder = directory.path().join("iCloud Drive");
        let last_folder = directory.path().join("OneDrive");

        save_settings(&settings_path, &first_folder).expect("first settings should save");
        save_settings(&settings_path, &last_folder).expect("replacement settings should save");

        assert_eq!(load_settings(&settings_path), Some(last_folder));
    }

    #[test]
    fn missing_settings_have_no_remembered_folder() {
        let directory = TestDirectory::new();

        assert_eq!(load_settings(&directory.path().join("missing.json")), None);
    }

    #[test]
    fn corrupt_settings_are_ignored() {
        let directory = TestDirectory::new();
        let settings_path = directory.path().join("settings.json");
        fs::write(&settings_path, "{ invalid json").expect("corrupt fixture should be written");

        assert_eq!(load_settings(&settings_path), None);
    }

    #[test]
    fn probe_writes_and_reads_the_fixed_test_file() {
        let directory = TestDirectory::new();
        let timestamp = "2026-12-28T19:53:00Z";
        fs::write(directory.path().join("unrelated.txt"), "keep this file")
            .expect("unrelated file should be written");

        let result = write_and_read_probe(directory.path(), timestamp);

        assert_eq!(result, BackupFolderProbeResult::Success);
        assert_eq!(
            fs::read_to_string(directory.path().join("math-trainer/essai-mathbff.txt"))
                .expect("probe file should be readable"),
            format!("Essai MathBFF du dossier de sauvegarde.\nHorodatage UTC : {timestamp}\n")
        );
        assert_eq!(
            fs::read_dir(directory.path().join("math-trainer"))
                .expect("probe directory should be readable")
                .count(),
            1,
            "temporary probe files should not remain"
        );
        assert_eq!(
            fs::read_to_string(directory.path().join("unrelated.txt"))
                .expect("unrelated file should remain readable"),
            "keep this file"
        );

        let next_timestamp = "2026-12-28T20:53:00Z";
        assert_eq!(
            write_and_read_probe(directory.path(), next_timestamp),
            BackupFolderProbeResult::Success
        );
        assert_eq!(
            fs::read_to_string(directory.path().join("math-trainer/essai-mathbff.txt"))
                .expect("replacement probe file should be readable"),
            format!("Essai MathBFF du dossier de sauvegarde.\nHorodatage UTC : {next_timestamp}\n")
        );
    }

    #[test]
    fn unavailable_cloud_folder_is_reported_without_creating_it() {
        let directory = TestDirectory::new();
        let unavailable = directory.path().join("offline-cloud-folder");

        let result = write_and_read_probe(&unavailable, "2026-12-28T19:53:00Z");

        assert_eq!(
            result,
            BackupFolderProbeResult::Failure {
                reason: ProbeFailure::FolderUnavailable
            }
        );
        assert!(!unavailable.exists());
    }

    #[test]
    fn symlinked_math_trainer_directory_is_not_followed() {
        let directory = TestDirectory::new();
        let chosen_folder = directory.path().join("chosen");
        let outside_folder = directory.path().join("outside");
        fs::create_dir(&chosen_folder).expect("chosen folder should be created");
        fs::create_dir(&outside_folder).expect("outside folder should be created");
        make_directory_symlink(&outside_folder, &chosen_folder.join("math-trainer"));

        let result = write_and_read_probe(&chosen_folder, "2026-12-28T19:53:00Z");

        assert_eq!(
            result,
            BackupFolderProbeResult::Failure {
                reason: ProbeFailure::WriteFailed
            }
        );
        assert_eq!(
            fs::read_dir(&outside_folder)
                .expect("outside folder should remain readable")
                .count(),
            0
        );
    }

    #[test]
    fn symlinked_probe_file_is_not_followed_or_overwritten() {
        let directory = TestDirectory::new();
        let chosen_folder = directory.path().join("chosen");
        let test_directory = chosen_folder.join("math-trainer");
        let outside_file = directory.path().join("keep.txt");
        fs::create_dir_all(&test_directory).expect("test directory should be created");
        fs::write(&outside_file, "keep this file").expect("outside file should be written");
        make_file_symlink(&outside_file, &test_directory.join("essai-mathbff.txt"));

        let result = write_and_read_probe(&chosen_folder, "2026-12-28T19:53:00Z");

        assert_eq!(
            result,
            BackupFolderProbeResult::Failure {
                reason: ProbeFailure::WriteFailed
            }
        );
        assert_eq!(
            fs::read_to_string(outside_file).expect("outside file should remain readable"),
            "keep this file"
        );
    }

    #[cfg(unix)]
    fn make_directory_symlink(target: &Path, link: &Path) {
        std::os::unix::fs::symlink(target, link).expect("directory symlink should be created");
    }

    #[cfg(windows)]
    fn make_directory_symlink(target: &Path, link: &Path) {
        std::os::windows::fs::symlink_dir(target, link)
            .expect("directory symlink should be created");
    }

    #[cfg(unix)]
    fn make_file_symlink(target: &Path, link: &Path) {
        std::os::unix::fs::symlink(target, link).expect("file symlink should be created");
    }

    #[cfg(windows)]
    fn make_file_symlink(target: &Path, link: &Path) {
        std::os::windows::fs::symlink_file(target, link).expect("file symlink should be created");
    }
}
