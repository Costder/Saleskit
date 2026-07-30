export const GMAIL_READONLY_SCOPE =
  "https://www.googleapis.com/auth/gmail.readonly";

export type GmailAccessToken = {
  accessToken: string;
  expiresIn: number | null;
};

export type GmailMessageId = {
  id: string;
  threadId: string | null;
};

export type GmailMessageEnvelope = {
  id: string;
  threadId: string | null;
  from: string;
  subject: string;
};

type TokenResponse = {
  access_token?: string;
  expires_in?: number;
  scope?: string;
};

type ListMessagesResponse = {
  messages?: Array<{
    id?: string;
    threadId?: string;
  }>;
};

type GmailHeader = {
  name?: string;
  value?: string;
};

type GmailPayloadPart = {
  mimeType?: string;
  body?: {
    data?: string;
  };
  parts?: GmailPayloadPart[];
};

type GmailMessageResponse = {
  id?: string;
  threadId?: string;
  payload?: GmailPayloadPart & {
    headers?: GmailHeader[];
  };
};

function assertNonEmpty(value: string, name: string): string {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new Error(`${name} is required`);
  }

  return trimmed;
}

async function parseJsonResponse<T>(response: Response, context: string): Promise<T> {
  if (!response.ok) {
    throw new Error(`${context} failed with ${response.status}`);
  }

  return (await response.json()) as T;
}

export async function refreshGmailAccessToken({
  clientId,
  clientSecret,
  fetcher = fetch,
  refreshToken,
}: {
  clientId: string;
  clientSecret: string;
  fetcher?: typeof fetch;
  refreshToken: string;
}): Promise<GmailAccessToken> {
  const body = new URLSearchParams({
    client_id: assertNonEmpty(clientId, "clientId"),
    client_secret: assertNonEmpty(clientSecret, "clientSecret"),
    grant_type: "refresh_token",
    refresh_token: assertNonEmpty(refreshToken, "refreshToken"),
  });
  const response = await fetcher("https://oauth2.googleapis.com/token", {
    method: "POST",
    body,
  });
  const data = await parseJsonResponse<TokenResponse>(
    response,
    "Gmail token refresh",
  );

  if (!data.access_token) {
    throw new Error("Gmail token response did not include access_token");
  }

  if (data.scope && !data.scope.split(/\s+/).includes(GMAIL_READONLY_SCOPE)) {
    throw new Error("Gmail token does not include gmail.readonly scope");
  }

  return {
    accessToken: data.access_token,
    expiresIn: data.expires_in ?? null,
  };
}

export async function listGmailMessageIds({
  accessToken,
  fetcher = fetch,
  query,
}: {
  accessToken: string;
  fetcher?: typeof fetch;
  query: string;
}): Promise<GmailMessageId[]> {
  const url = new URL("https://gmail.googleapis.com/gmail/v1/users/me/messages");
  url.searchParams.set("q", assertNonEmpty(query, "query"));

  const response = await fetcher(url, {
    headers: {
      Authorization: `Bearer ${assertNonEmpty(accessToken, "accessToken")}`,
    },
  });
  const data = await parseJsonResponse<ListMessagesResponse>(
    response,
    "Gmail message listing",
  );

  return (data.messages ?? [])
    .filter((message) => message.id)
    .map((message) => ({
      id: message.id as string,
      threadId: message.threadId ?? null,
    }));
}

function headerValue(headers: readonly GmailHeader[], name: string): string {
  return (
    headers.find((header) => header.name?.toLowerCase() === name.toLowerCase())
      ?.value ?? ""
  );
}

export async function getGmailMessageEnvelope({
  accessToken,
  fetcher = fetch,
  messageId,
}: {
  accessToken: string;
  fetcher?: typeof fetch;
  messageId: string;
}): Promise<GmailMessageEnvelope> {
  const url = new URL(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
      assertNonEmpty(messageId, "messageId"),
    )}`,
  );
  url.searchParams.set("format", "metadata");
  url.searchParams.append("metadataHeaders", "From");
  url.searchParams.append("metadataHeaders", "Subject");

  const response = await fetcher(url, {
    headers: {
      Authorization: `Bearer ${assertNonEmpty(accessToken, "accessToken")}`,
    },
  });
  const data = await parseJsonResponse<GmailMessageResponse>(
    response,
    "Gmail message metadata",
  );
  const headers = data.payload?.headers ?? [];

  return {
    id: data.id ?? messageId,
    threadId: data.threadId ?? null,
    from: headerValue(headers, "From"),
    subject: headerValue(headers, "Subject"),
  };
}

function decodeBase64Url(value: string): string {
  return Buffer.from(value, "base64url").toString("utf8");
}

function findTextPlain(part: GmailPayloadPart | undefined): string | null {
  if (!part) {
    return null;
  }

  if (part.mimeType === "text/plain" && part.body?.data) {
    return decodeBase64Url(part.body.data);
  }

  for (const child of part.parts ?? []) {
    const text = findTextPlain(child);
    if (text !== null) {
      return text;
    }
  }

  return null;
}

export async function getGmailMessageText({
  accessToken,
  fetcher = fetch,
  messageId,
}: {
  accessToken: string;
  fetcher?: typeof fetch;
  messageId: string;
}): Promise<string> {
  const url = new URL(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
      assertNonEmpty(messageId, "messageId"),
    )}`,
  );
  url.searchParams.set("format", "full");

  const response = await fetcher(url, {
    headers: {
      Authorization: `Bearer ${assertNonEmpty(accessToken, "accessToken")}`,
    },
  });
  const data = await parseJsonResponse<GmailMessageResponse>(
    response,
    "Gmail message body",
  );
  const text = findTextPlain(data.payload);

  if (text === null) {
    throw new Error("Gmail message did not include text/plain body");
  }

  return text;
}
