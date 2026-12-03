export interface SandboxConfig {
  name: string;
  sessionId: string;
  host: string;
  bearerToken: string;
  enabled?: boolean;
}

export interface SandboxStatusResponse {
  data?: {
    sandboxID?: string;
    clientID?: string;
    status?: string;
    devServerResCode?: number;
  };
}
