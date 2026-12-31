export class SignedOut extends Error {}

async function detail(response: Response) {
  try {
    const body = await response.json();
    if (typeof body.detail === "string") return body.detail;
    if (Array.isArray(body.detail)) return body.detail.map((item: { msg?: string }) => item.msg).filter(Boolean).join("; ");
  } catch { /* A proxy may return HTML. */ }
  return `Request failed (${response.status}).`;
}

// Calls the same API as the website, using the session cookie from sign-in.
export async function call<T = any>(api: string, path: string, method = "GET", body?: unknown): Promise<T> {
  const form = typeof FormData !== "undefined" && body instanceof FormData;
  const send = () => fetch(api + path, {
    method, credentials: "include",
    headers: body !== undefined && !form ? { "Content-Type": "application/json" } : undefined,
    body: body === undefined ? undefined : form ? (body as FormData) : JSON.stringify(body),
  });
  let response = await send();
  if (response.status === 401) {
    const renewed = await fetch(api + "/api/auth/refresh", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" } });
    if (!renewed.ok) throw new SignedOut("Your session has expired. Please sign in again.");
    response = await send();
    if (response.status === 401) throw new SignedOut("Your session has expired. Please sign in again.");
  }
  if (!response.ok) throw new Error(await detail(response));
  return response.status === 204 ? (undefined as T) : response.json();
}

export const photoForm = (photo: { uri: string; mimeType?: string | null }) => {
  const type = photo.mimeType === "image/png" ? "image/png" : "image/jpeg";
  const form = new FormData();
  form.append("file", { uri: photo.uri, name: type === "image/png" ? "result-sheet.png" : "result-sheet.jpg", type } as unknown as Blob);
  return form;
};
