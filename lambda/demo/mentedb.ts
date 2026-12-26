import { createHash } from "crypto";

export interface MentedbAccess {
  MENTEDB_API_KEY: string;
  MENTEDB_API_URL: string;
}

// The same name always gives the same id.
export function uuidFrom(name: string): string {
  const h = createHash("sha1").update(`mentedb-demo:${name}`).digest("hex");
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    "5" + h.slice(13, 16),
    ((parseInt(h.slice(16, 18), 16) & 0x3f) | 0x80).toString(16).padStart(2, "0") + h.slice(18, 20),
    h.slice(20, 32),
  ].join("-");
}

/** An answer of MenteDB that is not a success. */
export class MentedbError extends Error {
  readonly status: number;
  constructor(what: string, status: number, text: string) {
    super(`MenteDB ${what} failed (${status}): ${text}`);
    this.status = status;
  }
}

export async function callTool(
  access: MentedbAccess,
  toolName: string,
  args: Record<string, unknown>
): Promise<unknown> {
  const resp = await fetch(`${access.MENTEDB_API_URL}/mcp/v1/tools/call`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${access.MENTEDB_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ name: toolName, arguments: args }),
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new MentedbError(toolName, resp.status, text);
  }

  const data = (await resp.json()) as {
    content?: Array<{ type: string; text: string }>;
  };

  // MCP tool responses wrap result in content[0].text as a JSON string
  const textContent = data.content?.find((c) => c.type === "text");
  if (textContent) {
    try {
      return JSON.parse(textContent.text);
    } catch {
      return textContent.text;
    }
  }
  return data;
}

export async function mentedbRestGet(
  access: MentedbAccess,
  path: string
): Promise<unknown> {
  const resp = await fetch(`${access.MENTEDB_API_URL}${path}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${access.MENTEDB_API_KEY}`,
      "Content-Type": "application/json",
    },
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new MentedbError(`GET ${path}`, resp.status, text);
  }

  return resp.json();
}
