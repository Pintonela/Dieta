import { versionOf, type Version } from '@/domain/how-to';

/** No teste local, `localStorage['teste-versao'] = 'iphone' | 'android'` mostra o guia das outras versões. */
const fake = typeof __DEV__ !== 'undefined' && __DEV__ && typeof localStorage !== 'undefined' ? localStorage.getItem('teste-versao') as Version | null : null;
/** Em qual versão a pessoa está: iPhone, outro navegador ou app Android. */
export const version = fake ?? versionOf('web', navigator.userAgent, navigator.maxTouchPoints);
