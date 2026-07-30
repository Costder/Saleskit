export function isAllowedUserEmail({
  email,
  allowedEmail,
}: {
  email: string | null | undefined;
  allowedEmail: string | null | undefined;
}): boolean {
  if (!email || !allowedEmail) {
    return false;
  }

  return email.trim().toLowerCase() === allowedEmail.trim().toLowerCase();
}

type LocalRuntimeEnv = {
  DATABASE_URL?: string;
  LOCAL_AUTH_BYPASS?: string;
};

export function localAuthBypassEnabled(env: LocalRuntimeEnv): boolean {
  if (env.LOCAL_AUTH_BYPASS !== "true" || !env.DATABASE_URL) {
    return false;
  }

  try {
    return ["127.0.0.1", "::1", "localhost"].includes(
      new URL(env.DATABASE_URL).hostname,
    );
  } catch {
    return false;
  }
}

export function isLocalAuthBypassEnabled(): boolean {
  return localAuthBypassEnabled({
    DATABASE_URL: process.env.DATABASE_URL,
    LOCAL_AUTH_BYPASS: process.env.LOCAL_AUTH_BYPASS,
  });
}
