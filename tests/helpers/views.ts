/** Stand-in panel files, so tests never depend on what `pnpm build:views` left in dist. */
import type { ViewHtml } from "../../src/server/views.js";

export const STUB_VIEWS: ViewHtml = { "county-compare": "<!doctype html><title>stub</title><p>stub & <b></p>" };
