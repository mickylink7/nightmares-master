import { DEPLOYMENT, resolveDeployment } from '../../player-040-combat-rc/deployment.mjs';

export const CAMPAIGN_ROOT='campaign/v1';
export const MASTER_PATH=CAMPAIGN_ROOT+'/master';
export const PREVIEW_KEY='nightmares-master-b06d2-preview-v1';
export const CLOUD_APP_NAME='master-companion-combat-' + DEPLOYMENT.name;
export function resolveEnvironment(loc){
 return resolveDeployment(loc, 'master');
}
