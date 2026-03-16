import axios, { type AxiosInstance, type AxiosError } from "axios";

// ---- User interface reflecting RUPPI data shape ------------------------
// AuthContext.tsx imports this type — changes here propagate automatically.
export interface User {
  id: string;
  student_id: string;
  email: string;
  firstname: string;
  lastname: string;
  name: string; // Maps from RUPPI "firstname" + "lastname"
  mobile: string;
  profile_pic: string | null;
  class?: string;
  segment?: string;
  address?: string;
}

// ---- Constants ---------------------------------------------------------
const TOKEN_KEY = "trigreexam_auth_token";
const USER_KEY = "trigreexam_auth_user";
const INSTITUTE_ID = "68ce944e4991c520411a5a83";
// Static RUPPI platform token — attached to every request via interceptor.
// This is the platform-level API key, not the student session token.
const RUPPI_API_TOKEN = "80DF6APRL211988KF3D95824CDBBAE6A168";

// ---- Axios instance ----------------------------------------------------
// VITE_API_BASE_URL is defined in frontend/.env
// NOTE: Do NOT set a default Content-Type header — Axios 1.x auto-detects
// it from the request body (application/json for objects, multipart/form-data
// for FormData). A hard-coded default can override FormData auto-detection.
const apiClient: AxiosInstance = axios.create({
  baseURL: (import.meta.env["VITE_API_BASE_URL"] as string | undefined) ?? "https://ruppi.in/api/v1",
  timeout: 15000,
});

// RUPPI uses a two-token system on every request:
//   Authorization: Bearer {PLATFORM_TOKEN}  — authenticates the application
//   token: {SESSION_TOKEN}                  — identifies the logged-in student
//                                             (only present on tests/* endpoints)
apiClient.interceptors.request.use(
  (config) => {
    const sessionToken = localStorage.getItem(TOKEN_KEY);
    const url = config.url ?? "";

    // Platform token goes on every request (app-level auth)
    config.headers["Authorization"] = `Bearer ${RUPPI_API_TOKEN}`;

    // Session token additionally sent on all authenticated (tests/*) endpoints
    if (url.startsWith("tests/") && sessionToken) {
      config.headers["token"] = sessionToken;
    }

    return config;
  },
  (error) => Promise.reject(error),
);

// On 401: clear stale session — PrivateRoutes will redirect to sign-in.
// On X-Session-Degraded: RUPPI external token expired; local JWT still valid.
// Do NOT clear the session — serve cached data and show a soft UI warning.
apiClient.interceptors.response.use(
  (response) => {
    if (response.headers["x-session-degraded"] === "true") {
      window.dispatchEvent(new Event("auth:session-degraded"));
    }
    return response;
  },
  (error: AxiosError) => {
    const url = error.config?.url ?? "";
    if (error.response?.status === 401) {
      console.error(`401 Unauthorized for URL: ${url}`);
      // Only wipe the session when a tests/* endpoint rejects the user's own
      // session token — that means the session genuinely expired.
      // Do NOT clear on auth/* failures (wrong platform key, etc.) because
      // those calls happen pre-login and there is no session to wipe.
      if (url.startsWith("tests/")) {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
      }
    }
    return Promise.reject(error);
  },
);

// ---- Exported profile type --------------------------------------------
export interface UserProfile {
  id: string;
  firstname: string;
  lastname: string;
  email: string;
  mobile: string;
  profile_pic: string | null;
}

// ---- RUPPI API response shapes -----------------------------------------
// All RUPPI responses follow: { status, status_code, data, msg }

interface LoginApiResponse {
  status: boolean;
  status_code: number;
  data: {
    firstname: string;
    student_id: string;
    profile_pic: string | null;
  };
  token: string;
  verified: boolean;
  msg: string;
}

interface RegisterApiResponse {
  status: boolean;
  status_code: number;
  data: {
    id: string; // RUPPI returns "id", not "student_id" — mapped on return below
  };
  msg: string;
}

interface SimpleApiResponse {
  status: boolean;
  status_code: number;
  msg: string;
}

interface ApiResponse<T> {
  status: boolean;
  status_code: number;
  msg: string;
  data: T;
}


