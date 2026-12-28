const permittedSchemes = new Set(["ipc:", "tauri:", "data:"]);
const ipcOrigin = "http://ipc.localhost";

export function findUnapprovedResourceUrls(resourceUrls, pageOrigin) {
  const pageUrl = new URL(pageOrigin);

  return resourceUrls.filter((resourceUrl) => {
    let resource;

    try {
      resource = new URL(resourceUrl, pageUrl);
    } catch {
      return true;
    }

    return (
      !permittedSchemes.has(resource.protocol) &&
      resource.origin !== pageUrl.origin &&
      resource.origin !== ipcOrigin
    );
  });
}
