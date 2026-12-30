use std::{fs, path::Path, process::Command};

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
fn tauri_application_uses_a_strict_local_only_csp_without_webview_capabilities() {
    let config = read_json("tauri.conf.json");
    let security = &config["app"]["security"];
    assert_eq!(config["app"]["withGlobalTauri"], false);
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
    assert!(
        capabilities.is_empty(),
        "Rust-owned commands require no webview capability permissions"
    );
    let capabilities_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("capabilities");

    assert!(
        !capabilities_dir.exists()
            || fs::read_dir(&capabilities_dir)
                .expect("capabilities directory must be readable")
                .next()
                .is_none(),
        "an empty capabilities list must not implicitly include capability files"
    );
}

#[test]
fn e2e_overlay_configures_test_only_wdio_capabilities() {
    let overlay = read_json("tauri.e2e.conf.json");
    let security = &overlay["app"]["security"];
    let security_settings = security
        .as_object()
        .expect("E2E security settings must be an object");
    assert_eq!(
        security_settings
            .keys()
            .map(String::as_str)
            .collect::<Vec<_>>(),
        ["capabilities"],
        "the E2E overlay must set only capabilities; CSP and dangerous settings must inherit the release policy"
    );
    let capabilities = security["capabilities"]
        .as_array()
        .expect("E2E capabilities must be an array");

    assert_eq!(capabilities.len(), 1);
    assert_eq!(capabilities[0]["identifier"], "mathbff-e2e");
    assert_eq!(capabilities[0]["windows"], serde_json::json!(["main"]));
    assert_eq!(
        capabilities[0]["permissions"],
        serde_json::json!(["wdio:allow-get-window-states", "wdio-webdriver:default"])
    );
    assert_eq!(overlay["app"]["withGlobalTauri"], true);
    assert_eq!(overlay["build"]["frontendDist"], "../dist-e2e");
    assert!(
        security["csp"].is_null(),
        "the E2E overlay must inherit the strict base CSP"
    );
}

#[test]
fn default_build_dependency_graph_excludes_e2e_plugins() {
    let manifest = Path::new(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml");
    let output = Command::new("cargo")
        .arg("tree")
        .arg("--locked")
        .arg("--manifest-path")
        .arg(&manifest)
        .arg("--edges")
        .arg("normal")
        .arg("--prefix")
        .arg("none")
        .output()
        .expect("cargo tree must run");

    assert!(
        output.status.success(),
        "cargo tree failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    let dependencies = String::from_utf8_lossy(&output.stdout);
    assert!(
        !dependencies.contains("tauri-plugin-wdio-webdriver"),
        "default dependencies must exclude the E2E WebDriver plugin"
    );
    assert!(
        !dependencies.contains("tauri-plugin-wdio "),
        "default dependencies must exclude the E2E WDIO API plugin"
    );
}

#[test]
fn platform_bundles_use_adhoc_macos_signing_and_per_user_windows_nsis() {
    let config = read_json("tauri.conf.json");
    let windows = read_json("tauri.windows.conf.json");
    let icon_paths = config["bundle"]["icon"]
        .as_array()
        .expect("bundle icon paths must be configured");

    assert!(
        windows.get("app").is_none(),
        "the Windows overlay must not override app security settings such as the strict CSP"
    );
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

#[test]
fn updater_release_configuration_uses_https_and_the_embedded_public_key() {
    let config = read_json("tauri.conf.json");
    let updater = &config["plugins"]["updater"];

    assert_eq!(
        updater["endpoints"],
        serde_json::json!([
            "https://github.com/pluriel21-png/mathbff/releases/latest/download/latest.json"
        ])
    );
    assert_eq!(
        updater["pubkey"],
        "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDU1MTU0RjE4NTE0M0Y1MkMKUldRczlVTlJHRThWVll0Wjc2MDlESDkrdmthU1BDWEtPRjFNNnJJWTFCVG1VWFRMM2ZjMHBGL1oK"
    );
    assert!(
        updater["dangerousInsecureTransportProtocol"].is_null(),
        "the base updater must enforce HTTPS"
    );
    assert_eq!(
        updater["requireSignedVersion"], true,
        "the signed artifact version must match the version announced by the endpoint"
    );
    assert!(
        config["bundle"]["createUpdaterArtifacts"].is_null(),
        "ordinary builds must not require a private signing key"
    );
}

#[test]
fn release_overlay_disables_automatic_updater_artifacts_for_isolated_signing() {
    let overlay = read_json("tauri.release.conf.json");

    assert_eq!(overlay["bundle"]["createUpdaterArtifacts"], false);
    assert!(
        overlay["plugins"]["updater"]["pubkey"].is_null(),
        "the release overlay must inherit the reviewed public key"
    );
    assert!(
        overlay["plugins"]["updater"]["endpoints"].is_null(),
        "the release overlay must inherit the production endpoint"
    );
    assert!(
        overlay["plugins"]["updater"]["dangerousInsecureTransportProtocol"].is_null(),
        "the release overlay must inherit HTTPS enforcement"
    );
}

#[test]
fn e2e_overlay_uses_only_a_loopback_updater_endpoint_and_inherits_its_key() {
    let overlay = read_json("tauri.e2e.conf.json");
    let updater = &overlay["plugins"]["updater"];

    assert_eq!(
        updater["endpoints"],
        serde_json::json!(["http://127.0.0.1:9/"])
    );
    assert_eq!(updater["dangerousInsecureTransportProtocol"], true);
    assert!(
        updater["pubkey"].is_null(),
        "the E2E overlay must not replace the production public key"
    );
}

#[test]
fn windows_overlay_uses_passive_update_installation_without_replacing_the_key() {
    let overlay = read_json("tauri.windows.conf.json");

    assert_eq!(
        overlay["plugins"]["updater"]["windows"]["installMode"],
        "passive"
    );
    assert!(
        overlay["plugins"]["updater"]["pubkey"].is_null(),
        "the Windows overlay must not replace the production public key"
    );
    assert!(
        overlay["plugins"]["updater"]["dangerousInsecureTransportProtocol"].is_null(),
        "the Windows overlay must inherit HTTPS enforcement"
    );
}
