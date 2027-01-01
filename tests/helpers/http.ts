/** Serve an Express app on a free localhost port for a test. */
import type { Express } from "express";
import { createHttpApp } from "../../src/server/http.js";
import { ds } from "./ds.js";
import { STUB_VIEWS } from "./views.js";

export function listen(app: Express): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, "127.0.0.1", (error?: Error) => {
      const address = server.address();
      if (error || address === null || typeof address === "string") return reject(error ?? new Error("no port"));
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        close: () => new Promise<void>((done) => {
          server.close(() => done());
          server.closeAllConnections();
        }),
      });
    });
  });
}

export const startTestServer = (opts?: Partial<Parameters<typeof createHttpApp>[1]>) =>
  listen(createHttpApp(ds, { views: STUB_VIEWS, ...opts }));
