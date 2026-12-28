// Production authentication goes through Vercel's same-origin /api rewrite.
// This avoids browser and mobile-network failures when Render is contacted
// directly. Local development still talks to the configured backend.
const API_URL = import.meta.env.DEV
  ? (import.meta.env.VITE_API_URL || "http://127.0.0.1:8000")
      .trim()
      .replace(/^https\\:/, "https:")
      .replace(/^http\\:/, "http:")
      .replace(/\/$/, "")
  : "";

// ==========================================
// USER TYPES
// ==========================================

export interface User {
  id: number;
  full_name: string;
  email: string;
  phone_number?: string | null;
  role: string;
  is_active: boolean;
  must_change_password: boolean;
}

export interface UserProfileUpdate {
  full_name?: string;
  phone_number?: string | null;
}

export class ApiRequestError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
  }
}
export class MfaRequiredError extends Error {
  challengeToken: string;
  constructor(token:string){super("Enter your administrator verification code.");this.name="MfaRequiredError";this.challengeToken=token}
}

// ==========================================
// LOGIN USER
// ==========================================

export async function loginUser(
  emailOrPhone: string,
  password: string
) {
  const formData = new URLSearchParams();

  formData.append("username", emailOrPhone);
  formData.append("password", password);

  const response = await fetch(`${API_URL}/api/auth/login`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: formData,
  });

  if (!response.ok) {
    let message = "Invalid email/phone number or password.";
    try {
      const data = await response.json();
      if (typeof data.detail === "string") message = data.detail;
    } catch { /* keep the safe default */ }
    throw new Error(message);
  }

  const data=await response.json() as {access_token?:string;refresh_token?:string;token_type?:string;mfa_required?:boolean;challenge_token?:string};
  if(data.mfa_required&&data.challenge_token)throw new MfaRequiredError(data.challenge_token);
  return data as {
    access_token: string;
    refresh_token: string;
    token_type: string;
  };
}

export async function verifyAdministratorMfa(challengeToken:string,code:string){
 const response=await fetch(`${API_URL}/api/auth/mfa/verify`,{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({challenge_token:challengeToken,code})});
 if(!response.ok){let message="Invalid authenticator or recovery code.";try{const data=await response.json();if(typeof data.detail==="string")message=data.detail}catch{}throw new Error(message)}
}

const SESSION_TIMEOUT_MS = 20_000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = SESSION_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function refreshSession(refreshToken: string) {
  const response = await fetchWithTimeout(`${API_URL}/api/auth/refresh`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: refreshToken ? JSON.stringify({ refresh_token: refreshToken }) : undefined,
  });
  if (!response.ok) {
    throw new ApiRequestError("Your saved session has expired. Please sign in again.", response.status);
  }
  return response.json() as Promise<{ access_token: string; refresh_token: string; token_type: string }>;
}

// ==========================================
// GET CURRENT USER
// ==========================================

export async function getCurrentUser(
  token: string
): Promise<User> {
  const response = await fetchWithTimeout(`${API_URL}/api/auth/me`, {
    credentials: "include",
    headers: {
      ...(token && token !== "cookie-session" ? {Authorization: `Bearer ${token}`} : {}),
    },
  });

  if (!response.ok) {
    throw new ApiRequestError(
      response.status === 401 || response.status === 403
        ? "Your session has expired."
        : "The authentication service is temporarily unavailable.",
      response.status
    );
  }

  return response.json();
}

// ==========================================
// UPDATE CURRENT USER PROFILE
// ==========================================

export async function updateCurrentUser(
  token: string,
  data: UserProfileUpdate
): Promise<User> {
  const response = await fetch(`${API_URL}/api/auth/me`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    let errorMessage = "Unable to update your profile.";

    try {
      const errorData = await response.json();

      if (typeof errorData.detail === "string") {
        errorMessage = errorData.detail;
      } else if (Array.isArray(errorData.detail)) {
        errorMessage = errorData.detail
          .map((item: { msg?: string }) => item.msg || "Invalid value")
          .join(". ");
      }
    } catch {
      // Use the default error message if the response is not JSON.
    }

    throw new Error(errorMessage);
  }

  return response.json() as Promise<User>;
}

// ==========================================
// CHANGE PASSWORD TYPES
// ==========================================

export interface ChangePasswordData {
  current_password?: string;
  new_password: string;
  confirm_password: string;
  email?: string;
}

export async function requestPasswordReset(email: string): Promise<{ message: string }> {
  const response = await fetch(`${API_URL}/api/auth/forgot-password`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Unable to request a reset link.");
  return data;
}

export async function resetPassword(token: string, new_password: string, confirm_password: string): Promise<{ message: string }> {
  const response = await fetch(`${API_URL}/api/auth/reset-password`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, new_password, confirm_password }) });
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Unable to reset password.");
  return data;
}

// ==========================================
// CHANGE CURRENT USER PASSWORD
// ==========================================

export async function changePassword(
  token: string,
  data: ChangePasswordData
): Promise<{ message: string }> {
  const response = await fetch(
    `${API_URL}/api/auth/change-password`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    }
  );

  if (!response.ok) {
    let errorMessage = "Unable to change password.";

    try {
      const errorData = await response.json();

      if (typeof errorData.detail === "string") {
        errorMessage = errorData.detail;
      } else if (Array.isArray(errorData.detail)) {
        errorMessage = errorData.detail
          .map(
            (item: { msg?: string }) =>
              item.msg || "Invalid password"
          )
          .join(". ");
      }
    } catch {
      // Keep the default error message.
    }

    throw new Error(errorMessage);
  }

  return response.json() as Promise<{
    message: string;
  }>;
}
