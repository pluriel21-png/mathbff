const permittedSchemes = new Set(["ipc:", "tauri:", "data:"]);
const ipcOrigin = "http://ipc.localhost";

export function findUnapprovedResourceUrls(resourceUrls, pageOrigin) {
  const pageUrl = new URL(pageOrigin);
  const pageHasTupleOrigin = pageUrl.origin !== "null";

  return resourceUrls.filter((resourceUrl) => {
    let resource;

    try {
      resource = new URL(resourceUrl, pageUrl);
    } catch {
      return true;
    }

    const sameOrigin =
      pageHasTupleOrigin &&
      resource.origin !== "null" &&
      resource.origin === pageUrl.origin;

    return (
      !permittedSchemes.has(resource.protocol) &&
      !sameOrigin &&
      resource.origin !== ipcOrigin
    );
  });
}
