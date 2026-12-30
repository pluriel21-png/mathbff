#[cfg(all(feature = "e2e", not(debug_assertions)))]
compile_error!("the e2e feature is only supported in debug builds");

mod app_updater;
mod backup_folder_probe;

pub fn run() -> tauri::Result<()> {
    let builder = tauri::Builder::default()
        .enable_macos_default_menu(false)
        .plugin(tauri_plugin_updater::Builder::new().build());

    #[cfg(feature = "e2e")]
    let builder = builder
        .plugin(tauri_plugin_wdio::init())
        .plugin(tauri_plugin_wdio_webdriver::init());

    #[cfg(target_os = "macos")]
    let builder = builder.setup(|app| {
        app.handle().set_menu(french_macos_menu(app)?)?;
        Ok(())
    });

    builder
        .plugin(tauri_plugin_dialog::init())
        .manage(app_updater::PendingAppUpdate::default())
        .invoke_handler(tauri::generate_handler![
            app_updater::get_running_version,
            app_updater::check_for_app_update,
            app_updater::install_app_update_and_restart,
            backup_folder_probe::get_remembered_backup_folder,
            backup_folder_probe::choose_backup_folder,
            backup_folder_probe::probe_remembered_backup_folder,
        ])
        .run(tauri::generate_context!())
}

#[cfg(target_os = "macos")]
fn french_macos_menu<R: tauri::Runtime>(
    app: &tauri::App<R>,
) -> tauri::Result<tauri::menu::Menu<R>> {
    use tauri::menu::{AboutMetadata, Menu, PredefinedMenuItem, Submenu};

    let about = AboutMetadata {
        name: Some("MathBFF".to_owned()),
        version: Some(env!("CARGO_PKG_VERSION").to_owned()),
        ..Default::default()
    };

    let application = Submenu::with_items(
        app,
        "MathBFF",
        true,
        &[
            &PredefinedMenuItem::about(app, Some("À propos de MathBFF"), Some(about))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::services(app, Some("Services"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, Some("Masquer MathBFF"))?,
            &PredefinedMenuItem::hide_others(app, Some("Masquer les autres"))?,
            &PredefinedMenuItem::show_all(app, Some("Tout afficher"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::quit(app, Some("Quitter MathBFF"))?,
        ],
    )?;
    let edit = Submenu::with_items(
        app,
        "Édition",
        true,
        &[
            &PredefinedMenuItem::undo(app, Some("Annuler"))?,
            &PredefinedMenuItem::redo(app, Some("Rétablir"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, Some("Couper"))?,
            &PredefinedMenuItem::copy(app, Some("Copier"))?,
            &PredefinedMenuItem::paste(app, Some("Coller"))?,
            &PredefinedMenuItem::select_all(app, Some("Tout sélectionner"))?,
        ],
    )?;
    let view = Submenu::with_items(
        app,
        "Présentation",
        true,
        &[&PredefinedMenuItem::fullscreen(app, Some("Plein écran"))?],
    )?;
    let window = Submenu::with_items(
        app,
        "Fenêtre",
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some("Réduire"))?,
            &PredefinedMenuItem::zoom(app, Some("Agrandir"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::close_window(app, Some("Fermer"))?,
        ],
    )?;

    Menu::with_items(app, &[&application, &edit, &view, &window])
}
