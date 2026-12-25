import { run } from '@/data/cloud-photos';
import { DELETE_WORD, TERMS_VERSION } from '@/domain/privacy';

export const READ_CONSENT_SCRIPT = run('/api/privacy');
export const ACCEPT_SCRIPT = run('/api/privacy/accept', { version: TERMS_VERSION });
export const EXPORT_SCRIPT = run('/api/privacy/export');
export const DELETE_ACCOUNT_SCRIPT = run('/api/privacy/delete', { confirm: DELETE_WORD });
