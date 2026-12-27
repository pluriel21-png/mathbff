use std::{fs, path::Path};

use serde_json::Value;

fn read_json(path: &str) -> Value {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join(path);
    let source = fs::read_to_string(&path)
        .unwrap_or_else(|error| panic!("failed to read {}: {error}", path.display()));
    serde_json::from_str(&source)
        .unwrap_or_else(|error| panic!("failed to parse {}: {error}", path.display()))
}

#[test]
fn tauri_application_uses_product_identity_and_single_version_source() {
    let config = read_json("tauri.conf.json");
    let package = read_json("../package.json");

    assert_eq!(config["productName"], "MathBFF");
    assert_eq!(config["identifier"], "io.github.pluriel21-png.mathbff");
    assert_eq!(config["version"], "../package.json");
    assert_eq!(package["version"].as_str(), Some(env!("CARGO_PKG_VERSION")));
}

#[test]
fn tauri_application_uses_a_strict_local_only_csp_without_capabilities() {
    let config = read_json("tauri.conf.json");
    let security = &config["app"]["security"];
    let csp = security["csp"].as_str().expect("CSP must be a string");

    let expected_csp = [
        "default-src 'none'",
        "base-uri 'none'",
        "object-src 'none'",
        "frame-ancestors 'none'",
        "form-action 'none'",
        "script-src 'self'",
        "script-src-attr 'none'",
        "style-src 'self'",
        "style-src-attr 'none'",
        "img-src 'self'",
        "font-src 'self' data:",
        "connect-src 'self' ipc: http://ipc.localhost",
    ]
    .join("; ");
    assert_eq!(csp, expected_csp);

    let capabilities = security["capabilities"]
        .as_array()
        .expect("configured capabilities must be an array");
    let capabilities_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("capabilities");

    if capabilities.is_empty() {
        assert!(
            !capabilities_dir.exists()
                || fs::read_dir(&capabilities_dir)
                    .expect("capabilities directory must be readable")
                    .next()
                    .is_none(),
            "an empty capabilities list implicitly includes every capability file"
        );
    } else {
        for capability in capabilities {
            assert!(
                capability.is_string(),
                "capabilities must be listed explicitly by identifier"
            );
        }
    }
}

#[test]
fn platform_bundles_use_adhoc_macos_signing_and_per_user_windows_nsis() {
    let config = read_json("tauri.conf.json");
    let windows = read_json("tauri.windows.conf.json");
    let icon_paths = config["bundle"]["icon"]
        .as_array()
        .expect("bundle icon paths must be configured");

    assert_eq!(config["bundle"]["macOS"]["signingIdentity"], "-");
    assert_eq!(windows["bundle"]["targets"], serde_json::json!(["nsis"]));
    assert_eq!(
        windows["bundle"]["windows"]["nsis"]["installMode"],
        "currentUser"
    );
    assert_eq!(
        windows["bundle"]["windows"]["nsis"]["languages"],
        serde_json::json!(["French"])
    );

    for icon_path in icon_paths {
        let icon_path = icon_path.as_str().expect("icon path must be a string");
        assert!(
            Path::new(env!("CARGO_MANIFEST_DIR"))
                .join(icon_path)
                .is_file(),
            "configured icon does not exist: {icon_path}"
        );
    }
}

#[test]
fn main_window_uses_tauri_default_size_without_invented_limits() {
    let config = read_json("tauri.conf.json");
    let window = &config["app"]["windows"][0];

    for property in [
        "width",
        "height",
        "minWidth",
        "minHeight",
        "maxWidth",
        "maxHeight",
    ] {
        assert!(
            window[property].is_null(),
            "window property {property} must use the Tauri default"
        );
    }
}

#[test]
fn macos_bundle_declares_french_development_region() {
    let info_plist_path = Path::new(env!("CARGO_MANIFEST_DIR")).join("Info.plist");
    let info_plist = fs::read_to_string(&info_plist_path)
        .unwrap_or_else(|error| panic!("failed to read {}: {error}", info_plist_path.display()));

    assert!(
        info_plist.contains("<key>CFBundleDevelopmentRegion</key>\n    <string>fr</string>"),
        "Info.plist must set CFBundleDevelopmentRegion to fr"
    );
}
