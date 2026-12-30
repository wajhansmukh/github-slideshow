import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2 from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import doQueue from "@opennextjs/cloudflare/overrides/queue/do-queue";
import doTags from "@opennextjs/cloudflare/overrides/tag-cache/do-sharded-tag-cache";
// R2 stores rendered pages, the queue refreshes them, tags let the dashboard refresh them at once.
export default defineCloudflareConfig({ incrementalCache: r2, queue: doQueue, tagCache: doTags({ baseShardSize: 4 }) });
