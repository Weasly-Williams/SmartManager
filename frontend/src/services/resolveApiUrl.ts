export function resolveApiUrl(config: {
  override?: string;
  development: boolean;
  platform: string;
  expoHost?: string;
  webHost?: string;
}): string | undefined {
  const override = config.override?.trim();
  if (override) {
    try {
      const url = new URL(override);
      const allowedProtocol = url.protocol === 'https:' || (config.development && url.protocol === 'http:');
      if (!allowedProtocol || url.username || url.password || url.search || url.hash) return undefined;
      return url.href.replace(/\/+$/, '');
    } catch {
      return undefined;
    }
  }
  if (!config.development) return undefined;

  const host = config.platform === 'web' ? config.webHost :
    config.expoHost?.match(/^(localhost|\d+(?:\.\d+){3}|\[[\da-f:]+\])(?::\d+)?$/i)?.[1];
  if (!host) return undefined;
  const apiHost = config.platform === 'android' && ['localhost', '127.0.0.1', '[::1]'].includes(host)
    ? '10.0.2.2' : host;
  return `http://${apiHost}:3000`;
}
