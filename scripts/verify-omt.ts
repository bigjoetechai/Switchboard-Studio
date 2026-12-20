/**
 * Dev verification script for Switchboard's native OMT (libomt) binding.
 * Discovers OMT sources on the local network (or connects to argv[2] / OMT_SOURCE)
 * and logs received video frame size and measured FPS for ~5 seconds.
 *
 * Usage:
 *   npx tsx scripts/verify-omt.ts
 *   npx tsx scripts/verify-omt.ts omt://127.0.0.1:6400
 */
import {
  OMT_FRAME_TYPE_VIDEO,
  OMT_PREFERRED_VIDEO_BGRA,
  OmtLibraryMissingError,
  OmtNativeBinding,
  resolveOmtLibraryPaths,
} from '../src/main/omt/omtBinding';

async function main() {
  const paths = resolveOmtLibraryPaths();
  console.log('[verify-omt] Resolved library paths:', paths);

  let binding: OmtNativeBinding;
  try {
    binding = OmtNativeBinding.load();
  } catch (err) {
    if (err instanceof OmtLibraryMissingError) {
      console.error('[verify-omt] Native libomt is not installed yet.');
      console.error(err.message);
      process.exit(1);
    }
    throw err;
  }

  try {
    const discoveryServer = process.env.OMT_DISCOVERY_SERVER;
    if (discoveryServer) {
      binding.setDiscoveryServer(discoveryServer);
      console.log('[verify-omt] Using discovery server:', discoveryServer);
    }

    const explicitSource = process.argv[2] || process.env.OMT_SOURCE;
    let targetSource = explicitSource || '';

    if (!targetSource) {
      console.log('[verify-omt] Discovering OMT sources...');
      const sources = binding.discoverAddresses();
      console.log(`[verify-omt] Found ${sources.length} source(s):`, sources);
      if (sources.length === 0) {
        console.log('[verify-omt] No OMT sources found. Pass an address manually: npx tsx scripts/verify-omt.ts omt://host:port');
        return;
      }
      targetSource = sources[0];
    }

    console.log(`[verify-omt] Connecting to "${targetSource}"...`);
    const receiver = binding.createReceiver(
      targetSource,
      OMT_FRAME_TYPE_VIDEO,
      OMT_PREFERRED_VIDEO_BGRA,
      0
    );

    try {
      const startMs = Date.now();
      let frames = 0;
      let lastLogMs = startMs;
      let lastWidth = 0;
      let lastHeight = 0;

      while (Date.now() - startMs < 5000) {
        const frame = binding.receiveFrame(receiver, OMT_FRAME_TYPE_VIDEO, 200);
        if (frame?.video) {
          frames += 1;
          lastWidth = frame.video.width;
          lastHeight = frame.video.height;
        }
        const now = Date.now();
        if (now - lastLogMs >= 1000) {
          const fps = (frames * 1000) / (now - lastLogMs);
          console.log(
            `[verify-omt] ${lastWidth}x${lastHeight} · ${fps.toFixed(1)} fps (${frames} frames)`
          );
          frames = 0;
          lastLogMs = now;
        }
      }
    } finally {
      binding.destroyReceiver(receiver);
    }
  } finally {
    binding.shutdown();
  }
}

main().catch((err) => {
  console.error('[verify-omt] Failed:', err);
  process.exit(1);
});