// ---- authService -------------------------------------------------------
// The exported shape must remain stable — AuthContext.tsx depends on it.
export const authService = {
  // AUTH-001 — Login
  // RUPPI returns token at root level and minimal user data inside `data`.
  // Missing fields (email, lastname, mobile) are populated by refreshProfile()
  // which AuthContext calls immediately after login.
  login: async (username: string, password: string): Promise<User> => {
    const response = await apiClient.post<LoginApiResponse>(
      `auth/login/${INSTITUTE_ID}`,
      {
        fcmtoken: "",       // No FCM token on web — required field, send empty string
        username,
        password,
        deviceType: "web",
      },
    );

    const { token, data } = response.data;

    // Build a partial User from the login response.
    // AuthContext.refreshProfile() will hydrate the full profile after login.
    const user: User = {
      id: data.student_id,
      student_id: data.student_id,
      firstname: data.firstname,
      lastname: "",
      name: data.firstname,
      email: "",
      mobile: "",
      profile_pic: data.profile_pic ?? null,
    };

    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));

    return user;
  },

  // AUTH-002 — Register (multipart/form-data for optional profile_pic)
  // Fields: firstname, lastname, mobile, email, password, confirm_password,
  //         country, profile_pic (binary)
  register: async (
    formData: FormData,
  ): Promise<{ student_id: string }> => {
    const response = await apiClient.post<RegisterApiResponse>(
      `auth/signup/${INSTITUTE_ID}`,
      formData,
      // Axios 1.x detects FormData and sets multipart/form-data boundary automatically.
    );
    // Map RUPPI's "id" field to the "student_id" key used everywhere in the frontend.
    return { student_id: response.data.data.id };
  },

  // AUTH-003 — Forgot Password (sends OTP to mobile number)
  forgotPassword: async (mobile: string): Promise<void> => {
    await apiClient.post<SimpleApiResponse>(
      `auth/forgot-password-otp/${INSTITUTE_ID}`,
      { mobile },
    );
  },

  // AUTH-004 — Verify Forgot-Password OTP
  verifyOtp: async (mobile: string, otp: string): Promise<void> => {
    await apiClient.post<SimpleApiResponse>(
      `auth/forgot-verify-otp/${INSTITUTE_ID}`,
      { mobile, otp },
    );
  },

  // AUTH-005 — Reset Password
  resetPassword: async (
    mobile: string,
    password: string,
    confirmPassword: string,
  ): Promise<void> => {
    await apiClient.post<SimpleApiResponse>(
      `auth/reset-password/${INSTITUTE_ID}`,
      { mobile, password, confirm_password: confirmPassword },
    );
  },

  // AUTH-006 — Resend Email Verification Code
  resendCode: async (studentId: string): Promise<void> => {
    await apiClient.post<SimpleApiResponse>(
      `auth/resend-code/${INSTITUTE_ID}`,
      { student_id: studentId },
    );
  },

  // AUTH-007 — Verify Student OTP (signup email verification)
  verifyStudentOtp: async (studentId: string, code: string): Promise<void> => {
    await apiClient.post<SimpleApiResponse>(
      `auth/verify/${INSTITUTE_ID}`,
      {
        student_id: studentId,
        code,
        fcmtoken: "",        // No FCM token on web
        deviceType: "web",
        device_id: "web",
      },
    );
  },

  // AUTH-008 — Logout
  // Calls the RUPPI logout endpoint (fire-and-forget), then always clears
  // localStorage regardless of whether the API call succeeds.
  logout: async (): Promise<void> => {
    try {
      await apiClient.get<SimpleApiResponse>("auth/logout");
    } catch {
      // Network or server errors must not prevent the local session from clearing.
    } finally {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    }
  },

  // AUTH-009 — Change Password (authenticated user)
  // The backend returns HTTP 200 even on failure (status: false inside the body),
  // so we must inspect the response and throw explicitly on status: false.
  changePassword: async (
    currentPassword: string,
    newPassword: string,
    confirmPassword: string,
  ): Promise<void> => {
    const response = await apiClient.post<{
      status: boolean;
      status_code: number;
      msg?: string;
      data?: { msg?: string; err?: string };
    }>("tests/change-password", {
      current_password: currentPassword,
      new_password: newPassword,
      confirm_password: confirmPassword,
    });

    if (!response.data.status) {
      // Extract the backend message — it may live in data.msg or root msg
      const message =
        response.data.data?.msg ??
        response.data.msg ??
        "Password change failed. Please try again.";
      throw new Error(message);
    }
  },

  // ---- Session helpers ---------------------------------------------------

  getCurrentUser: (): User | null => {
    const userStr = localStorage.getItem(USER_KEY);
    if (!userStr) return null;
    try {
      return JSON.parse(userStr) as User;
    } catch {
      return null;
    }
  },

  // Checks for the presence of the auth token in localStorage.
  isAuthenticated: (): boolean => {
    return !!localStorage.getItem(TOKEN_KEY);
  },

  // ---- Profile endpoints -------------------------------------------------

  getProfile: async (): Promise<User> => {
    const response = await apiClient.get<{
      status: boolean;
      status_code?: number;
      msg?: string;
      data?: {
        _id: { $oid: string } | string;
        firstname: string;
        lastname: string;
        email: string;
        mobile: string;
        profile_pic: string | null;
      };
    }>("tests/get-profile");

    if (!response.data.status) {
      const message =
        response.data.msg ??
        "Failed to load profile. Please try again.";
      throw new Error(message);
    }

    const raw = response.data.data!;
    // _id may be a Mongo extended-JSON object { $oid: "..." } or a plain string
    const id = typeof raw._id === "object" ? raw._id.$oid : raw._id;

    // Merge with any existing stored user so fields not returned by this
    // endpoint (student_id, class, segment, address) are preserved.
    const existing = authService.getCurrentUser();
    const user: User = {
      ...(existing ?? {}),
      id,
      student_id: existing?.student_id ?? id,
      firstname: raw.firstname,
      lastname: raw.lastname,
      name: `${raw.firstname} ${raw.lastname}`.trim(),
      email: raw.email,
      mobile: raw.mobile,
      profile_pic: raw.profile_pic ?? null,
    };

    localStorage.setItem(USER_KEY, JSON.stringify(user));
    return user;
  },

  // Sends profile update as multipart/form-data (required when profile_pic is included).
  // Fields: firstname, lastname, email, mobile, profile_pic (optional file)
  updateProfile: async (formData: FormData): Promise<void> => {
    const response = await apiClient.post<{
      status: boolean;
      msg?: string;
      data?: { msg?: string };
    }>("tests/update-profile", formData);

    if (!response.data.status) {
      const message =
        response.data.data?.msg ??
        response.data.msg ??
        "Profile update failed. Please try again.";
      throw new Error(message);
    }

    await authService.getProfile();
  },

  // Exposed for other services that need authenticated API access
  getApiClient: (): AxiosInstance => apiClient,
};
