import { getBrowserHeaders } from './http';
import { log } from '../utils';

export function joinManusSession(
  tag: string,
  sessionId: string,
  token: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const wsUrl = new URL(
      Bun.env.MANUS_CHAT_WEBSOCKET_URL || "wss://api.manus.im/socket.io/",
    );
    wsUrl.searchParams.set("EIO", "4");
    wsUrl.searchParams.set("transport", "websocket");
    wsUrl.searchParams.set("maxSessionSubscriptions", "16");
    wsUrl.searchParams.set("sessionViewUpdates", "1");
    wsUrl.searchParams.set("modelRefusalConfirm", "1");

    const ws = new WebSocket(wsUrl);
    const timeoutMs = Number(Bun.env.MANUS_JOIN_TIMEOUT_SEC || 15) * 1000;
    let settled = false;
    let socketIoConnected = false;
    let joinSent = false;

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      try {
        ws.close();
      } catch {
        // Socket may already be closed.
      }
      if (err) reject(err);
      else resolve();
    };

    const timeout = setTimeout(() => {
      finish(
        new Error(
          joinSent
            ? `Timeout menunggu respons join_session setelah ${timeoutMs / 1000}s.`
            : `Timeout saat menghubungkan atau autentikasi Socket.IO setelah ${timeoutMs / 1000}s.`,
        ),
      );
    }, timeoutMs);

    ws.addEventListener("open", () => {
      log(
        tag,
        "SOCKET",
        "WebSocket chat tersambung; menunggu Engine.IO handshake.",
      );
    });

    ws.addEventListener("message", (event) => {
      const frame = String(event.data);

      // Engine.IO heartbeat: server ping must be answered with pong.
      if (frame === "2") {
        if (ws.readyState === WebSocket.OPEN) ws.send("3");
        return;
      }

      // Engine.IO open packet: authenticate the Socket.IO namespace.
      if (frame.startsWith("0")) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(`40${JSON.stringify({ token })}`);
        }
        return;
      }

      if (frame.startsWith("44")) {
        finish(
          new Error(
            `Autentikasi Socket.IO ditolak server: ${frame.slice(0, 300)}`,
          ),
        );
        return;
      }

      if (frame.startsWith("41")) {
        finish(
          new Error(
            `Socket.IO namespace ditutup server: ${frame.slice(0, 200)}`,
          ),
        );
        return;
      }

      // Socket.IO namespace connected. Send the actual session join event.
      if (frame.startsWith("40")) {
        if (socketIoConnected) return;
        socketIoConnected = true;
        log(tag, "SOCKET", "Autentikasi Socket.IO diterima.");

        const alphabet =
          "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
        const randomBytes = crypto.getRandomValues(new Uint8Array(22));
        const messageId = Array.from(
          randomBytes,
          (byte) => alphabet[byte % alphabet.length],
        ).join("");
        const payload = {
          id: messageId,
          timestamp: Date.now(),
          type: "join_session",
          sessionId,
          lastMessageId: "new_session",
          version: 2,
          sessionView: {},
        };

        ws.send(`42${JSON.stringify(["message", payload])}`);
        joinSent = true;
        log(
          tag,
          "JOIN",
          "Event join_session terkirim; menunggu eventsNotifyEventsAfter.",
        );
        return;
      }

      if (!frame.startsWith("42")) return;

      let packet: unknown;
      try {
        packet = JSON.parse(frame.slice(2));
      } catch {
        return;
      }

      if (!Array.isArray(packet) || packet[0] !== "message") return;
      const message = packet[1] as
        | {
            type?: string;
            sessionId?: string;
            message?: string;
            event?: { type?: string; sessionView?: { status?: string } };
          }
        | undefined;
      if (!message || message.sessionId !== sessionId) return;

      if (message.type === "session_subscriptions") {
        log(tag, "JOIN", "Server mengirim session_subscriptions.");
        return;
      }

      if (message.type === "agent_error") {
        finish(
          new Error(
            `join_session ditolak: ${message.message || "agent_error"}`,
          ),
        );
        return;
      }

      if (
        message.type === "event" &&
        message.event?.type === "eventsNotifyEventsAfter"
      ) {
        const status = message.event.sessionView?.status || "unknown";
        log(
          tag,
          "JOINED",
          `Server mengonfirmasi eventsNotifyEventsAfter (sessionView.status=${status}).`,
        );
        finish();
      }
    });

    ws.addEventListener("error", () => {
      finish(new Error("WebSocket chat mengalami connection error."));
    });

    ws.addEventListener("close", (event) => {
      if (!settled) {
        finish(
          new Error(
            `WebSocket chat tertutup sebelum join terkonfirmasi (code=${event.code}, reason=${event.reason || "none"}).`,
          ),
        );
      }
    });
  });
}
