/**
 * Cognigy REST API client wrapper.
 * Provides a configured instance of the official Cognigy client.
 */

import { RestAPIClient } from "@cognigy/rest-api-client";
import type { Config } from "./config.js";

/** Below the 60 seconds after which most MCP clients give up on a tool call. */
const REQUEST_TIMEOUT_MS = 50_000;

export type CognigyClient = ReturnType<typeof createCognigyClient>;

export function createCognigyClient(config: Config) {
  const client = new RestAPIClient({
    baseUrl: config.cognigyBaseUrl,
  });

  client.setCredentials({
    type: "ApiKey",
    apiKey: config.cognigyApiKey,
  });

  // Workaround: The rest-api-client sends a JSON body on GET requests,
  // which causes Cognigy Trial (and possibly other environments) to
  // return 403 Forbidden. We patch the HTTP adapter to remove the body
  // from GET requests.
  patchHttpAdapterForGetRequests(client, config);

  return client;
}

/**
 * Patches the HTTP adapter to remove request body from GET requests.
 *
 * The official @cognigy/rest-api-client incorrectly includes the query
 * parameters as a JSON body in GET requests. While the parameters are
 * also in the URL query string, the presence of a body causes some
 * Cognigy API environments (e.g., Trial) to reject the request with
 * 403 Forbidden.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function patchHttpAdapterForGetRequests(client: any, config: Config): void {
  const httpAdapter = client.getHttpAdapter();
  const originalConvertRequest = httpAdapter.convertRequest.bind(httpAdapter);

  httpAdapter.convertRequest = async function (
    request: Parameters<typeof originalConvertRequest>[0],
    clientArg: Parameters<typeof originalConvertRequest>[1]
  ) {
    if (!config.isConfigured) {
      throw new Error(
        "Cognigy credentials not configured. Set COGNIGY_BASE_URL and COGNIGY_API_KEY."
      );
    }

    assertSafePath((request as { url: string }).url);

    const axiosConfig = await originalConvertRequest(request, clientArg);

    // The client sets no timeout, so a stalled connection would hang forever.
    // File uploads (streams and forms) may legitimately take longer.
    if (!isUpload(axiosConfig.data)) {
      axiosConfig.timeout ??= REQUEST_TIMEOUT_MS;
    }

    // Remove body/data from GET requests
    if (axiosConfig.method === "GET") {
      delete axiosConfig.data;
    }

    return axiosConfig;
  };

  const originalHandleError = httpAdapter.handleError.bind(httpAdapter);
  httpAdapter.handleError = function (error: { code?: string }) {
    if (error?.code === "ECONNABORTED") {
      throw new Error(
        `Cognigy did not respond within ${REQUEST_TIMEOUT_MS / 1000} seconds. A change may still have been applied: check before retrying.`
      );
    }
    return originalHandleError(error);
  };
}

/** The client puts IDs into the path unescaped, so "../" could reach another resource. */
function assertSafePath(url: string): void {
  const [path = ""] = url.split("?");
  if (new URL(path, "http://localhost").pathname.split("/").length !== path.split("/").length || /[#\\]|%2f\.\.|\.\.%2f/i.test(path)) {
    throw new Error("Invalid ID: it must not contain path characters.");
  }
}

function isUpload(data: unknown): boolean {
  return data instanceof FormData || typeof (data as { pipe?: unknown } | undefined)?.pipe === "function";
}
