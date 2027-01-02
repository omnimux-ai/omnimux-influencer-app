const LEGACY_HOST = 'starmiro.omnimux.ai';
const CANONICAL_ORIGIN = 'https://museher.omnimux.ai';
const LEGACY_PASSTHROUGH_PATHS = new Set([
  '/version-global.json',
  '/.well-known/apple-app-site-association',
]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (
      url.hostname.toLowerCase() === LEGACY_HOST &&
      !LEGACY_PASSTHROUGH_PATHS.has(url.pathname)
    ) {
      const target = new URL(CANONICAL_ORIGIN);
      target.pathname = `/${url.pathname.replace(/^[\\/]+/, '')}`;
      target.search = url.search;
      return Response.redirect(target.toString(), 301);
    }
    return env.ASSETS.fetch(request);
  },
};
