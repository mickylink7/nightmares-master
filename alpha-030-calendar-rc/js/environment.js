// Build 06A: deployment identity comes from a fixed origin/path, never a user-selectable database path.
export const CAMPAIGN_ROOT='campaign/v1';
export const MASTER_PATH=CAMPAIGN_ROOT+'/master';
export const PREVIEW_KEY='nightmares-master-b06d2-preview-v1';
export const CLOUD_APP_NAME='master-companion-calendar-rc';
export const CLOUD_ORIGIN='https://nightmares-06d3-m0051-stage.web.app';
const slug='alpha-030-calendar-rc';
const hosted=[`/nightmares-master/${slug}/`,`/nightmares-master/${slug}/index.html`];
const local=[`/${slug}/`,`/${slug}/index.html`,...hosted];
export function resolveEnvironment(loc){
 if(loc.origin===CLOUD_ORIGIN&&hosted.includes(loc.pathname)&&loc.search==='')return 'campaign';
 if(loc.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(loc.hostname)&&local.includes(loc.pathname)&&loc.search==='?preview=1')return 'preview';
 return 'blocked';
}
