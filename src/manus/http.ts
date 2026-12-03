import { CLIENT_ID, USER_AGENT } from '../config';

export function getBrowserHeaders(token: string): Record<string, string> {
  return {
    accept: "application/json",
    "accept-language": "id-ID,id;q=0.5",
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
    origin: "https://manus.im",
    referer: "https://manus.im/",
    "user-agent": USER_AGENT,
    "x-client-id": CLIENT_ID,
    "x-client-locale": "id",
    "x-client-timezone": "Asia/Jakarta",
    "x-client-timezone-offset": "-420",
    "x-client-type": "web",
    "x-product-name": "manus",
  };
}
