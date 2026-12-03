import { KEEPALIVE_INTERVAL } from './config';
import { log } from './utils';

export function connectVncGuard(
  tag: string,
  host: string,
  otp: string,
  onReady?: () => void,
): Promise<void> {
  return new Promise((resolve) => {
    const wsUrl = `wss://${host}/vnc`;
    log(tag, "INFO", `Menghubungkan ke ${wsUrl} ...`);

    const ws = new WebSocket(wsUrl, ["rfb", otp]);
    ws.binaryType = "arraybuffer";

    let keepaliveTimer: ReturnType<typeof setInterval> | null = null;
    let rfbHandshakeStep = 0;
    let txBytes = 0;
    let rxBytes = 0;
    let txMessages = 0;
    let rxMessages = 0;
    let keepaliveCount = 0;
    let framebufferWidth = 0;
    let framebufferHeight = 0;
    let rxBuffer = new Uint8Array(0);
    let lastDataLogAt = 0;
    let lastDataLogBytes = 0;
    let lastDataLogMessages = 0;
    const debug = Bun.env.VNC_DEBUG === "1";

    const sendRfb = (payload: Uint8Array, label: string) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      ws.send(payload);
      txBytes += payload.byteLength;
      txMessages += 1;
      if (debug)
        log(
          tag,
          "VNC-TX",
          `${label}: ${payload.byteLength} byte(s), total=${txBytes}`,
        );
    };

    const sendFramebufferUpdateRequest = (
      incremental: boolean,
      label: string,
    ) => {
      const payload = new Uint8Array(10);
      const view = new DataView(payload.buffer);
      payload[0] = 3;
      payload[1] = incremental ? 1 : 0;
      view.setUint16(2, 0, false);
      view.setUint16(4, 0, false);
      view.setUint16(6, framebufferWidth, false);
      view.setUint16(8, framebufferHeight, false);
      sendRfb(payload, `${label} (${framebufferWidth}x${framebufferHeight})`);
    };

    const cleanup = () => {
      if (keepaliveTimer) {
        clearInterval(keepaliveTimer);
        keepaliveTimer = null;
      }
    };

    ws.addEventListener("open", () => {
      log(tag, "OK", "WebSocket VNC tersambung.");
      if (debug)
        log(
          tag,
          "VNC-DEBUG",
          `readyState=${ws.readyState}, protocol=${ws.protocol || "unknown"}`,
        );
    });

    ws.addEventListener("message", (event) => {
      const incoming = new Uint8Array(event.data as ArrayBuffer);
      rxBytes += incoming.byteLength;
      rxMessages += 1;

      // After ServerInit this guard only monitors the stream; it does not decode framebuffer
      // rectangles. Do not append pixel data to rxBuffer or memory usage will grow forever.
      if (rfbHandshakeStep === 4) {
        if (debug) {
          const now = Date.now();
          if (now - lastDataLogAt >= 5000) {
            const intervalBytes = rxBytes - lastDataLogBytes;
            const intervalMessages = rxMessages - lastDataLogMessages;
            log(
              tag,
              "VNC-DATA",
              `Menerima data VNC: ${intervalMessages} pesan / ${intervalBytes} byte dalam ${Math.round((now - (lastDataLogAt || now - 5000)) / 1000)} detik; total=${rxMessages} pesan / ${rxBytes} byte.`,
            );
            lastDataLogAt = now;
            lastDataLogBytes = rxBytes;
            lastDataLogMessages = rxMessages;
          }
        }
        return;
      }

      const combined = new Uint8Array(
        rxBuffer.byteLength + incoming.byteLength,
      );
      combined.set(rxBuffer);
      combined.set(incoming, rxBuffer.byteLength);
      rxBuffer = combined;

      if (debug) {
        const preview = Array.from(incoming.slice(0, 16), (byte) =>
          byte.toString(16).padStart(2, "0"),
        ).join(" ");
        log(
          tag,
          "VNC-RX",
          `message #${rxMessages}: ${incoming.byteLength} byte(s), step=${rfbHandshakeStep}, first=${preview || "(empty)"}, total=${rxBytes}`,
        );
      }

      while (true) {
        if (rfbHandshakeStep === 0) {
          if (rxBuffer.byteLength < 12) break;
          const version = new TextDecoder().decode(rxBuffer.slice(0, 12));
          if (!version.startsWith("RFB ")) {
            log(
              tag,
              "ERROR",
              `Header protokol VNC tidak valid: ${JSON.stringify(version)}`,
            );
            cleanup();
            ws.close();
            return;
          }
          rxBuffer = rxBuffer.slice(12);
          sendRfb(
            new TextEncoder().encode("RFB 003.008\n"),
            "RFB protocol version",
          );
          rfbHandshakeStep = 1;
          continue;
        }

        if (rfbHandshakeStep === 1) {
          if (rxBuffer.byteLength < 2) break;
          const securityTypeCount = rxBuffer[0];
          if (
            securityTypeCount < 1 ||
            rxBuffer.byteLength < 1 + securityTypeCount
          )
            break;
          const securityTypes = rxBuffer.slice(1, 1 + securityTypeCount);
          if (!securityTypes.includes(1)) {
            log(
              tag,
              "ERROR",
              `Server tidak menawarkan security type None; tersedia=${Array.from(securityTypes).join(",")}`,
            );
            cleanup();
            ws.close();
            return;
          }
          rxBuffer = rxBuffer.slice(1 + securityTypeCount);
          sendRfb(new Uint8Array([1]), "SecurityType selection");
          rfbHandshakeStep = 2;
          continue;
        }

        if (rfbHandshakeStep === 2) {
          if (rxBuffer.byteLength < 4) break;
          const securityResult = new DataView(
            rxBuffer.buffer,
            rxBuffer.byteOffset,
            4,
          ).getUint32(0, false);
          rxBuffer = rxBuffer.slice(4);
          if (securityResult !== 0) {
            log(
              tag,
              "ERROR",
              `VNC security handshake ditolak (result=${securityResult}).`,
            );
            cleanup();
            ws.close();
            return;
          }
          sendRfb(new Uint8Array([1]), "ClientInit (shared=1)");
          rfbHandshakeStep = 3;
          continue;
        }

        if (rfbHandshakeStep === 3) {
          if (rxBuffer.byteLength < 24) break;
          const view = new DataView(
            rxBuffer.buffer,
            rxBuffer.byteOffset,
            rxBuffer.byteLength,
          );
          const width = view.getUint16(0, false);
          const height = view.getUint16(2, false);
          const nameLength = view.getUint32(20, false);
          if (
            width < 1 ||
            height < 1 ||
            width > 16384 ||
            height > 16384 ||
            nameLength > 1024 * 1024
          ) {
            log(
              tag,
              "ERROR",
              `ServerInit tidak valid (width=${width}, height=${height}, nameLength=${nameLength}).`,
            );
            cleanup();
            ws.close();
            return;
          }
          if (rxBuffer.byteLength < 24 + nameLength) break;
          const desktopName = new TextDecoder().decode(
            rxBuffer.slice(24, 24 + nameLength),
          );
          rxBuffer = rxBuffer.slice(24 + nameLength);
          framebufferWidth = width;
          framebufferHeight = height;
          rfbHandshakeStep = 4;
          log(
            tag,
            "READY",
            `ServerInit tervalidasi: framebuffer=${width}x${height}, desktop=${JSON.stringify(desktopName || "(unnamed)")}.`,
          );
          onReady?.();
          sendFramebufferUpdateRequest(
            false,
            "Initial FramebufferUpdateRequest",
          );
          keepaliveTimer = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN && rfbHandshakeStep === 4) {
              keepaliveCount += 1;
              sendFramebufferUpdateRequest(
                true,
                `FramebufferUpdateRequest #${keepaliveCount}`,
              );
            }
          }, KEEPALIVE_INTERVAL);
          continue;
        }

        break;
      }
    });

    ws.addEventListener("error", () => {
      log(tag, "WARN", "WebSocket VNC mengalami connection error.");
    });

    ws.addEventListener("close", (event) => {
      cleanup();
      log(
        tag,
        "ALERT",
        `Koneksi VNC terputus (code=${event.code}, reason='${event.reason || "none"}'). TX=${txMessages} msg/${txBytes} B, RX=${rxMessages} msg/${rxBytes} B, keepalive=${keepaliveCount}.`,
      );
      resolve();
    });
  });
}
