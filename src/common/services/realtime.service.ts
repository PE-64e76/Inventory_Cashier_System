import type { Request, Response } from "express";
import { EventEmitter } from "node:events";

// Broadcasts data-change notifications to every open browser tab/window via
// Server-Sent Events (plain HTTP, one-way, built into every browser). This is
// the simplest mechanism that fits the current architecture: it reuses the
// same node:events pattern already used for `emailEmitter`, needs no extra
// dependency (no socket.io/ws), and needs no client-side polling.
export const realtimeEmitter = new EventEmitter();
// Every open browser tab keeps one subscriber alive for as long as it's on
// screen; raise the default limit of 10 so that doesn't trigger warnings.
realtimeEmitter.setMaxListeners(100);

export type RealtimeEventType = "product" | "sale";

export function broadcast(type: RealtimeEventType): void {
    realtimeEmitter.emit("broadcast", { type });
}

// GET /events — kept open by the browser's EventSource. Every connected
// client receives every broadcast; each page decides for itself whether an
// event type is relevant and reloads only its own data.
export function sseHandler(req: Request, res: Response): void {
    res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no",
    });
    res.write(": connected\n\n");

    const onBroadcast = (payload: { type: RealtimeEventType }) => {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };
    realtimeEmitter.on("broadcast", onBroadcast);

    // Keep the connection alive through proxies/load balancers that close idle sockets.
    const heartbeat = setInterval(() => res.write(": ping\n\n"), 25000);

    req.on("close", () => {
        clearInterval(heartbeat);
        realtimeEmitter.off("broadcast", onBroadcast);
    });
}
