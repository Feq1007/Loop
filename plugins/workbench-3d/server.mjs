/**
 * Lightweight Server Hook for workbench-3d plugin
 * Responds to WorkPlatform's hover-prefetch /overview cleanly (0 404s).
 */
export async function register() {
  return async (req, res, _url, subPath) => {
    if (req.method === 'GET' && (subPath === '/overview' || subPath === '/')) {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({
        ok: true,
        id: 'workbench-3d',
        milestone: 'M2-COMPLETE',
        spaces: 11,
        standaloneUrl: '/3d-workbench'
      }));
      return true;
    }
    return false;
  };
}
