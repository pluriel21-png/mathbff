use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::{Error as UpdaterError, Update, UpdaterExt};

pub(crate) struct PendingUpdate<T>(Mutex<Option<T>>);

pub(crate) type PendingAppUpdate = PendingUpdate<Update>;

impl<T> Default for PendingUpdate<T> {
    fn default() -> Self {
        Self(Mutex::new(None))
    }
}

impl<T> PendingUpdate<T> {
    fn clear(&self) -> Result<(), AppUpdateCheckFailure> {
        let mut pending = self
            .0
            .lock()
            .map_err(|_| AppUpdateCheckFailure::InvalidUpdate)?;
        *pending = None;
        Ok(())
    }

    fn store(&self, update: T) -> Result<(), AppUpdateCheckFailure> {
        let mut pending = self
            .0
            .lock()
            .map_err(|_| AppUpdateCheckFailure::InvalidUpdate)?;
        *pending = Some(update);
        Ok(())
    }

    fn take(&self) -> Result<T, AppUpdateInstallFailure> {
        let mut pending = self
            .0
            .lock()
            .map_err(|_| AppUpdateInstallFailure::InstallFailed)?;
        pending
            .take()
            .ok_or(AppUpdateInstallFailure::NothingPending)
    }

    fn restore_if_empty(&self, update: T) -> Result<(), AppUpdateInstallFailure> {
        let mut pending = self
            .0
            .lock()
            .map_err(|_| AppUpdateInstallFailure::InstallFailed)?;
        if pending.is_none() {
            *pending = Some(update);
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum AppUpdateCheckFailure {
    Unreachable,
    InvalidUpdate,
}

#[derive(Serialize)]
#[serde(tag = "status", rename_all = "kebab-case")]
pub(crate) enum AppUpdateCheckResult {
    UpToDate,
    Available { version: String },
    Failure { reason: AppUpdateCheckFailure },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum AppUpdateInstallFailure {
    NothingPending,
    DownloadFailed,
    SignatureVerificationFailed,
    InstallFailed,
    #[expect(
        dead_code,
        reason = "A restart connection failure is mapped to this port error by the desktop adapter."
    )]
    RestartFailed,
}

#[derive(Serialize)]
#[serde(tag = "status", rename_all = "kebab-case")]
pub(crate) enum AppUpdateInstallResult {
    Success,
    Failure { reason: AppUpdateInstallFailure },
}

fn map_reqwest_check_error(is_decode_error: bool) -> AppUpdateCheckFailure {
    if is_decode_error {
        AppUpdateCheckFailure::InvalidUpdate
    } else {
        AppUpdateCheckFailure::Unreachable
    }
}

fn map_check_error(error: &UpdaterError) -> AppUpdateCheckFailure {
    match error {
        UpdaterError::Reqwest(error) => map_reqwest_check_error(error.is_decode()),
        UpdaterError::Network(_) | UpdaterError::ReleaseNotFound => {
            AppUpdateCheckFailure::Unreachable
        }
        _ => AppUpdateCheckFailure::InvalidUpdate,
    }
}

fn map_install_error(error: &UpdaterError) -> AppUpdateInstallFailure {
    match error {
        UpdaterError::Reqwest(_) | UpdaterError::Network(_) => {
            AppUpdateInstallFailure::DownloadFailed
        }
        UpdaterError::Base64(_)
        | UpdaterError::Minisign(_)
        | UpdaterError::SignatureUtf8(_)
        | UpdaterError::Semver(_)
        | UpdaterError::SignedVersionMismatch { .. }
        | UpdaterError::MissingSignedVersion => {
            AppUpdateInstallFailure::SignatureVerificationFailed
        }
        _ => AppUpdateInstallFailure::InstallFailed,
    }
}

fn restore_after_install_failure<T>(
    pending_update: &PendingUpdate<T>,
    update: T,
    error: UpdaterError,
) -> Result<UpdaterError, AppUpdateInstallFailure> {
    pending_update.restore_if_empty(update)?;
    Ok(error)
}

#[tauri::command]
pub(crate) fn get_running_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
pub(crate) async fn check_for_app_update(app: AppHandle) -> AppUpdateCheckResult {
    let pending_update = app.state::<PendingAppUpdate>();
    if let Err(reason) = pending_update.clear() {
        return AppUpdateCheckResult::Failure { reason };
    }

    let updater = match app.updater() {
        Ok(updater) => updater,
        Err(error) => {
            eprintln!("app update check setup failed: {error}");
            return AppUpdateCheckResult::Failure {
                reason: map_check_error(&error),
            };
        }
    };

    match updater.check().await {
        Ok(Some(update)) => {
            let version = update.version.clone();
            match pending_update.store(update) {
                Ok(()) => AppUpdateCheckResult::Available { version },
                Err(reason) => AppUpdateCheckResult::Failure { reason },
            }
        }
        Ok(None) => AppUpdateCheckResult::UpToDate,
        Err(error) => {
            eprintln!("app update check failed: {error}");
            AppUpdateCheckResult::Failure {
                reason: map_check_error(&error),
            }
        }
    }
}

#[tauri::command]
pub(crate) async fn install_app_update_and_restart(app: AppHandle) -> AppUpdateInstallResult {
    let pending_update = app.state::<PendingAppUpdate>();
    let update = match pending_update.take() {
        Ok(update) => update,
        Err(reason) => return AppUpdateInstallResult::Failure { reason },
    };

    match update.download_and_install(|_, _| {}, || {}).await {
        Ok(()) => {
            app.request_restart();
            AppUpdateInstallResult::Success
        }
        Err(error) => {
            eprintln!("app update installation failed: {error}");
            let reason = match restore_after_install_failure(&pending_update, update, error) {
                Ok(error) => map_install_error(&error),
                Err(restore_error) => {
                    eprintln!("app update offer restore failed: {restore_error:?}");
                    AppUpdateInstallFailure::InstallFailed
                }
            };
            #[cfg(target_os = "windows")]
            restore_main_window(&app);
            AppUpdateInstallResult::Failure { reason }
        }
    }
}

#[cfg(target_os = "windows")]
fn restore_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if let Err(error) = window.show() {
            eprintln!("main window could not be shown after update failure: {error}");
        }
        if let Err(error) = window.set_focus() {
            eprintln!("main window could not be focused after update failure: {error}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{
        AppUpdateCheckFailure, AppUpdateInstallFailure, PendingUpdate, map_check_error,
        map_install_error, map_reqwest_check_error, restore_after_install_failure,
    };
    use serde_json::Value;
    use tauri_plugin_updater::Error as UpdaterError;

    #[test]
    fn install_without_a_previously_checked_offer_returns_nothing_pending() {
        let pending_update = PendingUpdate::<u32>::default();

        assert!(matches!(
            pending_update.take(),
            Err(AppUpdateInstallFailure::NothingPending)
        ));
    }

    #[test]
    fn failed_install_restores_the_offer_for_a_retry() {
        let pending_update = PendingUpdate::<u32>::default();
        pending_update.store(12).expect("offer is stored");
        let offer = pending_update.take().expect("offer is pending");

        let error = restore_after_install_failure(
            &pending_update,
            offer,
            UpdaterError::Network("download failed".to_owned()),
        )
        .expect("failed offer is restored");

        assert_eq!(
            map_install_error(&error),
            AppUpdateInstallFailure::DownloadFailed
        );
        assert_eq!(pending_update.take().expect("offer is restored"), 12);
    }

    #[test]
    fn restoring_a_failed_install_does_not_replace_a_newer_offer() {
        let pending_update = PendingUpdate::<u32>::default();
        pending_update.store(12).expect("older offer is stored");
        let old_offer = pending_update.take().expect("older offer is pending");
        pending_update.store(13).expect("newer offer is stored");

        restore_after_install_failure(
            &pending_update,
            old_offer,
            UpdaterError::Network("download failed".to_owned()),
        )
        .expect("restoring an older offer succeeds");

        assert_eq!(pending_update.take().expect("newer offer remains"), 13);
    }

    #[test]
    fn updater_network_failure_maps_to_unreachable_without_leaking_its_url() {
        let error =
            UpdaterError::Network("https://private.invalid/update?token=private".to_owned());

        assert_eq!(map_check_error(&error), AppUpdateCheckFailure::Unreachable);
        assert_eq!(
            map_install_error(&error),
            AppUpdateInstallFailure::DownloadFailed
        );
        assert_eq!(
            serde_json::to_string(&map_check_error(&error)).expect("typed failures serialize"),
            "\"unreachable\""
        );
    }

    #[test]
    fn invalid_update_manifest_maps_to_a_typed_check_failure() {
        let error = UpdaterError::Serialization(
            serde_json::from_str::<Value>("{").expect_err("fixture is invalid JSON"),
        );

        assert_eq!(
            map_check_error(&error),
            AppUpdateCheckFailure::InvalidUpdate
        );
    }

    #[test]
    fn latest_json_decode_failure_maps_to_invalid_update() {
        assert_eq!(
            map_reqwest_check_error(true),
            AppUpdateCheckFailure::InvalidUpdate
        );
        assert_eq!(
            map_reqwest_check_error(false),
            AppUpdateCheckFailure::Unreachable
        );
    }

    #[test]
    fn missing_platform_in_an_update_manifest_is_not_reported_as_unreachable() {
        let error = UpdaterError::TargetsNotFound(vec![
            "darwin-aarch64-app".to_owned(),
            "darwin-aarch64".to_owned(),
        ]);

        assert_eq!(
            map_check_error(&error),
            AppUpdateCheckFailure::InvalidUpdate
        );
        assert_eq!(
            serde_json::to_string(&map_check_error(&error)).expect("typed failures serialize"),
            "\"invalid-update\""
        );
    }

    #[test]
    fn invalid_transport_configuration_is_not_reported_as_unreachable() {
        let error = UpdaterError::InsecureTransportProtocol;

        assert_eq!(
            map_check_error(&error),
            AppUpdateCheckFailure::InvalidUpdate
        );
    }

    #[test]
    fn missing_updater_endpoint_is_not_reported_as_unreachable() {
        let error = UpdaterError::EmptyEndpoints;

        assert_eq!(
            map_check_error(&error),
            AppUpdateCheckFailure::InvalidUpdate
        );
    }

    #[test]
    fn signature_mismatch_maps_to_signature_verification_failure() {
        let error = UpdaterError::SignedVersionMismatch {
            signed: "0.0.1".to_owned(),
            announced: "0.0.2".to_owned(),
        };

        assert_eq!(
            map_install_error(&error),
            AppUpdateInstallFailure::SignatureVerificationFailed
        );
    }

    #[test]
    fn signature_without_an_app_version_maps_to_signature_verification_failure() {
        assert_eq!(
            map_install_error(&UpdaterError::MissingSignedVersion),
            AppUpdateInstallFailure::SignatureVerificationFailed
        );
    }

    #[test]
    fn unclassified_update_errors_map_to_install_failed() {
        let error = UpdaterError::InvalidUpdaterFormat;

        assert_eq!(
            map_install_error(&error),
            AppUpdateInstallFailure::InstallFailed
        );
    }
}
